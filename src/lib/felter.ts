// Udfylder tekstfelter (w:sdt med tag) i alle dele af en DOCX. Virker både i browser og på server.
import JSZip from 'jszip';
import { DOMParser, XMLSerializer } from '@xmldom/xmldom';

const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const DELE = /^word\/(document|header\d*|footer\d*)\.xml$/;

export async function udfyldFelter(buf: ArrayBuffer | Uint8Array, vaerdier: Record<string, string>): Promise<Uint8Array> {
  const zip = await JSZip.loadAsync(buf);
  for (const navn of Object.keys(zip.files).filter((n) => DELE.test(n))) {
    const doc = new DOMParser().parseFromString(await zip.file(navn)!.async('string'), 'text/xml');
    const sdts = doc.getElementsByTagNameNS(W, 'sdt');
    let aendret = false;
    for (let i = 0; i < sdts.length; i++) {
      const pr = sdts[i].getElementsByTagNameNS(W, 'sdtPr')[0];
      const tag = pr?.getElementsByTagNameNS(W, 'tag')[0]?.getAttributeNS(W, 'val');
      if (!tag || !(tag in vaerdier) || !pr.getElementsByTagNameNS(W, 'text')[0]) continue;
      const ts = sdts[i].getElementsByTagNameNS(W, 'sdtContent')[0].getElementsByTagNameNS(W, 't');
      if (!ts.length) continue;
      ts[0].textContent = vaerdier[tag];
      for (let j = 1; j < ts.length; j++) ts[j].textContent = '';
      aendret = true;
    }
    if (aendret) zip.file(navn, new XMLSerializer().serializeToString(doc));
  }
  return zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
}
