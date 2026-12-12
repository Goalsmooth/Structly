import 'server-only';
// Kontrolforløbet på serveren: rolletjek, data, låste kontroludgaver (PDF), notifikationer og kontrolskemaet.
// Alt læses og skrives med service role EFTER rolletjekket i adgang(), så kontrollanten aldrig får adgang
// til arbejdsversionerne, kun til de låste PDF-udgaver.
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { supabaseServer } from '@/lib/supabase/server';
import { udfyldFelter } from '@/lib/felter';
import { feltvaerdier, type Sag } from '@/lib/sag';
import { findDokument } from '@/lib/dokumenter';
import { filnavn, uploadMappe, uploadSti, kodNavn } from '@/lib/mappestruktur';
import { tilPdf } from '@/lib/pdf-konvertering';
import { naesteRevision } from '@/lib/revision';
import { lavKontrolskema } from '@/lib/kontrolskema';
import { firmaLayoutForSag } from '@/lib/firma';
import {
  visNavn, type Indlaeg, type Kommentar, type Kontrol, type KontrolDokument, type Medlem, type Rolle,
} from '@/lib/kontrol-felles';

export const SKEMA = 'B3.1.1.1';
export type Bruger = { id: string; email: string };
export type Adgang = { bruger: Bruger; rolle: Rolle; sag: Sag & { ejer: string }; medlem: Medlem | null };

export const db = () => supabaseAdmin();

export async function bruger(): Promise<Bruger | null> {
  const { data } = await (await supabaseServer()).auth.getClaims();
  const c = data?.claims;
  return c?.sub ? { id: String(c.sub), email: String(c.email ?? '') } : null;
}

/** Brugerens rolle på sagen: ejer (udførende), inviteret udførende, kontrollant, eller null (ingen adgang). */
export async function adgang(sagId: string, b?: Bruger | null): Promise<Adgang | null> {
  const u = b ?? (await bruger());
  if (!u || !/^[0-9a-f-]{36}$/i.test(sagId)) return null;
  const [{ data: sag }, { data: medlem }] = await Promise.all([
    db().from('sager').select('*').eq('id', sagId).maybeSingle<Sag & { ejer: string }>(),
    db().from('sag_medlemmer').select('*').eq('sag_id', sagId).eq('bruger', u.id).maybeSingle<Medlem>(),
  ]);
  if (!sag) return null;
  if (sag.ejer === u.id) return { bruger: u, rolle: 'ejer', sag, medlem: null };
  if (medlem) return { bruger: u, rolle: medlem.rolle, sag, medlem };
  return null;
}

export const erUdfoerende = (a: Adgang | null) => a?.rolle === 'ejer' || a?.rolle === 'udfoerende';

/** Kobler invitationer sendt til brugerens email til kontoen (første gang brugeren logger ind). */
export async function kobleInvitationer(u: Bruger) {
  if (!u.email) return;
  await db().from('sag_medlemmer').update({ bruger: u.id }).is('bruger', null).ilike('email', u.email);
}

export async function medlemmer(sagId: string): Promise<Medlem[]> {
  const { data } = await db().from('sag_medlemmer').select('*').eq('sag_id', sagId).order('oprettet');
  return (data ?? []) as Medlem[];
}

export async function ejerEmail(ejer: string): Promise<string> {
  const { data } = await db().auth.admin.getUserById(ejer);
  return data.user?.email ?? '';
}

/** Seneste kontrolforløb på sagen med dokumenter og kommentarer (inkl. traade). */
export async function hentKontrol(sagId: string) {
  const { data: kontrol } = await db().from('kontroller').select('*').eq('sag_id', sagId)
    .order('nr', { ascending: false }).limit(1).maybeSingle<Kontrol>();
  if (!kontrol) return { kontrol: null, dokumenter: [] as KontrolDokument[], kommentarer: [] as Kommentar[] };
  const [{ data: dok }, { data: kom }, { data: ind }] = await Promise.all([
    db().from('kontrol_dokumenter').select('*').eq('kontrol_id', kontrol.id).order('oprettet'),
    db().from('kontrol_kommentarer').select('*').eq('kontrol_id', kontrol.id).order('oprettet'),
    db().from('kontrol_indlaeg').select('*').eq('sag_id', sagId).order('oprettet'),
  ]);
  const traade = new Map<string, Indlaeg[]>();
  for (const i of (ind ?? []) as Indlaeg[]) traade.set(i.kommentar_id, [...(traade.get(i.kommentar_id) ?? []), i]);
  const kommentarer = ((kom ?? []) as Omit<Kommentar, 'indlaeg'>[]).map((k) => ({ ...k, indlaeg: traade.get(k.id) ?? [] }));
  return { kontrol, dokumenter: (dok ?? []) as KontrolDokument[], kommentarer };
}

/** Modtagere af en notifikation: de udførende (ejer + inviterede) eller kontrollanten. */
export async function modtagere(sag: { id: string; ejer: string }, rolle: 'udfoerende' | 'kontrollant', undtagen?: string) {
  const m = await medlemmer(sag.id);
  const ids = rolle === 'udfoerende'
    ? [sag.ejer, ...m.filter((x) => x.rolle === 'udfoerende').map((x) => x.bruger)]
    : m.filter((x) => x.rolle === 'kontrollant').map((x) => x.bruger);
  return [...new Set(ids.filter((x): x is string => !!x && x !== undtagen))];
}

export async function notificer(til: string[], n: { sag_id: string; titel: string; tekst?: string; link: string }) {
  if (!til.length) return;
  await db().from('notifikationer').insert(til.map((modtager) => ({ modtager, ...n })));
}

export function navnFor(a: Adgang) {
  return visNavn(a.medlem?.navn ?? (a.rolle === 'ejer' ? a.sag.udfoert_af : null), a.bruger.email);
}

/** Kontrollantens navn til skemaet. */
export async function kontrollantNavn(sagId: string): Promise<string> {
  const k = (await medlemmer(sagId)).find((m) => m.rolle === 'kontrollant');
  return k ? visNavn(k.navn, k.email) : 'Ikke tildelt';
}

export type Emne = { kode: string } | { fil: string };
const ext = (navn: string) => navn.slice(navn.lastIndexOf('.') + 1).toLowerCase();

/**
 * Låser ét dokument til kontrol: laver en PDF af den seneste version (eller den uploadede fil) og gemmer den
 * som kontroludgave. Er dokumentet uændret siden sidste udgave, sker der ingenting.
 */
export async function laasDokument(a: Adgang, kontrol: Kontrol, emne: Emne): Promise<{ navn: string; uaendret: boolean }> {
  const sag = a.sag;
  const sb = db();
  const runde = kontrol.status === 'rettelser' ? kontrol.runde + 1 : kontrol.runde;
  let pdf: Buffer | Uint8Array, navn: string, version: number | null = null, aendret: string | null = null;

  const eksisterende = await sb.from('kontrol_dokumenter').select('*').eq('kontrol_id', kontrol.id)
    .eq('kode' in emne ? 'kode' : 'fil', 'kode' in emne ? emne.kode : emne.fil).maybeSingle<KontrolDokument>();
  const tidl = eksisterende.data;

  if ('kode' in emne) {
    const dok = findDokument(emne.kode);
    if (!dok) throw new Error('Ukendt dokument');
    const { data: v } = await sb.from('dokumentversioner').select('version, sti').eq('sag_id', sag.id).eq('kode', emne.kode)
      .order('version', { ascending: false }).limit(1).maybeSingle();
    if (!v) throw new Error(`${emne.kode} er ikke gemt endnu. Åbn dokumentet og gem en version først.`);
    navn = `${emne.kode} ${dok.titel}`;
    if (tidl && tidl.version === v.version) return { navn, uaendret: true };
    const { data: rev } = await sb.from('dokumentversioner').select('revision, revisionsdato').eq('sag_id', sag.id).eq('kode', emne.kode)
      .not('revision', 'is', null).order('version', { ascending: false }).limit(1).maybeSingle();
    const { data: fil, error } = await sb.storage.from('dokumenter').download(v.sti);
    if (error || !fil) throw new Error(`${emne.kode} kunne ikke hentes.`);
    const docx = await udfyldFelter(await fil.arrayBuffer(), feltvaerdier(sag, rev ?? undefined), await firmaLayoutForSag(sag.id));
    pdf = await tilPdf(docx, 'docx', filnavn(sag.sagsnummer, emne.kode, dok.titel));
    version = v.version;
  } else {
    const i = emne.fil.lastIndexOf('/');
    const mappe = emne.fil.slice(0, i);
    navn = emne.fil.slice(i + 1);
    const { data: liste } = await sb.storage.from('dokumenter').list(uploadMappe(sag.id, mappe), { search: kodNavn(navn) });
    const obj = liste?.find((o) => o.name === kodNavn(navn));
    if (!obj) throw new Error(`${navn} findes ikke længere i ${mappe}.`);
    aendret = obj.updated_at ?? obj.created_at ?? null;
    if (tidl && tidl.kilde_aendret && aendret && new Date(tidl.kilde_aendret).getTime() === new Date(aendret).getTime()) return { navn, uaendret: true };
    const { data: fil, error } = await sb.storage.from('dokumenter').download(uploadSti(sag.id, mappe, navn));
    if (error || !fil) throw new Error(`${navn} kunne ikke hentes.`);
    const buf = new Uint8Array(await fil.arrayBuffer());
    pdf = ext(navn) === 'pdf' ? buf : await tilPdf(buf, ext(navn), navn.replace(/\.[^.]+$/, ''));
  }

  const id = tidl?.id ?? crypto.randomUUID();
  const pdfSti = `${sag.id}/kontrol/${kontrol.id}/${id}-r${runde}.pdf`;
  const up = await sb.storage.from('dokumenter').upload(pdfSti, pdf, { contentType: 'application/pdf', upsert: true });
  if (up.error) throw new Error(`${navn} kunne ikke gemmes til kontrol.`);
  const raekke = {
    id, kontrol_id: kontrol.id, sag_id: sag.id, kode: 'kode' in emne ? emne.kode : null, fil: 'fil' in emne ? emne.fil : null,
    navn, version, kilde_aendret: aendret, runde, pdf_sti: pdfSti, forrige_pdf_sti: tidl && tidl.pdf_sti !== pdfSti ? tidl.pdf_sti : tidl?.forrige_pdf_sti ?? null,
    set_status: 'ny', opdateret: new Date().toISOString(),
  };
  const res = await sb.from('kontrol_dokumenter').upsert(raekke);
  if (res.error) throw new Error(`${navn} kunne ikke gemmes til kontrol.`);
  return { navn, uaendret: false };
}

/** Udfylder kontrolskemaet og gemmer det som ny version af B3.1.1.1. Ved godkendelse udgives det som revision. */
export async function gemKontrolskema(sagId: string, af: string, note: string, udgiv = false) {
  const sb = db();
  const [{ data: sag }, data, kontrollant, { data: seneste }, { data: rev }] = await Promise.all([
    sb.from('sager').select('*').eq('id', sagId).single<Sag>(),
    hentKontrol(sagId),
    kontrollantNavn(sagId),
    sb.from('dokumentversioner').select('version').eq('sag_id', sagId).eq('kode', SKEMA).order('version', { ascending: false }).limit(1).maybeSingle(),
    sb.from('dokumentversioner').select('revision, revisionsdato').eq('sag_id', sagId).eq('kode', SKEMA)
      .not('revision', 'is', null).order('version', { ascending: false }).limit(1).maybeSingle(),
  ]);
  if (!sag || !data.kontrol) return;
  const nyRev = udgiv ? { revision: naesteRevision(rev?.revision), revisionsdato: new Date().toISOString().slice(0, 10) } : null;
  const skabelon = await readFile(path.join(process.cwd(), 'public', 'templates', `${SKEMA}.docx`));
  const docx = await lavKontrolskema(skabelon, { sag, kontrol: data.kontrol, kontrollant, dokumenter: data.dokumenter, kommentarer: data.kommentarer, rev: nyRev ?? rev ?? undefined, firma: await firmaLayoutForSag(sag.id) });
  const version = (seneste?.version ?? 0) + 1;
  const sti = `${sagId}/${SKEMA}/v${version}.docx`;
  const up = await sb.storage.from('dokumenter').upload(sti, docx, { contentType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' });
  if (up.error) throw new Error('Kontrolskemaet kunne ikke gemmes.');
  await sb.from('dokumentversioner').insert({ sag_id: sagId, kode: SKEMA, version, sti, oprettet_af: af, note, ...(nyRev ?? {}) });
}
