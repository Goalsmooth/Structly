// Konstruktionsklasse ud fra konsekvensklasse og kompleksitet (BR18 kap. 26 / tabellen i A1.1, afsnit 1.2.2).
// Undtagelserne i tabellens fodnoter (fx enfamiliehuse i KK1) vurderes manuelt.
const KK_TABEL = {
  simpel: { CC1: 'KK1', CC2: 'KK2', CC3: 'KK3', 'CC3+': 'KK4' },
  kompleks: { CC1: 'KK1', CC2: 'KK3', CC3: 'KK3', 'CC3+': 'KK4' },
} as const;

// Anbefalet udførelsesklasse pr. konstruktionsklasse (Tabel B5d i DS/EN 1990 DK NA:2024, "+").
const EXC_ANBEFALET = { KK1: 'EXC1', KK2: 'EXC2', KK3: 'EXC3', KK4: 'EXC3' } as const;

export type CC = keyof (typeof KK_TABEL)['simpel'];

export function foreslaaKK(cc: string | null, kompleksitet: string | null): string | null {
  if (!cc || (kompleksitet !== 'simpel' && kompleksitet !== 'kompleks')) return null;
  return KK_TABEL[kompleksitet][cc as CC] ?? null;
}

export function foreslaaEXC(kk: string | null): string | null {
  return kk ? EXC_ANBEFALET[kk as keyof typeof EXC_ANBEFALET] ?? null : null;
}

// CC beregnes ikke automatisk endnu: grænseværdierne i DS/INF 1990:2024, tabel 2
// (spændvidde, højde, dybde og etager pr. anvendelseskategori) skal indtastes fra standarden.

export const ANVENDELSER = [
  '1 – Længere ophold (bolig, kontor, institution m.m.)',
  '2 – Hospital',
  '3 – Forsamling < 150 personer',
  '4 – Forsamling > 150 personer',
  '5 – Forsamling, tribuner > 150 personer',
  '6 – Forsamling, overdækning',
  '7 – Industri/lager, særlig stor svigt',
  '8 – Industri/lager, store konsekvenser',
  '9 – Industri/lager, produktion',
  '10 – Industri/lager, få personer',
  '11 – Dyrehold',
  '12 – Parkeringsanlæg',
  '13 – Master',
];
