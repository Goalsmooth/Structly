// Automatisk nummerering: figur- og tabelnumre (SEQ-felter), kapitelnumre i tabelnumre (STYLEREF)
// og krydshenvisninger (REF til bogmærker "_RefS_<id>"). Word og ONLYOFFICE viser feltets gemte
// resultat, så det regnes ud her, hver gang AI-agenten skriver i dokumentet.
import { DOMParser, type Element as XElement } from '@xmldom/xmldom';

const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
type Doc = ReturnType<DOMParser['parseFromString']>;
export const REF_PREFIX = '_RefS_';

/** Henvisnings-id fra et filnavn eller et frit id: "Plan stue.png" -> "Plan_stue". */
export const refId = (s: string) => s.trim().replace(/#.*$/, '').replace(/\.(png|jpe?g|pdf)$/i, '').replace(/[^A-Za-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 30) || 'ref';

type Niveau = { start: number; fmt: string; tekst: string };

/** Overskriftsstil -> (ilvl, numId) og nummerformater for listerne. */
function nummerering(styles?: string, numbering?: string) {
  const stil = new Map<string, { ilvl: number; numId: string }>();
  const lister = new Map<string, Niveau[]>();
  if (!styles || !numbering) return { stil, lister };
  const s = new DOMParser().parseFromString(styles, 'text/xml');
  const ss = s.getElementsByTagNameNS(W, 'style');
  for (let i = 0; i < ss.length; i++) {
    const id = ss[i].getAttributeNS(W, 'styleId') ?? '';
    const m = /^Overskrift(\d)$/.exec(id);
    const numId = ss[i].getElementsByTagNameNS(W, 'numId')[0]?.getAttributeNS(W, 'val');
    if (m && numId) stil.set(id, { ilvl: Number(ss[i].getElementsByTagNameNS(W, 'ilvl')[0]?.getAttributeNS(W, 'val') ?? 0), numId });
  }
  const n = new DOMParser().parseFromString(numbering, 'text/xml');
  const abs = new Map<string, XElement>();
  const as = n.getElementsByTagNameNS(W, 'abstractNum');
  for (let i = 0; i < as.length; i++) abs.set(as[i].getAttributeNS(W, 'abstractNumId') ?? '', as[i]);
  const nums = n.getElementsByTagNameNS(W, 'num');
  for (let i = 0; i < nums.length; i++) {
    const a = abs.get(nums[i].getElementsByTagNameNS(W, 'abstractNumId')[0]?.getAttributeNS(W, 'val') ?? '');
    if (!a) continue;
    const lvls = a.getElementsByTagNameNS(W, 'lvl');
    const niv: Niveau[] = [];
    for (let k = 0; k < lvls.length; k++) {
      const v = (t: string) => lvls[k].getElementsByTagNameNS(W, t)[0]?.getAttributeNS(W, 'val') ?? '';
      niv[Number(lvls[k].getAttributeNS(W, 'ilvl'))] = { start: Number(v('start') || 1), fmt: v('numFmt') || 'decimal', tekst: v('lvlText') };
    }
    lister.set(nums[i].getAttributeNS(W, 'numId') ?? '', niv);
  }
  return { stil, lister };
}

const formater = (n: number, fmt: string) =>
  fmt === 'lowerLetter' ? String.fromCharCode(96 + n) : fmt === 'upperLetter' ? String.fromCharCode(64 + n) : String(n);

function saetResultat(doc: Doc, fld: XElement, vaerdi: string) {
  const ts = fld.getElementsByTagNameNS(W, 't');
  if (!ts.length) {
    const r = doc.createElementNS(W, 'w:r'); const t = doc.createElementNS(W, 'w:t'); r.appendChild(t); fld.appendChild(r);
    t.textContent = vaerdi; return;
  }
  ts[0].textContent = vaerdi;
  for (let i = 1; i < ts.length; i++) ts[i].textContent = '';
}

/** Opdaterer resultaterne af SEQ-, STYLEREF- og REF-felter (fldSimple) i dokumentrækkefølge. */
export function opdaterNumre(doc: Doc, styles?: string, numbering?: string) {
  const { stil, lister } = nummerering(styles, numbering);
  const taellere = new Map<string, number[]>(); // numId -> tællere pr. niveau
  const overskrift: Record<number, string> = {}; // stilniveau (Overskrift N) -> seneste nummer
  const seq = new Map<string, number>(); // "Navn|s" -> tæller
  const bogmaerker = new Map<string, string>(); // navn -> tekst
  const aabne = new Map<string, { navn: string; tekst: string }>(); // bookmark-id -> opsamling
  const refs: { fld: XElement; navn: string }[] = [];

  const alle = doc.getElementsByTagNameNS(W, '*');
  for (let i = 0; i < alle.length; i++) {
    const el = alle[i];
    switch (el.localName) {
      case 'pStyle': {
        const id = el.getAttributeNS(W, 'val') ?? '';
        const st = stil.get(id);
        const p = el.parentNode?.parentNode as XElement | null;
        const direkte = p?.getElementsByTagNameNS(W, 'numId')[0]?.getAttributeNS(W, 'val');
        if (!st || direkte === '0') break;
        const niv = lister.get(st.numId) ?? [];
        const t = taellere.get(st.numId) ?? [];
        for (let k = 0; k < st.ilvl; k++) if (t[k] == null) t[k] = niv[k]?.start ?? 1;
        t[st.ilvl] = t[st.ilvl] == null ? niv[st.ilvl]?.start ?? 1 : t[st.ilvl] + 1;
        t.length = st.ilvl + 1;
        taellere.set(st.numId, t);
        const tekst = (niv[st.ilvl]?.tekst ?? `%${st.ilvl + 1}`).replace(/%(\d)/g, (_m, d) => formater(t[Number(d) - 1] ?? 1, niv[Number(d) - 1]?.fmt ?? 'decimal'));
        const lvl = Number(/\d$/.exec(id)![0]);
        overskrift[lvl] = tekst;
        for (const k of Object.keys(overskrift).map(Number)) if (k > lvl) delete overskrift[k];
        for (const key of [...seq.keys()]) { const s = Number(key.split('|')[1]); if (s && s >= lvl) seq.set(key, 0); }
        break;
      }
      case 'fldSimple': {
        const instr = (el.getAttributeNS(W, 'instr') ?? '').trim();
        const sq = /^SEQ\s+(\S+)(.*)$/i.exec(instr);
        if (sq) {
          const s = /\\s\s+(\d)/.exec(sq[2])?.[1] ?? '';
          const key = `${sq[1]}|${s}`;
          const n = (seq.get(key) ?? 0) + 1; seq.set(key, n);
          saetResultat(doc, el, String(n));
          break;
        }
        const sr = /^STYLEREF\s+(\d)/i.exec(instr);
        if (sr && overskrift[Number(sr[1])] != null) { saetResultat(doc, el, overskrift[Number(sr[1])]); break; }
        const rf = /^REF\s+(\S+)/i.exec(instr);
        if (rf?.[1].startsWith(REF_PREFIX)) refs.push({ fld: el, navn: rf[1] });
        break;
      }
      case 'bookmarkStart': {
        const navn = el.getAttributeNS(W, 'name') ?? '';
        if (navn.startsWith(REF_PREFIX)) aabne.set(el.getAttributeNS(W, 'id') ?? '', { navn, tekst: '' });
        break;
      }
      case 'bookmarkEnd': {
        const b = aabne.get(el.getAttributeNS(W, 'id') ?? '');
        if (b) { if (!bogmaerker.has(b.navn)) bogmaerker.set(b.navn, b.tekst.trim()); aabne.delete(el.getAttributeNS(W, 'id') ?? ''); }
        break;
      }
      case 't':
        for (const b of aabne.values()) b.tekst += el.textContent ?? '';
        break;
    }
  }
  const mangler: string[] = [];
  for (const r of refs) {
    const v = bogmaerker.get(r.navn);
    if (v) saetResultat(doc, r.fld, v); else { saetResultat(doc, r.fld, '[?]'); mangler.push(r.navn.slice(REF_PREFIX.length)); }
  }
  return { ukendteHenvisninger: [...new Set(mangler)] };
}
