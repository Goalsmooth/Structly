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

function tekstAf(sdt: XElement): string {
  const indhold = sdt.getElementsByTagNameNS(W, 'sdtContent')[0];
  const ps = indhold.getElementsByTagNameNS(W, 'p');
  const linjer: string[] = [];
  for (let i = 0; i < ps.length; i++) {
    // Figurer skrives tilbage som [figur: fil | tekst], så de overlever næste skriv_afsnit.
    const descr = ps[i].getElementsByTagNameNS(WP, 'docPr')[0]?.getAttribute('descr');
    if (descr?.startsWith('figur:')) { linjer.push(`[${descr}]`); continue; }
    if (stil(ps[i]) === 'Billedtekst' && i > 0 && ps[i - 1].getElementsByTagNameNS(WP, 'docPr')[0]?.getAttribute('descr')?.startsWith('figur:')) continue;
    const ts = ps[i].getElementsByTagNameNS(W, 't');
    let s = '';
    for (let j = 0; j < ts.length; j++) s += ts[j].textContent ?? '';
    linjer.push(s);
  }
  return linjer.join('\n').trim();
}

export async function laesAfsnit(buf: ArrayBuffer | Uint8Array): Promise<Record<string, string>> {
  const { doc } = await dokument(buf);
  return Object.fromEntries(afsnitsfelter(doc).map((f) => [f.tag, tekstAf(f.el)]));
}

function afsnitP(doc: ReturnType<DOMParser['parseFromString']>, linje: string) {
  const p = doc.createElementNS(W, 'w:p');
  const punkt = /^[-•–]\s+/.test(linje);
  if (punkt) {
    const ppr = doc.createElementNS(W, 'w:pPr');
    const st = doc.createElementNS(W, 'w:pStyle');
    st.setAttributeNS(W, 'w:val', 'Listeafsnit');
    ppr.appendChild(st);
    p.appendChild(ppr);
  }
  const r = doc.createElementNS(W, 'w:r');
  const t = doc.createElementNS(W, 'w:t');
  t.setAttributeNS('http://www.w3.org/XML/1998/namespace', 'xml:space', 'preserve');
  t.textContent = punkt ? `–  ${linje.replace(/^[-•–]\s+/, '')}` : linje;
  r.appendChild(t);
  p.appendChild(r);
  return p;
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
export async function skrivAfsnit(buf: ArrayBuffer | Uint8Array, tekster: Record<string, string>, billeder: Record<string, Uint8Array> = {}) {
  const { zip, doc } = await dokument(buf);
  let nr = 0;
  const felter = new Map(afsnitsfelter(doc).map((f) => [f.tag, f.el]));
  const ukendte = Object.keys(tekster).filter((t) => !felter.has(t));
  for (const [tag, tekst] of Object.entries(tekster)) {
    const sdt = felter.get(tag);
    if (!sdt) continue;
    const indhold = sdt.getElementsByTagNameNS(W, 'sdtContent')[0];
    while (indhold.firstChild) indhold.removeChild(indhold.firstChild);
    const linjer = tekst.replace(/\r/g, '').split(/\n+/).map((l) => l.trim()).filter(Boolean);
    for (const l of linjer.length ? linjer : ['']) {
      const f = FIGUR.exec(l);
      if (f && billeder[f[1]]) for (const p of await figurP(zip, doc, f[1], f[2] ?? '', billeder[f[1]], ++nr)) indhold.appendChild(p);
      else indhold.appendChild(afsnitP(doc, l));
    }
  }
  zip.file('word/document.xml', new XMLSerializer().serializeToString(doc));
  const ud = await zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
  return { docx: ud, ukendte };
}
