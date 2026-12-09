// Fast mappestruktur for hver sag (samme opbygning som "Rapport skabeloner").
// Dokumenterne lægges automatisk i deres mappe. Egne filer uploades til mapperne.
export type Mappe = { navn: string; dokumenter: string[]; undermapper?: string[] };

export const MAPPER: Mappe[] = [
  { navn: 'A0.0 - Dokumentliste', dokumenter: ['A0'] },
  { navn: 'A1.1 - Konstruktionsgrundlag', dokumenter: ['A1.1', 'A1.3.4'], undermapper: ['A1.3 - Eksisterende tegninger'] },
  { navn: 'A2.1 - Statiske beregninger - bygværk', dokumenter: ['A2.1'] },
  { navn: 'A2.2 - Statiske beregninger - konstruktionsafsnit', dokumenter: ['A2.2'] },
  { navn: 'A3.1 - Konstruktionstegninger og modeller - bygværk', dokumenter: ['A3.1'], undermapper: ['ARK', 'KON'] },
  { navn: 'A4.1 - Konstruktionsændringer - bygværk', dokumenter: ['A4.1'] },
  { navn: 'B1.1 - Statisk projektredegørelse - bygværk', dokumenter: ['B1.1'] },
  { navn: 'B2.1.1 - Statisk kontrolplan - projektering', dokumenter: ['B2.1.1'] },
  { navn: 'B2.2.1 - Statisk kontrolplan - udførelse', dokumenter: ['B2.2.1'] },
  { navn: 'B3.1.1 - Statisk kontrolrapport - projektering', dokumenter: ['B3.1.1', 'B3.1.1.1'] },
  { navn: 'X0 - Bilag', dokumenter: [] },
  { navn: 'X1 - Aflevering', dokumenter: [] },
];

/** Alle mappestier, inkl. undermapper, fx "A3.1 - …/ARK". */
export const ALLE_MAPPER = MAPPER.flatMap((m) => [m.navn, ...(m.undermapper ?? []).map((u) => `${m.navn}/${u}`)]);

export const mappeFor = (kode: string) => MAPPER.find((m) => m.dokumenter.includes(kode));

/** Filnavn efter firmaets konvention, fx "I6914_C05_A1.1 Konstruktionsgrundlag_N01". */
export const filnavn = (sagsnummer: string | null, kode: string, titel: string) =>
  `I${sagsnummer || 'XXXX'}_C05_${kode} ${titel}_N01`.replace(/[\\/:*?"<>|]/g, '-');

// Supabase Storage tillader kun ASCII i stier. Mappen gemmes som sin kode (fx "A3.1/ARK"),
// og filnavnet kodes reversibelt: URI-kodning med "$" i stedet for "%".
const mappeKode = (mappe: string) => mappe.split('/').map((d) => d.split(' - ')[0]).join('/');
export const kodNavn = (navn: string) => encodeURIComponent(navn).replace(/~/g, '%7E').replace(/%/g, '$');
export const afkodNavn = (n: string) => decodeURIComponent(n.replace(/\$/g, '%'));

/** Lagersti til uploadede filer i en mappe. */
export const uploadMappe = (sagId: string, mappe: string) => `${sagId}/mapper/${mappeKode(mappe)}`;
export const uploadSti = (sagId: string, mappe: string, navn: string) => `${uploadMappe(sagId, mappe)}/${kodNavn(navn)}`;
