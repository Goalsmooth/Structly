export type Sag = {
  id: string;
  navn: string;
  sagsnummer: string | null;
  adresse: string | null;
  matrikel: string | null;
  dato: string;
  anvendelse: number | null;
  spaendvidde: number | null;
  hoejde_over: number | null;
  hoejde_under: number | null;
  etager: number | null;
  kompleksitet: 'simpel' | 'kompleks' | null;
  cc: string | null;
  kk: string | null;
  exc: string | null;
  udfoert_af: string | null;
  kontrolleret_af: string | null;
  godkendt_af: string | null;
  certificeret: string | null;
  certificeret_virksomhed: string | null;
};

export const datoDK = (iso: string) => {
  const [y, m, d] = iso.split('-');
  return `${d}-${m}-${y}`;
};
const tal = (v: number | null) => (v == null ? '–' : new Intl.NumberFormat('da-DK').format(v));

/** Værdier til skabelonernes felter (indholdskontroller med tag = nøglen). */
export function feltvaerdier(s: Sag, rev?: { revision: string | null; revisionsdato: string | null }): Record<string, string> {
  const v = (x: string | null) => x?.trim() || '–';
  return {
    Sagsnavn: v(s.navn),
    Sagsnummer: v(s.sagsnummer),
    Adresse: v(s.adresse),
    Matrikel: v(s.matrikel),
    Dato: datoDK(s.dato),
    Revision: rev?.revision ?? '-',
    Revisionsdato: rev?.revisionsdato ? datoDK(rev.revisionsdato) : '-',
    CC: v(s.cc),
    KK: v(s.kk),
    EXC: v(s.exc),
    AA: v(s.cc),
    Placeholder_1: v(s.udfoert_af),
    Placeholder_2: v(s.kontrolleret_af),
    Placeholder_3: v(s.godkendt_af),
    Certificeret: v(s.certificeret),
    Certificeret_virksomhed: v(s.certificeret_virksomhed),
    // A1.1, tabel "Kriterier for klassifikation": aktuelle værdier
    A: tal(s.spaendvidde),
    B: tal(s.hoejde_over),
    C: tal(s.hoejde_under),
    D: tal(s.etager),
  };
}
