// Kontrolforløbet efter SBi-anvisning 271: typer, tekster og ID-numre, som både server og browser bruger.

export type Rolle = 'ejer' | 'udfoerende' | 'kontrollant';
export type KontrolStatus = 'til_kontrol' | 'rettelser' | 'godkendt';
export type Alvorlighed = 'skal' | 'boer' | 'spoergsmaal';
export type KommentarStatus = 'aaben' | 'besvaret' | 'lukket';
export type IndlaegType = 'rettet' | 'uenig' | 'svar' | 'genaabnet' | 'lukket';
export type Rect = { x: number; y: number; b: number; h: number };

export type Kontrol = {
  id: string; sag_id: string; nr: number; fase: string; status: KontrolStatus; runde: number;
  kontrollant: string | null; startet: string; godkendt: string | null; godkendt_navn: string | null; opdateret: string;
};
export type KontrolDokument = {
  id: string; kontrol_id: string; kode: string | null; fil: string | null; navn: string; version: number | null;
  kilde_aendret: string | null; runde: number; pdf_sti: string; forrige_pdf_sti: string | null;
  set_status: 'ny' | 'i_gang' | 'faerdig'; opdateret: string;
};
export type Indlaeg = {
  id: string; kommentar_id: string; forfatter: string | null; forfatter_navn: string | null; rolle: 'udfoerende' | 'kontrollant';
  type: IndlaegType; tekst: string | null; runde: number; oprettet: string;
};
export type Kommentar = {
  id: string; kontrol_id: string; dokument_id: string | null; nr: string; runde: number; afsnit: string | null;
  side: number | null; citat: string | null; markering: Rect[] | null; alvorlighed: Alvorlighed; tekst: string;
  status: KommentarStatus; ai_forslag: string | null; oprettet_af: string | null; oprettet: string; opdateret: string;
  indlaeg: Indlaeg[];
};
export type Medlem = { id: string; sag_id: string; bruger: string | null; email: string; navn: string | null; rolle: 'udfoerende' | 'kontrollant' };

export const ALVORLIGHED: Record<Alvorlighed, string> = { skal: 'Skal rettes', boer: 'Bør overvejes', spoergsmaal: 'Spørgsmål' };
export const KOMMENTAR_STATUS: Record<KommentarStatus, string> = { aaben: 'Åben', besvaret: 'Besvaret', lukket: 'Lukket' };
export const INDLAEG: Record<IndlaegType, string> = {
  rettet: 'Rettet', uenig: 'Ikke enig', svar: 'Svar', genaabnet: 'Genåbnet', lukket: 'Lukket',
};

/** Trinene på sagens fremdriftslinje. */
export const TRIN = ['Udarbejdelse', 'Til kontrol', 'Rettelser', 'Godkendt'] as const;
export const trinFor = (k: Pick<Kontrol, 'status'> | null) =>
  !k ? 0 : k.status === 'til_kontrol' ? 1 : k.status === 'rettelser' ? 2 : 3;

/** Filtyper, der kan udgives til kontrol (vises som PDF for kontrollanten). */
export const KAN_KONTROLLERES = /\.(pdf|docx?|xlsx?|odt|rtf)$/i;

/**
 * ID-serier i kontrolskemaet (B3.1.1.1), som i firmaets skabelon: G.001-099 generelt, A.001-099 for A1.1 osv.
 * A1.1 har egne serier for normer og laster.
 */
const SERIER: { kode: string; serie: string; fra: number; til: number }[] = [
  { kode: 'A1.1', serie: 'A', fra: 1, til: 99 },
  { kode: 'A1.3.4', serie: 'A', fra: 110, til: 119 },
  { kode: 'A2.1', serie: 'A', fra: 200, til: 229 },
  { kode: 'A2.2', serie: 'A', fra: 230, til: 299 },
  { kode: 'A3.1', serie: 'A', fra: 300, til: 399 },
  { kode: 'A4.1', serie: 'A', fra: 400, til: 499 },
  { kode: 'B1.1', serie: 'B', fra: 100, til: 199 },
  { kode: 'B2.1.1', serie: 'B', fra: 200, til: 249 },
  { kode: 'B2.2.1', serie: 'B', fra: 250, til: 299 },
  { kode: 'B3.1.1', serie: 'B', fra: 300, til: 399 },
  { kode: 'B3.1.1.1', serie: 'B', fra: 300, til: 399 },
];
const A11_AFSNIT: { prefix: string; fra: number; til: number }[] = [
  { prefix: '6.5.2', fra: 140, til: 159 },
  { prefix: '6.6', fra: 160, til: 179 },
  { prefix: '6.8', fra: 180, til: 199 },
  { prefix: '6', fra: 120, til: 139 },
  { prefix: '2.1', fra: 100, til: 109 },
];

/** Dokumentkode ud fra et uploadet fils mappe, fx "A3.1 - …/ARK" -> "A3.1" og "A1.1 - …/A1.3 - …" -> "A1.3.4". */
export function kodeForMappe(mappe: string): string | null {
  if (/A1\.3 - /.test(mappe)) return 'A1.3.4';
  const k = /^([AB][\d.]+?) - /.exec(mappe)?.[1];
  return k && SERIER.some((s) => s.kode === k) ? k : null;
}

/** ID-serien for en kommentar: dokumentets kode (eller mappe for uploadede filer) og afsnittet. */
export function serieFor(kode: string | null, afsnit: string | null): { serie: string; fra: number; til: number } {
  const s = kode ? SERIER.find((x) => x.kode === kode) : undefined;
  if (!s) return { serie: 'G', fra: 1, til: 99 };
  if (kode === 'A1.1' && afsnit) {
    const nr = /^\s*(\d+(?:\.\d+)*)/.exec(afsnit)?.[1];
    const a = nr && A11_AFSNIT.find((x) => nr === x.prefix || nr.startsWith(`${x.prefix}.`));
    if (a) return { serie: 'A', fra: a.fra, til: a.til };
  }
  return s;
}

/** Næste ledige ID i serien, fx "A.201". Fortsætter efter seriens sidste nummer, hvis den er fuld. */
export function naesteNr(brugte: string[], s: { serie: string; fra: number; til: number }): string {
  const tal = new Set(brugte.filter((n) => n.startsWith(`${s.serie}.`)).map((n) => Number(n.slice(2))));
  let n = s.fra;
  while (tal.has(n) && n < s.til) n++;
  if (tal.has(n)) n = Math.max(...tal) + 1;
  return `${s.serie}.${String(n).padStart(3, '0')}`;
}

/** Sortering af ID'er: G før A før B, derefter nummer. */
export const sorterNr = (a: string, b: string) =>
  'GAB'.indexOf(a[0]) - 'GAB'.indexOf(b[0]) || Number(a.slice(2)) - Number(b.slice(2));

export const visNavn = (navn: string | null | undefined, email: string | null | undefined) =>
  navn?.trim() || (email ? email.split('@')[0] : 'Ukendt');
