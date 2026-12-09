// BR18-dokumenterne. Skabeloner: public/templates/<kode>.docx. Afsnit og vejledning: src/lib/skabeloner/<kode>.json
import A11 from './skabeloner/A1.1.json';
import A134 from './skabeloner/A1.3.4.json';
import A21 from './skabeloner/A2.1.json';
import A22 from './skabeloner/A2.2.json';
import A31 from './skabeloner/A3.1.json';
import A41 from './skabeloner/A4.1.json';
import B11 from './skabeloner/B1.1.json';
import B211 from './skabeloner/B2.1.1.json';
import B221 from './skabeloner/B2.2.1.json';
import B311 from './skabeloner/B3.1.1.json';
import B3111 from './skabeloner/B3.1.1.1.json';

export type Afsnit = { tag: string; nr: string; titel: string; vejledning: string; standardtekst: boolean };

export const DOKUMENTER = [
  { kode: 'A1.1', titel: 'Konstruktionsgrundlag', serie: 'A', afsnit: A11.afsnit },
  { kode: 'A1.3.4', titel: 'Bilag – Eksisterende konstruktioner', serie: 'A', afsnit: A134.afsnit },
  { kode: 'A2.1', titel: 'Statiske beregninger - bygværk', serie: 'A', afsnit: A21.afsnit },
  { kode: 'A2.2', titel: 'Statiske beregninger - konstruktionsafsnit', serie: 'A', afsnit: A22.afsnit },
  { kode: 'A3.1', titel: 'Konstruktionstegninger og modeller - bygværk', serie: 'A', afsnit: A31.afsnit },
  { kode: 'A4.1', titel: 'Konstruktionsændringer - bygværk', serie: 'A', afsnit: A41.afsnit },
  { kode: 'B1.1', titel: 'Statisk projektredegørelse - bygværk', serie: 'B', afsnit: B11.afsnit },
  { kode: 'B2.1.1', titel: 'Statisk kontrolplan - projekterende', serie: 'B', afsnit: B211.afsnit },
  { kode: 'B2.2.1', titel: 'Statisk kontrolplan - udførende', serie: 'B', afsnit: B221.afsnit },
  { kode: 'B3.1.1', titel: 'Statisk rapport - projekterende', serie: 'B', afsnit: B311.afsnit },
  { kode: 'B3.1.1.1', titel: 'Bilag – Kontrolskema', serie: 'B', afsnit: B3111.afsnit },
] as { kode: string; titel: string; serie: 'A' | 'B'; afsnit: Afsnit[] }[];

export type Dokument = (typeof DOKUMENTER)[number];
export const findDokument = (kode: string) => DOKUMENTER.find((d) => d.kode === kode);
export const skabelonSti = (kode: string) => `/templates/${kode}.docx`;
