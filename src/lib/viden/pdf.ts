// Læser en PDF side for side og deler teksten op i afsnit (Eurocode-afsnit eller BR18-paragraffer),
// så hver bid kan citeres med norm, afsnitsnummer og side.
import { getDocumentProxy } from 'unpdf';

export type Side = { nr: number | null; label: string | null; tekst: string };
export type Bid = { afsnit: string | null; afsnit_titel: string | null; side: number | null; side_label: string | null; tekst: string };
export type Mode = 'norm' | 'br18' | 'md';

/** Teksten på hver side med linjeskift, hvor PDF'en har dem, og det trykte sidetal (page label), hvis det findes. */
export async function laesSider(buf: Uint8Array): Promise<Side[]> {
  const pdf = await getDocumentProxy(buf);
  const labels = await pdf.getPageLabels().catch(() => null);
  const sider: Side[] = [];
  for (let i = 1; i <= pdf.numPages; i++) {
    const side = await pdf.getPage(i);
    const indhold = await side.getTextContent();
    let tekst = '';
    for (const it of indhold.items) {
      if (!('str' in it)) continue;
      tekst += it.str + (it.hasEOL ? '\n' : '');
    }
    sider.push({ nr: i, label: labels?.[i - 1]?.trim() || null, tekst: tekst.replace(/[ \t]+/g, ' ').replace(/ *\n */g, '\n').trim() });
    side.cleanup();
  }
  await pdf.cleanup();
  return sider;
}

// Overskrifter: "6.3.2.1 Buckling curves", "Annex B (informative)", "Anneks A", "Tillæg B", "§ 344". Tal + titel må højst være én linje.
const NUMMER = /^((?:\d{1,2})(?:\.\d{1,2}){0,5})\.?\s+([A-ZÆØÅ][^\n]{1,110})$/;
const ANNEKS = /^((?:Annex|Anneks|Tillæg|Bilag)\s+[A-Z]{1,2}(?:\.\d+)*)\b\s*(.{0,110})$/;
const PARAGRAF = /^(§\s?\d+[a-z]?)\.?\s*(.{0,110})$/;

function overskrift(linje: string, mode: Mode): { nr: string; titel: string } | null {
  const l = linje.trim();
  if (l.length > 130) return null;
  if (mode === 'br18') {
    const m = PARAGRAF.exec(l);
    return m ? { nr: m[1].replace(/§\s?/, '§ '), titel: '' } : null;
  }
  if (mode === 'md') {
    const h = /^#{1,6}\s+(.+)$/.exec(l);
    if (!h) return null;
    const n = /^((?:\d{1,2})(?:\.\d{1,2}){0,5})\.?\s+(.+)$/.exec(h[1]);
    return n ? { nr: n[1], titel: n[2].trim() } : { nr: h[1].trim().slice(0, 110), titel: '' };
  }
  let m = ANNEKS.exec(l);
  if (m) return { nr: m[1], titel: m[2].trim() };
  m = NUMMER.exec(l);
  if (!m) return null;
  const titel = m[2].trim();
  // Fravælg tabelrækker og formler: titlen skal være tekst og ikke slutte med punktum som en sætning.
  if (/[=<>]/.test(titel) || /\d\s*(kN|mm|MPa|m)\b/.test(titel) || titel.split(' ').length > 14 || /[.;:]$/.test(titel)) return null;
  return { nr: m[1], titel };
}

/** Del siderne op i bidder: ny bid ved hver overskrift og ved hvert sideskift; lange bidder deles ved afsnit. */
export function delIBidder(sider: Side[], mode: Mode, maks = 2200): Bid[] {
  const ud: Bid[] = [];
  let nr: string | null = null;
  let titel: string | null = null;
  for (const s of sider) {
    let linjer: string[] = [];
    const luk = () => {
      const tekst = linjer.join('\n').trim();
      linjer = [];
      if (tekst.length < 20) return;
      for (const del of opdel(tekst, maks)) ud.push({ afsnit: nr, afsnit_titel: titel, side: s.nr, side_label: s.label, tekst: del });
    };
    for (const linje of s.tekst.split('\n')) {
      const o = overskrift(linje, mode);
      if (o) { luk(); nr = o.nr; titel = o.titel || null; }
      linjer.push(linje);
    }
    luk();
  }
  return ud;
}

function opdel(tekst: string, maks: number): string[] {
  if (tekst.length <= maks) return [tekst];
  const dele: string[] = [];
  let nu = '';
  for (const p of tekst.split(/\n(?=\(\d+\)|\n)/)) {
    if (nu && nu.length + p.length > maks) { dele.push(nu.trim()); nu = ''; }
    nu += (nu ? '\n' : '') + p;
    while (nu.length > maks * 1.5) { dele.push(nu.slice(0, maks).trim()); nu = nu.slice(maks); }
  }
  if (nu.trim()) dele.push(nu.trim());
  return dele;
}

/** Normens betegnelse fra de første sider, fx "DS/EN 1993-1-1" eller "DS/EN 1991-1-4 DK NA". Ellers filnavnet. */
export function findNorm(sider: Side[], filnavn: string): string {
  const start = sider.slice(0, 3).map((s) => s.tekst).join('\n');
  const kilder = [start, filnavn.replace(/[_]+/g, ' ')];
  for (const t of kilder) {
    const m = /\b(DS\/)?(EN|INF)\s?(\d{3,4}(?:-\d+){0,3})/.exec(t);
    if (!m) continue;
    const na = /\bDK\s?NA\b|Nationalt? [Aa]nneks/.test(t) ? ' DK NA' : '';
    return `DS/${m[2]} ${m[3]}${na}`;
  }
  return filnavn.replace(/\.pdf$/i, '');
}
