// Læs og skriv afsnitsfelter (w:sdt med tag "afsnit:<nr>") direkte i en DOCX på serveren.
import JSZip from 'jszip';
import { DOMParser, XMLSerializer, type Element as XElement } from '@xmldom/xmldom';

const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
export const PLADSHOLDER = 'Skriv';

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

function tekstAf(sdt: XElement): string {
  const indhold = sdt.getElementsByTagNameNS(W, 'sdtContent')[0];
  const ps = indhold.getElementsByTagNameNS(W, 'p');
  const linjer: string[] = [];
  for (let i = 0; i < ps.length; i++) {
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

/** Erstatter indholdet af de angivne afsnit. Afsnit, der ikke findes, returneres i `ukendte`. */
export async function skrivAfsnit(buf: ArrayBuffer | Uint8Array, tekster: Record<string, string>) {
  const { zip, doc } = await dokument(buf);
  const felter = new Map(afsnitsfelter(doc).map((f) => [f.tag, f.el]));
  const ukendte = Object.keys(tekster).filter((t) => !felter.has(t));
  for (const [tag, tekst] of Object.entries(tekster)) {
    const sdt = felter.get(tag);
    if (!sdt) continue;
    const indhold = sdt.getElementsByTagNameNS(W, 'sdtContent')[0];
    while (indhold.firstChild) indhold.removeChild(indhold.firstChild);
    const linjer = tekst.replace(/\r/g, '').split(/\n+/).map((l) => l.trim()).filter(Boolean);
    for (const l of linjer.length ? linjer : ['']) indhold.appendChild(afsnitP(doc, l));
  }
  zip.file('word/document.xml', new XMLSerializer().serializeToString(doc));
  const ud = await zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
  return { docx: ud, ukendte };
}
