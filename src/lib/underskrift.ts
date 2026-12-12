import 'server-only';
// Digital underskrift (trin 1) på serveren. Den udførende eller kontrollanten bekræfter med sin adgangskode,
// og den udgivne revision bliver til en PDF med en underskriftsside. Hver underskrift gemmes med tidspunkt og
// SHA-256 af PDF'en, så alle bagefter kan tjekke, hvem der underskrev, og at filen er uændret (/verificer).
import { createHash, randomInt } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { db, SKEMA, type Adgang } from '@/lib/kontrol';
import { findDokument } from '@/lib/dokumenter';
import { udfyldFelter } from '@/lib/felter';
import { feltvaerdier } from '@/lib/sag';
import { filnavn } from '@/lib/mappestruktur';
import { tilPdf } from '@/lib/pdf-konvertering';
import { firmaLayoutForSag } from '@/lib/firma';
import { visNavn } from '@/lib/kontrol-felles';
import { visKode, type Underskrift, type UnderskriftKort } from '@/lib/underskrift-felles';
import { stempel } from '@/lib/underskrift-pdf';

type Version = { version: number; sti: string; revision: string; revisionsdato: string | null };

/** Alle underskrifter på sagen, til visning i browseren. Tåler, at migration 0013 ikke er kørt. */
export async function underskrifterPaaSag(sagId: string): Promise<UnderskriftKort[]> {
  const { data } = await db().from('underskrifter')
    .select('id, kode, version, revision, verifikation, rolle, bruger, navn, oprettet')
    .eq('sag_id', sagId).order('oprettet');
  return (data ?? []) as UnderskriftKort[];
}

/** Kontrollanten må kun underskrive kontrolskemaet; de udførende må underskrive alle sagens dokumenter. */
export const maaUnderskrive = (a: Adgang, kode: string) => a.rolle !== 'kontrollant' || kode === SKEMA;

/** Tjekker adgangskoden uden at røre brugerens egen session. */
async function adgangskodeOk(email: string, id: string, adgangskode: string) {
  const sb = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data, error } = await sb.auth.signInWithPassword({ email, password: adgangskode });
  const ok = !error && data.user?.id === id;
  if (data.session) await sb.auth.signOut({ scope: 'local' }).catch(() => {});
  return ok;
}

const ALFABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
const nyKode = () => Array.from({ length: 10 }, () => ALFABET[randomInt(ALFABET.length)]).join('');
const sha256 = (b: Uint8Array) => createHash('sha256').update(b).digest('hex');

/** Seneste udgivne revision af dokumentet. */
async function udgivetVersion(sagId: string, kode: string): Promise<Version | null> {
  const { data } = await db().from('dokumentversioner').select('version, sti, revision, revisionsdato')
    .eq('sag_id', sagId).eq('kode', kode).not('revision', 'is', null)
    .order('version', { ascending: false }).limit(1).maybeSingle<Version>();
  return data;
}

/** PDF af den udgivne version med sagens stamdata og revision. Gemmes én gang pr. version og genbruges. */
async function basisPdf(a: Adgang, kode: string, titel: string, v: Version): Promise<Uint8Array> {
  const sb = db();
  const sti = `${a.sag.id}/underskrifter/${kode}-v${v.version}.pdf`;
  const findes = await sb.storage.from('dokumenter').download(sti);
  if (findes.data) return new Uint8Array(await findes.data.arrayBuffer());
  const { data: fil, error } = await sb.storage.from('dokumenter').download(v.sti);
  if (error || !fil) throw new Error(`${kode} kunne ikke hentes.`);
  const docx = await udfyldFelter(await fil.arrayBuffer(), feltvaerdier(a.sag, v), await firmaLayoutForSag(a.sag.id));
  const pdf = new Uint8Array(await tilPdf(docx, 'docx', filnavn(a.sag.sagsnummer, kode, titel)));
  await sb.storage.from('dokumenter').upload(sti, pdf, { contentType: 'application/pdf', upsert: true });
  return pdf;
}

/**
 * Underskriver den seneste udgivne revision af et dokument. Underskriftssiden viser alle, der har underskrevet
 * samme version, så den sidste PDF bærer alle underskrifter.
 */
export async function underskriv(a: Adgang, kode: string, adgangskode: string, meta: { url: string; ip: string | null; browser: string | null }) {
  const dok = findDokument(kode);
  if (!dok) throw new Error('Ukendt dokument.');
  if (!maaUnderskrive(a, kode)) throw new Error('Som kontrollant kan du kun underskrive kontrolskemaet.');
  if (!adgangskode) throw new Error('Skriv din adgangskode.');
  if (!(await adgangskodeOk(a.bruger.email, a.bruger.id, adgangskode))) throw new Error('Adgangskoden er forkert.');

  const v = await udgivetVersion(a.sag.id, kode);
  if (!v) throw new Error(`Udgiv en revision af ${kode}, før den kan underskrives.`);
  const sb = db();
  const { data: tidl, error: fejl } = await sb.from('underskrifter').select('*')
    .eq('sag_id', a.sag.id).eq('kode', kode).eq('version', v.version).order('oprettet');
  if (fejl) throw new Error('Underskrifter er ikke slået til endnu (migration 0013 mangler).');
  const foer = (tidl ?? []) as Underskrift[];
  if (foer.some((u) => u.bruger === a.bruger.id || u.email.toLowerCase() === a.bruger.email.toLowerCase())) {
    throw new Error(`Du har allerede underskrevet rev. ${v.revision} af ${kode}.`);
  }

  const verifikation = foer[0]?.verifikation ?? nyKode();
  const navn = visNavn(a.medlem?.navn ?? (a.rolle === 'ejer' ? a.sag.udfoert_af : null), a.bruger.email);
  const rolle = a.rolle === 'kontrollant' ? 'kontrollant' : 'udfoerende';
  const oprettet = new Date().toISOString();
  const dokument = `${kode} ${dok.titel}`;

  const basis = await basisPdf(a, kode, dok.titel, v);
  const pdf = await stempel(basis, {
    dokument, sag: [a.sag.sagsnummer, a.sag.navn].filter(Boolean).join(' – '), revision: v.revision,
    kode: verifikation, url: `${meta.url}/verificer/${visKode(verifikation)}`,
  }, [...foer, { navn, email: a.bruger.email, rolle, oprettet }]);

  const id = crypto.randomUUID();
  const pdfSti = `${a.sag.id}/underskrifter/${id}.pdf`;
  const up = await sb.storage.from('dokumenter').upload(pdfSti, pdf, { contentType: 'application/pdf' });
  if (up.error) throw new Error('Den underskrevne PDF kunne ikke gemmes. Prøv igen.');
  const ins = await sb.from('underskrifter').insert({
    id, sag_id: a.sag.id, sag_navn: a.sag.navn, sagsnummer: a.sag.sagsnummer || null, kode, dokument_navn: dokument,
    version: v.version, revision: v.revision, verifikation, rolle, bruger: a.bruger.id, navn, email: a.bruger.email,
    metode: 'adgangskode', sha256: sha256(pdf), pdf_sti: pdfSti, ip: meta.ip, browser: meta.browser?.slice(0, 300) ?? null, oprettet,
  });
  if (ins.error) {
    await sb.storage.from('dokumenter').remove([pdfSti]);
    throw new Error('Underskriften kunne ikke gemmes. Prøv igen.');
  }
  return { id, navn, kode, revision: v.revision };
}

/** Navn til den underskrevne PDF, når den hentes. */
export const pdfNavn = (sagsnummer: string | null, kode: string, revision: string) => {
  const dok = findDokument(kode);
  return `${filnavn(sagsnummer, kode, dok?.titel ?? kode)} rev ${revision === '-' ? '0' : revision} underskrevet.pdf`;
};
