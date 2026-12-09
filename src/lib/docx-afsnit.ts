// Læs og skriv afsnitsfelter (w:sdt med tag "afsnit:<nr>") direkte i en DOCX på serveren.
import JSZip from 'jszip';
import { DOMParser, XMLSerializer, type Element as XElement } from '@xmldom/xmldom';

const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';

type Felt = { tag: string; el: XElement };

async function dokument(buf: ArrayBuffer | Uint8Array) {
  const zip = await JSZip.loadAsync(buf);
  const xml = await zip.file('word/document.xml')!.async('string');
  const doc = new DOMParser().parseFromString(xml, 'text/xml');
  return { zip, doc };
}

function afsnitsfelter(doc: ReturnType<DOMParser['parseFromString']>): Felt[] {
  const ud: Felt[] = [];
  const sdts = doc.getElementsByTagNameNS(W, 'sdt');
  for (let i = 0; i < sdts.length; i++) {
    const sdt = sdts[i];
    const tag = sdt.getElementsByTagNameNS(W, 'tag')[0]?.getAttributeNS(W, 'val');
    if (tag?.startsWith('afsnit:')) ud.push({ tag, el: sdt });
  }
  return ud;
}

const WP = 'http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing';
const FIGUR = /^\[figur:\s*([^|\]]+?)\s*(?:\|\s*([^\]]*?)\s*)?\]$/i;
const stil = (p: XElement) => p.getElementsByTagNameNS(W, 'pStyle')[0]?.getAttributeNS(W, 'val');

const OVERSKRIFT = /^Overskrift(\d)$/;
/** Overskriftsniveau for afsnittet: stilen på overskriften lige før feltet (fx Overskrift3 for "2.2"). */
function afsnitNiveau(sdt: XElement): number {
  for (let n = sdt.previousSibling, i = 0; n && i < 6; n = n.previousSibling) {
    if (n.nodeType !== 1) continue; i++;
    const m = OVERSKRIFT.exec(stil(n as XElement) ?? '');
    if (m) return Number(m[1]);
  }
  return 3;
}

/** Tekst fra et afsnit med **fed** markering, så formatering overlever en ny skrivning. */
function linjeAf(p: XElement): string {
  const rs = p.getElementsByTagNameNS(W, 'r');
  let s = '';
  for (let j = 0; j < rs.length; j++) {
    const ts = rs[j].getElementsByTagNameNS(W, 't');
    let t = '';
    for (let k = 0; k < ts.length; k++) t += ts[k].textContent ?? '';
    if (!t) continue;
    const fed = rs[j].getElementsByTagNameNS(W, 'b')[0] && stil(p) !== 'Tabeloverskrift';
    s += fed && !OVERSKRIFT.test(stil(p) ?? '') ? `**${t}**` : t;
  }
  return s.replace(/\*\*\*\*/g, '');
}

function tekstAf(sdt: XElement): string {
  const indhold = sdt.getElementsByTagNameNS(W, 'sdtContent')[0];
  const linjer: string[] = [];
  let forrige: XElement | null = null;
  for (let n = indhold.firstChild; n; n = n.nextSibling) {
    if (n.nodeType !== 1) continue;
    const el = n as XElement;
    if (el.localName === 'tbl') {
      const rows = el.getElementsByTagNameNS(W, 'tr');
      for (let r = 0; r < rows.length; r++) {
        const tcs = rows[r].getElementsByTagNameNS(W, 'tc');
        const celler: string[] = [];
        for (let c = 0; c < tcs.length; c++) {
          const ps = tcs[c].getElementsByTagNameNS(W, 'p');
          celler.push(Array.from({ length: ps.length }, (_, i) => linjeAf(ps[i]).replace(/^\*\*(.*)\*\*$/, '$1')).join(' ').trim());
        }
        linjer.push(`| ${celler.join(' | ')} |`);
      }
      forrige = el; continue;
    }
    if (el.localName !== 'p') continue;
    // Figurer skrives tilbage som [figur: fil | tekst], så de overlever næste skriv_afsnit.
    const descr = el.getElementsByTagNameNS(WP, 'docPr')[0]?.getAttribute('descr');
    if (descr?.startsWith('figur:')) { linjer.push(`[${descr}]`); forrige = el; continue; }
    if (stil(el) === 'Billedtekst' && forrige?.getElementsByTagNameNS(WP, 'docPr')[0]?.getAttribute('descr')?.startsWith('figur:')) { forrige = el; continue; }
    const niveau = OVERSKRIFT.exec(stil(el) ?? '')?.[1];
    const t = linjeAf(el);
    const ufed = el.getElementsByTagNameNS(W, 'keepNext').length > 0 && /^\*\*[^*]+\*\*$/.test(t);
    if (niveau) linjer.push(`${'#'.repeat(Math.max(1, Number(niveau) - afsnitNiveau(sdt)) + 1)} ${t}`);
    else if (ufed) linjer.push(`#### ${t.slice(2, -2)}`);
    else if (stil(el) === 'Listeafsnit') linjer.push(`- ${t.replace(/^[-•–]\s*/, '')}`);
    else linjer.push(t);
    forrige = el;
  }
  return linjer.join('\n').trim();
}

/** Skabelonindhold (tabeller, eksempeltekst) mellem feltet og næste overskrift eller felt. */
function efterfoelgende(sdt: XElement): XElement[] {
  const ud: XElement[] = [];
  let naeste: XElement | null = null;
  for (let n = sdt.nextSibling; n; n = n.nextSibling) {
    if (n.nodeType !== 1) continue;
    const el = n as XElement;
    if (el.localName === 'sdt' || el.localName === 'sectPr') { naeste = el; break; }
    if (el.localName === 'p' && OVERSKRIFT.test(stil(el) ?? '')) { naeste = el; break; }
    if (el.getElementsByTagNameNS(W, 'sectPr').length) continue; // sektionsskift bevares altid
    if (el.localName === 'p' || el.localName === 'tbl') ud.push(el);
  }
  // Sideskift bevares kun foran et nyt kapitel (Overskrift1/2).
  const kapitel = !!naeste && /^Overskrift[12]$/.test(stil(naeste) ?? '');
  const sideskift = (el: XElement) => Array.from({ length: el.getElementsByTagNameNS(W, 'br').length },
    (_, i) => el.getElementsByTagNameNS(W, 'br')[i]).some((b) => b.getAttributeNS(W, 'type') === 'page');
  return ud.filter((el) => !(kapitel && el.localName === 'p' && sideskift(el)));
}

/** Kort beskrivelse af skabelonindhold efter hvert felt, så agenten ved, hvad der står under teksten. */
export async function skabelonEfter(buf: ArrayBuffer | Uint8Array): Promise<Record<string, string[]>> {
  const { doc } = await dokument(buf);
  return Object.fromEntries(afsnitsfelter(doc).map((f) => [f.tag, efterfoelgende(f.el).map((e) => {
    const ts = e.getElementsByTagNameNS(W, 't'); let t = '';
    for (let i = 0; i < ts.length && t.length < 80; i++) t += (e.localName === 'tbl' ? ' ' : '') + (ts[i].textContent ?? '');
    return `${e.localName === 'tbl' ? 'Tabel' : 'Tekst'}: ${t.trim().slice(0, 80)}`;
  }).filter((x) => x.length > 7)]));
}

export async function laesAfsnit(buf: ArrayBuffer | Uint8Array): Promise<Record<string, string>> {
  const { doc } = await dokument(buf);
  return Object.fromEntries(afsnitsfelter(doc).map((f) => [f.tag, tekstAf(f.el)]));
}

type Doc = ReturnType<DOMParser['parseFromString']>;

// Skabelonernes brødtekst er indrykket 2 cm (Normal: w:ind left=1134). Alt, vi skriver, flugter med den.
const BRØD = 1134;
const TABELBREDDE = 11906 - 1418 - 1134 - BRØD; // A4 minus margener minus indrykning = 8220 twips

function ind(doc: Doc, ppr: XElement, left: number, hanging = 0) {
  const e = doc.createElementNS(W, 'w:ind');
  e.setAttributeNS(W, 'w:left', String(left));
  if (hanging) e.setAttributeNS(W, 'w:hanging', String(hanging)); else e.setAttributeNS(W, 'w:firstLine', '0');
  ppr.appendChild(e);
}

/** Runs med **fed** markering. */
function runs(doc: Doc, p: XElement, tekst: string, altFed = false) {
  const dele = tekst.split(/(\*\*[^*]+\*\*)/).filter(Boolean);
  for (const d of dele) {
    const fed = altFed || /^\*\*.*\*\*$/.test(d);
    const r = doc.createElementNS(W, 'w:r');
    if (fed) { const rpr = doc.createElementNS(W, 'w:rPr'); rpr.appendChild(doc.createElementNS(W, 'w:b')); r.appendChild(rpr); }
    const t = doc.createElementNS(W, 'w:t');
    t.setAttributeNS('http://www.w3.org/XML/1998/namespace', 'xml:space', 'preserve');
    t.textContent = d.replace(/^\*\*(.*)\*\*$/, '$1');
    r.appendChild(t);
    p.appendChild(r);
  }
}

function pMedStil(doc: Doc, stilnavn: string | null, ekstra?: (ppr: XElement) => void) {
  const p = doc.createElementNS(W, 'w:p');
  if (stilnavn || ekstra) {
    const ppr = doc.createElementNS(W, 'w:pPr');
    if (stilnavn) { const st = doc.createElementNS(W, 'w:pStyle'); st.setAttributeNS(W, 'w:val', stilnavn); ppr.appendChild(st); }
    ekstra?.(ppr);
    p.appendChild(ppr);
  }
  return p;
}

function afsnitP(doc: Doc, linje: string) {
  if (!/^[-•–]\s+/.test(linje)) return (() => { const p = pMedStil(doc, null); runs(doc, p, linje); return p; })();
  // Punkt: tankestreg ved brødtekstens kant, teksten 0,5 cm længere inde (hængende indrykning).
  const p = pMedStil(doc, 'Listeafsnit', (ppr) => ind(doc, ppr, BRØD + 284, 284));
  const r = doc.createElementNS(W, 'w:r');
  const t = doc.createElementNS(W, 'w:t'); t.textContent = '–'; r.appendChild(t);
  r.appendChild(doc.createElementNS(W, 'w:tab'));
  p.appendChild(r);
  runs(doc, p, linje.replace(/^[-•–]\s+/, ''));
  return p;
}

/** "## Titel" giver en nummereret overskrift ét niveau under afsnittet, "###" to niveauer.
 *  Niveau 5 og dybere (og "####") bliver en unummereret fed underoverskrift. */
function overskriftP(doc: Doc, linje: string, base: number) {
  const m = /^(#{2,4})\s+(.*)$/.exec(linje)!;
  const niveau = m[1].length === 4 ? 99 : base + m[1].length - 1;
  if (niveau <= 4) { const p = pMedStil(doc, `Overskrift${niveau}`); runs(doc, p, m[2]); return p; }
  const p = pMedStil(doc, null, (ppr) => {
    ppr.appendChild(doc.createElementNS(W, 'w:keepNext'));
    const sp = doc.createElementNS(W, 'w:spacing'); sp.setAttributeNS(W, 'w:before', '200'); sp.setAttributeNS(W, 'w:after', '60'); ppr.appendChild(sp);
  });
  runs(doc, p, m[2], true);
  return p;
}

/** Tabel fra linjer "| a | b |". Første række er overskrift. */
function tabel(doc: Doc, rækker: string[][]) {
  const tbl = doc.createElementNS(W, 'w:tbl');
  const pr = doc.createElementNS(W, 'w:tblPr');
  const st = doc.createElementNS(W, 'w:tblStyle'); st.setAttributeNS(W, 'w:val', 'Tabel-Gitter'); pr.appendChild(st);
  const w = doc.createElementNS(W, 'w:tblW'); w.setAttributeNS(W, 'w:w', '5000'); w.setAttributeNS(W, 'w:type', 'pct'); pr.appendChild(w);
  tbl.appendChild(pr);
  const n = Math.max(...rækker.map((r) => r.length));
  // Kolonnebredder efter indholdets længde (min. 8 tegn), samlet tabelbredde.
  const laengde = Array.from({ length: n }, (_, c) => Math.max(9, ...rækker.map((r, ri) => Math.min(40, (r[c] ?? '').replace(/\*\*/g, '').length * (ri === 0 ? 1.2 : 1) + 2))));
  const sum = laengde.reduce((a, b) => a + b, 0);
  const bredder = laengde.map((l) => Math.round((TABELBREDDE * l) / sum));
  w.setAttributeNS(W, 'w:w', String(TABELBREDDE)); w.setAttributeNS(W, 'w:type', 'dxa');
  const ti = doc.createElementNS(W, 'w:tblInd'); ti.setAttributeNS(W, 'w:w', String(BRØD)); ti.setAttributeNS(W, 'w:type', 'dxa'); pr.appendChild(ti);
  const layout = doc.createElementNS(W, 'w:tblLayout'); layout.setAttributeNS(W, 'w:type', 'fixed'); pr.appendChild(layout);
  const grid = doc.createElementNS(W, 'w:tblGrid');
  for (const b of bredder) { const g = doc.createElementNS(W, 'w:gridCol'); g.setAttributeNS(W, 'w:w', String(b)); grid.appendChild(g); }
  tbl.appendChild(grid);
  rækker.forEach((række, ri) => {
    const tr = doc.createElementNS(W, 'w:tr');
    if (ri === 0) { const trpr = doc.createElementNS(W, 'w:trPr'); trpr.appendChild(doc.createElementNS(W, 'w:tblHeader')); tr.appendChild(trpr); }
    for (let c = 0; c < n; c++) {
      const tc = doc.createElementNS(W, 'w:tc');
      const tcpr = doc.createElementNS(W, 'w:tcPr');
      const tcw = doc.createElementNS(W, 'w:tcW'); tcw.setAttributeNS(W, 'w:w', String(bredder[c])); tcw.setAttributeNS(W, 'w:type', 'dxa'); tcpr.appendChild(tcw);
      if (ri === 0) {
        const shd = doc.createElementNS(W, 'w:shd');
        shd.setAttributeNS(W, 'w:val', 'clear'); shd.setAttributeNS(W, 'w:color', 'auto'); shd.setAttributeNS(W, 'w:fill', 'F2F2F2');
        tcpr.appendChild(shd);
      }
      tc.appendChild(tcpr);
      const p = pMedStil(doc, null, (ppr) => {
        const sp = doc.createElementNS(W, 'w:spacing'); sp.setAttributeNS(W, 'w:before', '40'); sp.setAttributeNS(W, 'w:after', '40'); ppr.appendChild(sp);
        const ind = doc.createElementNS(W, 'w:ind'); ind.setAttributeNS(W, 'w:left', '0'); ind.setAttributeNS(W, 'w:right', '0'); ind.setAttributeNS(W, 'w:firstLine', '0'); ppr.appendChild(ind);
        const jc = doc.createElementNS(W, 'w:jc'); jc.setAttributeNS(W, 'w:val', 'left'); ppr.appendChild(jc);
      });
      runs(doc, p, række[c] ?? '', ri === 0);
      tc.appendChild(p); tr.appendChild(tc);
    }
    tbl.appendChild(tr);
  });
  return tbl;
}

/** Filnavne i linjer af formen [figur: fil | figurtekst]. */
export function figurFiler(tekst: string): string[] {
  return tekst.split(/\n/).map((l) => FIGUR.exec(l.trim())?.[1]).filter((f): f is string => !!f);
}

const pngMaal = (b: Uint8Array) => ({ w: new DataView(b.buffer, b.byteOffset).getUint32(16), h: new DataView(b.buffer, b.byteOffset).getUint32(20) });

/** Indsætter et PNG-billede (15 cm bredt) og en billedtekst. */
async function figurP(zip: JSZip, doc: ReturnType<DOMParser['parseFromString']>, fil: string, billedtekst: string, png: Uint8Array, nr: number) {
  const relsSti = 'word/_rels/document.xml.rels';
  const rels = new DOMParser().parseFromString(await zip.file(relsSti)!.async('string'), 'text/xml');
  const R = 'http://schemas.openxmlformats.org/package/2006/relationships';
  const ider = new Set(Array.from({ length: rels.getElementsByTagNameNS(R, 'Relationship').length }, (_, i) => rels.getElementsByTagNameNS(R, 'Relationship')[i].getAttribute('Id')));
  let n = 1; while (ider.has(`rIdFig${n}`)) n++;
  const rid = `rIdFig${n}`, media = `media/figur_${Date.now()}_${n}.png`;
  zip.file(`word/${media}`, png);
  const rel = rels.createElementNS(R, 'Relationship');
  rel.setAttribute('Id', rid); rel.setAttribute('Type', 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/image'); rel.setAttribute('Target', media);
  rels.documentElement!.appendChild(rel);
  zip.file(relsSti, new XMLSerializer().serializeToString(rels));
  const ct = await zip.file('[Content_Types].xml')!.async('string');
  if (!/Extension="png"/i.test(ct)) zip.file('[Content_Types].xml', ct.replace('<Types', '<Types').replace(/(<Types[^>]*>)/, '$1<Default Extension="png" ContentType="image/png"/>'));

  const { w, h } = pngMaal(png);
  const cx = 15 * 360000, cy = Math.round((cx * h) / w);
  const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
  const descr = esc(`figur: ${fil}${billedtekst ? ` | ${billedtekst}` : ''}`);
  const id = 90000 + nr;
  const xml = `<w:p xmlns:w="${W}" xmlns:wp="${WP}" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><w:pPr><w:jc w:val="center"/></w:pPr><w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${cy}"/><wp:docPr id="${id}" name="Figur ${id}" descr="${descr}"/><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:nvPicPr><pic:cNvPr id="${id}" name="${esc(fil)}"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="${rid}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>`;
  const p = doc.importNode(new DOMParser().parseFromString(xml, "text/xml").documentElement!, true);
  const ud = [p];
  if (billedtekst) {
    const c = afsnitP(doc, billedtekst);
    const ppr = doc.createElementNS(W, 'w:pPr'); const st = doc.createElementNS(W, 'w:pStyle');
    st.setAttributeNS(W, 'w:val', 'Billedtekst'); ppr.appendChild(st); c.insertBefore(ppr, c.firstChild);
    ud.push(c);
  }
  return ud;
}

/** Erstatter indholdet af de angivne afsnit. Afsnit, der ikke findes, returneres i `ukendte`.
 *  Linjer af formen [figur: fil | tekst] bliver til billeder; PNG-data gives i `billeder` (nøgle = filnavn). */
export async function skrivAfsnit(buf: ArrayBuffer | Uint8Array, tekster: Record<string, string>, billeder: Record<string, Uint8Array> = {}, hele: string[] = []) {
  const { zip, doc } = await dokument(buf);
  let nr = 0;
  const felter = new Map(afsnitsfelter(doc).map((f) => [f.tag, f.el]));
  const ukendte = Object.keys(tekster).filter((t) => !felter.has(t));
  for (const [tag, tekst] of Object.entries(tekster)) {
    const sdt = felter.get(tag);
    if (!sdt) continue;
    const indhold = sdt.getElementsByTagNameNS(W, 'sdtContent')[0];
    while (indhold.firstChild) indhold.removeChild(indhold.firstChild);
    if (hele.includes(tag)) for (const el of efterfoelgende(sdt)) el.parentNode?.removeChild(el);
    const linjer = tekst.replace(/\r/g, '').split(/\n+/).map((l) => l.trim()).filter(Boolean);
    if (!linjer.length) linjer.push('');
    for (let i = 0; i < linjer.length; i++) {
      const l = linjer[i];
      const f = FIGUR.exec(l);
      if (f && billeder[f[1]]) { for (const p of await figurP(zip, doc, f[1], f[2] ?? '', billeder[f[1]], ++nr)) indhold.appendChild(p); continue; }
      if (/^\|.*\|$/.test(l)) {
        const rækker: string[][] = [];
        while (i < linjer.length && /^\|.*\|$/.test(linjer[i])) {
          const celler = linjer[i].slice(1, -1).split('|').map((c) => c.trim());
          if (!celler.every((c) => /^:?-{3,}:?$/.test(c))) rækker.push(celler);
          i++;
        }
        i--;
        indhold.appendChild(tabel(doc, rækker));
        indhold.appendChild(pMedStil(doc, null)); // luft efter tabellen
        continue;
      }
      if (/^#{2,4}\s+/.test(l)) { indhold.appendChild(overskriftP(doc, l, afsnitNiveau(sdt))); continue; }
      // "Tabel x: …" lige før en tabel bliver tabeloverskrift
      if (/^Tabel\s+[\d.]+[:.]/.test(l) && /^\|/.test(linjer[i + 1] ?? '')) { const p = pMedStil(doc, 'Tabeloverskrift', (ppr) => ind(doc, ppr, BRØD)); runs(doc, p, l); indhold.appendChild(p); continue; }
      indhold.appendChild(afsnitP(doc, l));
    }
  }
  zip.file('word/document.xml', new XMLSerializer().serializeToString(doc));
  const ud = await zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
  return { docx: ud, ukendte };
}
