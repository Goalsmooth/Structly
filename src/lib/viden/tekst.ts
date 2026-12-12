// Tekst fra Word (.docx) og tekstfiler (.txt, .md), med overskrifter som "# ", så de kan deles op i afsnit.
import JSZip from 'jszip';
import { DOMParser } from '@xmldom/xmldom';

const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';

export async function docxTilTekst(buf: Uint8Array): Promise<string> {
  const zip = await JSZip.loadAsync(buf);
  const xml = await zip.file('word/document.xml')?.async('string');
  if (!xml) throw new Error('Filen er ikke et gyldigt Word-dokument.');
  const doc = new DOMParser().parseFromString(xml, 'text/xml');
  const linjer: string[] = [];
  const afsnit = doc.getElementsByTagNameNS(W, 'p');
  for (let i = 0; i < afsnit.length; i++) {
    const p = afsnit[i];
    let tekst = '';
    const t = p.getElementsByTagNameNS(W, '*');
    for (let j = 0; j < t.length; j++) {
      const e = t[j];
      if (e.localName === 't') tekst += e.textContent ?? '';
      else if (e.localName === 'tab') tekst += ' ';
      else if (e.localName === 'br') tekst += '\n';
    }
    tekst = tekst.trim();
    if (!tekst) continue;
    const stil = p.getElementsByTagNameNS(W, 'pStyle')[0]?.getAttributeNS(W, 'val') ?? '';
    const niveau = /^(Heading|Overskrift|berschrift)\s?(\d)$/i.exec(stil)?.[2] ?? (/^Title$|^Titel$/i.test(stil) ? '1' : null);
    // Celler i tabeller bliver til linjer; det er nok til søgning.
    linjer.push(niveau ? `${'#'.repeat(+niveau)} ${tekst}` : tekst);
  }
  return linjer.join('\n');
}

export const erTekstfil = (navn: string) => /\.(txt|md|markdown|csv)$/i.test(navn);
export const erWord = (navn: string) => /\.docx$/i.test(navn);
export const erPdf = (navn: string) => /\.pdf$/i.test(navn);
