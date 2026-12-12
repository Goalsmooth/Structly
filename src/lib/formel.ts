// Formler: lineær notation (M_{Ed} = \frac{q_{d} L^{2}}{8}) <-> Word-formel (OMML).
import type { Element as XElement } from '@xmldom/xmldom';

export const M = 'http://schemas.openxmlformats.org/officeDocument/2006/math';

type Node =
  | { t: 'txt'; s: string }
  | { t: 'frac'; num: Node[]; den: Node[] }
  | { t: 'sqrt'; e: Node[] }
  | { t: 'grp'; e: Node[] }
  | { t: 'scr'; base: Node[]; sub?: Node[]; sup?: Node[] };

const SYMBOLER: Record<string, string> = {
  cdot: '·', times: '×', le: '≤', leq: '≤', ge: '≥', geq: '≥', ne: '≠', approx: '≈', pm: '±', sum: '∑', infty: '∞', Delta: 'Δ',
  alpha: 'α', beta: 'β', gamma: 'γ', delta: 'δ', epsilon: 'ε', varepsilon: 'ε', eta: 'η', theta: 'θ', lambda: 'λ', mu: 'μ', nu: 'ν',
  rho: 'ρ', sigma: 'σ', tau: 'τ', phi: 'φ', varphi: 'φ', chi: 'χ', psi: 'ψ', omega: 'ω', Phi: 'Φ', Sigma: 'Σ', Omega: 'Ω',
};

function parse(s: string): Node[] {
  let i = 0;
  const gruppe = (): Node[] => {
    while (s[i] === ' ') i++;
    if (s[i] === '{') { i++; const e = sekvens(true); i++; return e; }
    const c = s[i++] ?? '';
    return c ? [{ t: 'txt', s: c }] : [];
  };
  const sekvens = (indlejret: boolean): Node[] => {
    const ud: Node[] = [];
    const tilfoej = (c: string) => { const l = ud[ud.length - 1]; if (l?.t === 'txt') l.s += c; else ud.push({ t: 'txt', s: c }); };
    while (i < s.length) {
      const c = s[i];
      if (c === '}' && indlejret) break;
      if (c === ' ') { i++; continue; }
      if (c === '\\') {
        const m = /^\\([A-Za-z]+)/.exec(s.slice(i));
        if (!m) { i++; continue; }
        i += m[0].length;
        if (m[1] === 'frac') { const num = gruppe(); const den = gruppe(); ud.push({ t: 'frac', num, den }); }
        else if (m[1] === 'sqrt') ud.push({ t: 'sqrt', e: gruppe() });
        else tilfoej(SYMBOLER[m[1]] ?? m[1]);
        continue;
      }
      if (c === '{') { i++; const e = sekvens(true); i++; ud.push({ t: 'grp', e }); continue; }
      if (c === '_' || c === '^') {
        i++;
        let sidste = ud.pop();
        if (!sidste) sidste = { t: 'txt', s: '' };
        let base: Node[];
        if (sidste.t === 'scr' && !(c === '_' ? sidste.sub : sidste.sup)) { const v = gruppe(); if (c === '_') sidste.sub = v; else sidste.sup = v; ud.push(sidste); continue; }
        if (sidste.t === 'txt' && sidste.s.length > 1) { ud.push({ t: 'txt', s: sidste.s.slice(0, -1) }); base = [{ t: 'txt', s: sidste.s.slice(-1) }]; }
        else base = sidste.t === 'grp' ? sidste.e : [sidste];
        const v = gruppe();
        ud.push(c === '_' ? { t: 'scr', base, sub: v } : { t: 'scr', base, sup: v });
        continue;
      }
      tilfoej(c); i++;
    }
    return ud;
  };
  return sekvens(false);
}

const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const RPR = '<w:rPr><w:rFonts w:ascii="Cambria Math" w:hAnsi="Cambria Math"/></w:rPr>';

function xml(ns: Node[], indeks = false): string {
  return ns.map((n) => {
    if (n.t === 'txt') {
      // Tal, operatorer og ord på flere bogstaver (max, min, cos) skrives opret; enkeltbogstaver kursiv (standard i formler).
      return n.s.split(/([A-Za-zÆØÅæøåα-ωΑ-Ω]+)/).filter(Boolean).map((d) => {
        const opret = !/^[A-Za-zÆØÅæøåα-ωΑ-Ω]+$/.test(d) || (d.length > 1 && (indeks || /^(max|min|cos|sin|tan|ln|log|exp|lim)$/.test(d)));
        return `<m:r>${opret ? '<m:rPr><m:sty m:val="p"/></m:rPr>' : ''}${RPR}<m:t xml:space="preserve">${esc(d)}</m:t></m:r>`;
      }).join('');
    }
    if (n.t === 'frac') return `<m:f><m:num>${xml(n.num, indeks)}</m:num><m:den>${xml(n.den, indeks)}</m:den></m:f>`;
    if (n.t === 'sqrt') return `<m:rad><m:radPr><m:degHide m:val="1"/></m:radPr><m:deg/><m:e>${xml(n.e, indeks)}</m:e></m:rad>`;
    if (n.t === 'grp') return xml(n.e, indeks);
    if (n.sub && n.sup) return `<m:sSubSup><m:e>${xml(n.base, indeks)}</m:e><m:sub>${xml(n.sub, true)}</m:sub><m:sup>${xml(n.sup, indeks)}</m:sup></m:sSubSup>`;
    if (n.sub) return `<m:sSub><m:e>${xml(n.base, indeks)}</m:e><m:sub>${xml(n.sub, true)}</m:sub></m:sSub>`;
    return `<m:sSup><m:e>${xml(n.base, indeks)}</m:e><m:sup>${xml(n.sup ?? [], indeks)}</m:sup></m:sSup>`;
  }).join('');
}

/** OMML-indhold (børn af m:oMath) for et lineært udtryk. Sænket skrift i indeks (Ed, k) skrives opret. */
export function tilOmml(udtryk: string): string {
  return xml(parse(udtryk.replace(/\s*(=|≤|≥|\+|-|·|×|<|>)\s*/g, '$1')));
}

const børn = (el: XElement) => Array.from({ length: el.childNodes.length }, (_, i) => el.childNodes[i]).filter((n) => n.nodeType === 1) as XElement[];
const barn = (el: XElement, navn: string) => børn(el).find((b) => b.localName === navn);
const omkrans = (s: string) => (s.length === 1 ? s : `{${s}}`);

/** Lineær notation fra en m:oMath (eller et del-element). */
export function fraOmml(el: XElement): string {
  let s = '';
  for (const b of børn(el)) {
    if (b.namespaceURI !== M) continue;
    const del = (n: string) => { const c = barn(b, n); return c ? fraOmml(c) : ''; };
    switch (b.localName) {
      case 'r': { const ts = b.getElementsByTagNameNS(M, 't'); for (let i = 0; i < ts.length; i++) s += ts[i].textContent ?? ''; break; }
      case 'f': s += `\\frac{${del('num')}}{${del('den')}}`; break;
      case 'rad': s += `\\sqrt{${del('e')}}`; break;
      case 'sSub': s += `${omkrans(del('e'))}_{${del('sub')}}`; break;
      case 'sSup': s += `${omkrans(del('e'))}^{${del('sup')}}`; break;
      case 'sSubSup': s += `${omkrans(del('e'))}_{${del('sub')}}^{${del('sup')}}`; break;
      default: s += fraOmml(b);
    }
  }
  return s.replace(/\s*(=|≤|≥|\+|·|×)\s*/g, ' $1 ').replace(/\s{2,}/g, ' ').trim();
}
