// Udfylder tekstfelter (w:sdt med tag) i alle dele af en DOCX. Virker både i browser og på server.
import JSZip from 'jszip';
import { DOMParser, XMLSerializer, type Document as XDoc, type Element as XEl } from '@xmldom/xmldom';
import { brugSkrifttype } from '@/lib/skrifttype';
import { firmaFelter, type FirmaLayout } from '@/lib/firma-felter';

const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const W15 = 'http://schemas.microsoft.com/office/word/2012/wordml';
const DELE = /^word\/(document|header\d*|footer\d*)\.xml$/;

/** Indholdskontroller beholdes (de bærer stamdata og afsnitsfelter), men vises uden ramme. */
function skjulRamme(doc: XDoc, pr: XEl): boolean {
  if (pr.getElementsByTagNameNS(W15, 'appearance').length) return false;
  const a = doc.createElementNS(W15, 'w15:appearance');
  a.setAttributeNS(W15, 'w15:val', 'hidden');
  pr.appendChild(a);
  return true;
}

/**
 * Udfylder felterne med vaerdier. Med firma lægges firmaets logo, farve og brevpapir også på, og firmafelterne
 * (Firmanavn, Firmaadresse …) udfyldes. Uden firma bevarer firmafelterne deres tekst (fx ved gem i editoren).
 */
export async function udfyldFelter(buf: ArrayBuffer | Uint8Array, vaerdier: Record<string, string>, firma?: FirmaLayout | null): Promise<Uint8Array> {
  const zip = await JSZip.loadAsync(buf);
  if (firma) {
    // Brevpapirkoden indlæses kun på serveren, når der er et firma, så browserens fletning forbliver lille.
    const { brugFirma } = await import('@/lib/brevpapir');
    await brugFirma(zip, firma);
    vaerdier = { ...firmaFelter(firma.profil), ...vaerdier };
  }
  for (const navn of Object.keys(zip.files).filter((n) => DELE.test(n))) {
    const doc = new DOMParser().parseFromString(await zip.file(navn)!.async('string'), 'text/xml');
    // Fast liste: xmldoms lister er "levende" og gennemløber hele dokumentet igen ved hver ændring,
    // hvilket gjorde fletningen af store dokumenter mange gange langsommere.
    const sdts = Array.from(doc.getElementsByTagNameNS(W, 'sdt'));
    let aendret = false;
    for (let i = 0; i < sdts.length; i++) {
      const pr = sdts[i].getElementsByTagNameNS(W, 'sdtPr')[0];
      if (pr && skjulRamme(doc, pr)) aendret = true;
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
  await brugSkrifttype(zip);
  return zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
}
