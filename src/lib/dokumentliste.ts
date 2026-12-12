// A0 Dokumentfortegnelse som levende liste. Samme opbygning som Excel-skabelonen (public/templates/A0.xlsx):
// afsnitsnr., titel, dato, revision, revisionsdato, firma, udarbejdet/kontrolleret/godkendt af og udsendt.
// Structly-dokumenter udfyldes automatisk fra deres udgivne revisioner; alle felter kan overstyres.
import type { SupabaseClient } from '@supabase/supabase-js';
import { DOKUMENTER, findDokument } from './dokumenter';
import { datoDK, type Sag } from './sag';
import { firmaLayoutForSag } from './firma';

export type Firma = { kort: string; navn: string };
export type Post = {
  id: string; sag_id: string; nr: number; type: 'overskrift' | 'dokument'; kode: string | null;
  afsnitsnr: string; titel: string; firma: string | null;
  udarbejdet_af: string | null; kontrolleret_af: string | null; godkendt_af: string | null;
  dato: string | null; revision: string | null; revisionsdato: string | null; udsendt: boolean | null;
  paakraevet: boolean; note: string | null;
};
export type Version = { kode: string; version: number; revision: string | null; revisionsdato: string | null; note: string | null; oprettet: string };
export type Historik = { id: string; post_id: string; revision: string; dato: string; note: string | null; oprettet: string };

export const AUTO_FELTER = ['firma', 'udarbejdet_af', 'kontrolleret_af', 'godkendt_af', 'dato', 'revision', 'revisionsdato'] as const;
export type AutoFelt = (typeof AUTO_FELTER)[number];

export type Raekke = Post & {
  /** Værdien, der vises og eksporteres (overstyring eller automatisk). */
  vis: Record<AutoFelt, string> & { udsendt: boolean };
  /** Den automatiske værdi, som bruges, når feltet er tomt. */
  auto: Record<AutoFelt, string> & { udsendt: boolean };
  status: 'udgivet' | 'under udarbejdelse' | 'ikke startet' | 'manuel';
  historik: { revision: string; dato: string; note: string | null }[];
};


export { naesteRevision } from './revision';

export const initialer = (navn: string | null) =>
  navn?.trim() ? navn.trim().split(/\s+/).map((d) => d[0]?.toUpperCase()).join('') : '-';

/** Afsnitsnr. som i A0-skabelonen, fx "Bilag A1.3.4". B3.1.1.1 står som "Bilag B3.1.1" i skabelonen. */
const AFSNITSNR: Record<string, string> = { 'B3.1.1.1': 'Bilag B3.1.1' };
export function standardPost(kode: string): Pick<Post, 'kode' | 'afsnitsnr' | 'titel'> {
  const d = findDokument(kode);
  if (!d) return { kode, afsnitsnr: kode, titel: kode === 'A0' ? 'Dokumentfortegnelse' : '' };
  const bilag = d.titel.startsWith('Bilag');
  return { kode, afsnitsnr: AFSNITSNR[kode] ?? (bilag ? `Bilag ${kode}` : kode), titel: d.titel.replace(/^Bilag\s*[–-]\s*/, '') };
}

/** Standardlisten for en ny sag (rækkefølgen fra A0-skabelonen). */
type Skabelonraekke = { type: 'overskrift'; titel: string } | { type: 'dokument'; kode?: string; afsnitsnr?: string; titel?: string; paakraevet?: boolean };
const STANDARD: Skabelonraekke[] = [
  { type: 'dokument', kode: 'A0' },
  { type: 'overskrift', titel: 'A Konstruktionsdokumentation' },
  { type: 'dokument', kode: 'A1.1' },
  { type: 'dokument', afsnitsnr: 'Bilag A1.2', titel: 'Gældende normer og standarder' },
  { type: 'dokument', kode: 'A1.3.4' },
  { type: 'dokument', afsnitsnr: 'Bilag A1.6', titel: 'Laster' },
  { type: 'dokument', afsnitsnr: 'Bilag A1.6.5.2', titel: 'Vindlastberegninger' },
  { type: 'dokument', kode: 'A2.1' },
  { type: 'dokument', kode: 'A2.2' },
  { type: 'dokument', kode: 'A3.1' },
  { type: 'dokument', kode: 'A4.1' },
  { type: 'dokument', afsnitsnr: 'A5', titel: 'Konstruktion som udført' },
  { type: 'overskrift', titel: 'B Projektdokumentation' },
  { type: 'dokument', kode: 'B1.1' },
  { type: 'dokument', kode: 'B2.1.1' },
  { type: 'dokument', kode: 'B2.2.1' },
  { type: 'dokument', kode: 'B3.1.1' },
  { type: 'dokument', kode: 'B3.1.1.1' },
  { type: 'overskrift', titel: 'Notater' },
  { type: 'dokument', afsnitsnr: 'N.01', titel: 'Starterklæring' },
];

/** Sagens eget firma fra firmaprofilen, når dokumentlisten ikke har sine egne firmaer. */
async function standardFirmaer(sagId: string): Promise<Firma[]> {
  const f = await firmaLayoutForSag(sagId);
  const navn = f?.profil.navn.trim();
  return navn ? [{ kort: f!.profil.kort.trim() || navn, navn }] : [];
}

/** Henter sagens dokumentliste og opretter standardlisten første gang. */
export async function hentDokumentliste(sb: SupabaseClient, sagId: string) {
  const [liste, poster, versioner, historik] = await Promise.all([
    sb.from('dokumentliste').select('firmaer').eq('sag_id', sagId).maybeSingle(),
    sb.from('dokumentliste_poster').select('*').eq('sag_id', sagId).order('nr'),
    sb.from('dokumentversioner').select('kode, version, revision, revisionsdato, note, oprettet').eq('sag_id', sagId).order('version'),
    sb.from('dokumentliste_historik').select('id, post_id, revision, dato, note, oprettet').eq('sag_id', sagId).order('oprettet'),
  ]);
  if (poster.error) throw new Error(`Dokumentlisten kunne ikke hentes: ${poster.error.message}`);
  let p = (poster.data ?? []) as Post[];
  if (!p.length) {
    const rows = STANDARD.map((r, i) => ({
      sag_id: sagId, nr: (i + 1) * 10, type: r.type,
      ...(r.type === 'overskrift' ? { afsnitsnr: r.titel, titel: '' } : r.kode ? standardPost(r.kode) : { afsnitsnr: r.afsnitsnr, titel: r.titel }),
    }));
    const ny = await sb.from('dokumentliste_poster').insert(rows).select('*');
    if (ny.error) throw new Error(`Dokumentlisten kunne ikke oprettes: ${ny.error.message}`);
    p = (ny.data as Post[]).sort((a, b) => a.nr - b.nr);
  }
  return {
    firmaer: (liste.data?.firmaer as Firma[] | undefined)?.length ? (liste.data!.firmaer as Firma[]) : await standardFirmaer(sagId),
    poster: p,
    versioner: (versioner.data ?? []) as Version[],
    historik: (historik.data ?? []) as Historik[],
  };
}

/** Udregner de viste værdier for hver række. */
export function beregnRaekker(sag: Sag, d: { firmaer: Firma[]; poster: Post[]; versioner: Version[]; historik: Historik[] }, idag: string): Raekke[] {
  return d.poster.map((p) => {
    const structly = !!(p.kode && findDokument(p.kode));
    const egen = structly || p.kode === 'A0';
    let historik: Raekke['historik'];
    let status: Raekke['status'] = 'manuel';
    if (structly) {
      const v = d.versioner.filter((x) => x.kode === p.kode);
      historik = v.filter((x) => x.revision).map((x) => ({ revision: x.revision!, dato: x.revisionsdato ?? x.oprettet.slice(0, 10), note: x.note }));
      status = historik.length ? 'udgivet' : v.length ? 'under udarbejdelse' : 'ikke startet';
    } else {
      historik = d.historik.filter((h) => h.post_id === p.id).map((h) => ({ revision: h.revision, dato: h.dato, note: h.note }));
    }
    const foerste = historik[0], seneste = historik.at(-1);
    const auto = {
      firma: d.firmaer[0]?.kort ?? '-',
      udarbejdet_af: egen ? initialer(sag.udfoert_af) : '-',
      kontrolleret_af: egen ? initialer(sag.kontrolleret_af) : '-',
      godkendt_af: egen ? initialer(sag.godkendt_af) : '-',
      dato: foerste ? datoDK(foerste.dato) : p.kode === 'A0' ? datoDK(idag) : '-',
      revision: seneste?.revision ?? '-',
      revisionsdato: seneste ? datoDK(seneste.dato) : '-',
      udsendt: historik.length > 0,
    };
    const vis = { ...auto, udsendt: p.udsendt ?? auto.udsendt } as Raekke['vis'];
    for (const f of AUTO_FELTER) {
      const o = p[f];
      if (o != null && o !== '') vis[f] = f === 'dato' || f === 'revisionsdato' ? datoDK(o) : o;
    }
    return { ...p, vis, auto, status, historik };
  });
}

/** Structly-dokumenter, der ikke står i listen (fx slettet ved en fejl). */
export const manglendeStructly = (poster: Post[]) => DOKUMENTER.filter((d) => !poster.some((p) => p.kode === d.kode));

// ---------- Tjek for mangler ----------
// BR18 kap. 28: § 496 (starterklæring, sluterklæring, statisk dokumentation i KK2-4), § 501-502 (A- og B-dokumenter),
// § 503 (dokumentation for indplacering i KK2-4: A1, A2.1 og A3) og § 504 (KK1: A1-A4 og B1).
export const FASER = ['Byggetilladelse', 'Projektering', 'Udførelse', 'Aflevering', 'Hvis relevant'] as const;
export type Fase = (typeof FASER)[number];
type Krav = { noegle: string; titel: string; match: (r: Raekke) => boolean; fase: (kk: number) => Fase | null };
const kodeMatch = (prefix: string) => (r: Raekke) => {
  if (r.type !== 'dokument') return false;
  const k = (r.kode ?? r.afsnitsnr).replace(/^Bilag\s+/i, '').trim();
  return k === prefix || k.startsWith(`${prefix}.`) || k.startsWith(`${prefix}-`);
};
const tekstMatch = (ord: string) => (r: Raekke) => r.type === 'dokument' && `${r.afsnitsnr} ${r.titel}`.toLowerCase().includes(ord);
const KRAV: Krav[] = [
  { noegle: 'start', titel: 'Starterklæring', match: tekstMatch('starterklæring'), fase: (kk) => (kk >= 2 ? 'Byggetilladelse' : null) },
  { noegle: 'A1', titel: 'A1 Konstruktionsgrundlag', match: kodeMatch('A1'), fase: () => 'Byggetilladelse' },
  { noegle: 'A2.1', titel: 'A2.1 Statiske beregninger – bygværk', match: kodeMatch('A2.1'), fase: () => 'Byggetilladelse' },
  { noegle: 'A2.2', titel: 'A2.2 Statiske beregninger – konstruktionsafsnit', match: kodeMatch('A2.2'), fase: (kk) => (kk >= 2 ? 'Projektering' : 'Byggetilladelse') },
  { noegle: 'A3', titel: 'A3 Konstruktionstegninger og modeller', match: kodeMatch('A3'), fase: () => 'Byggetilladelse' },
  { noegle: 'A4', titel: 'A4 Konstruktionsændringer', match: kodeMatch('A4'), fase: () => 'Hvis relevant' },
  { noegle: 'A5', titel: 'A5 Konstruktion som udført', match: kodeMatch('A5'), fase: (kk) => (kk >= 2 ? 'Aflevering' : null) },
  { noegle: 'B1', titel: 'B1 Statisk projektredegørelse', match: kodeMatch('B1'), fase: () => 'Byggetilladelse' },
  { noegle: 'B2.1', titel: 'B2.1 Statisk kontrolplan – projektering', match: kodeMatch('B2.1'), fase: (kk) => (kk >= 2 ? 'Byggetilladelse' : null) },
  { noegle: 'B3.1', titel: 'B3.1 Statisk kontrolrapport – projektering', match: kodeMatch('B3.1'), fase: (kk) => (kk >= 2 ? 'Byggetilladelse' : null) },
  { noegle: 'B2.2', titel: 'B2.2 Statisk kontrolplan – udførelse', match: kodeMatch('B2.2'), fase: (kk) => (kk >= 2 ? 'Udførelse' : null) },
  { noegle: 'B3.2', titel: 'B3.2 Statisk kontrolrapport – udførelse', match: kodeMatch('B3.2'), fase: (kk) => (kk >= 2 ? 'Aflevering' : null) },
  { noegle: 'slut', titel: 'Sluterklæring', match: tekstMatch('sluterklæring'), fase: (kk) => (kk >= 2 ? 'Aflevering' : null) },
];

export type Tjek = { noegle: string; titel: string; fase: Fase; status: 'ok' | 'ikke udsendt' | 'mangler' | 'ikke relevant' | 'valgfri'; raekker: string[] };

export function tjekMangler(kk: string | null, raekker: Raekke[]): Tjek[] | null {
  const n = Number(kk?.replace('KK', ''));
  if (!n) return null;
  return KRAV.flatMap((k): Tjek[] => {
    const fase = k.fase(n);
    if (!fase) return [];
    const r = raekker.filter(k.match);
    const relevante = r.filter((x) => x.paakraevet);
    const status: Tjek['status'] = r.length && !relevante.length ? 'ikke relevant'
      : relevante.some((x) => x.vis.udsendt) ? 'ok' : relevante.length ? 'ikke udsendt' : 'mangler';
    return [{ noegle: k.noegle, titel: k.titel, fase, status: fase === 'Hvis relevant' && status !== 'ok' ? 'valgfri' : status, raekker: r.map((x) => x.afsnitsnr) }];
  }).sort((a, b) => FASER.indexOf(a.fase) - FASER.indexOf(b.fase));
}

/** Filnavn for A0 efter firmaets konvention. */
export const a0Filnavn = (sagsnummer: string | null) => `I${sagsnummer || 'XXXX'}_C05_A0 Dokumentfortegnelse_N01`;
