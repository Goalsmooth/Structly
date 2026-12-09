// De 10 BR18-dokumenter. Skabelonerne ligger i public/templates/<kode>.docx.
export const DOKUMENTER = [
  { kode: 'A1.1', titel: 'Konstruktionsgrundlag', serie: 'A' },
  { kode: 'A1.3.4', titel: 'Eksisterende tegningsmateriale', serie: 'A' },
  { kode: 'A2.1', titel: 'Statiske beregninger - bygværk', serie: 'A' },
  { kode: 'A2.2', titel: 'Statiske beregninger - konstruktionsafsnit', serie: 'A' },
  { kode: 'A3.1', titel: 'Konstruktionstegninger og modeller - bygværk', serie: 'A' },
  { kode: 'A4.1', titel: 'Konstruktionsændringer - bygværk', serie: 'A' },
  { kode: 'B1.1', titel: 'Statisk projektredegørelse - bygværk', serie: 'B' },
  { kode: 'B2.1.1', titel: 'Statisk kontrolplan - projekterende', serie: 'B' },
  { kode: 'B2.2.1', titel: 'Statisk kontrolplan - udførende', serie: 'B' },
  { kode: 'B3.1.1', titel: 'Statisk rapport - projekterende', serie: 'B' },
] as const;

export type Dokument = (typeof DOKUMENTER)[number];
export const findDokument = (kode: string) => DOKUMENTER.find((d) => d.kode === kode);
