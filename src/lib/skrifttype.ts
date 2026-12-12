// Fælles skrifttype for alle dokumenter. Skabelonerne er lavet i Trebuchet MS (og temaets Calibri);
// de skiftes til SKRIFTTYPE, hver gang et dokument åbnes, hentes eller skrives af AI-agenten,
// så både nye og eksisterende sager får samme skrift. Formler beholder Cambria Math.
import type JSZip from 'jszip';

export const SKRIFTTYPE = 'Arial';
const GAMLE = ['Trebuchet MS'];
const DELE = /^word\/(document|styles|numbering|footnotes|endnotes|header\d*|footer\d*)\.xml$/;
const TEMA = /^word\/theme\/theme\d*\.xml$/;

export async function brugSkrifttype(zip: JSZip): Promise<void> {
  const gamle = new RegExp(`w:(ascii|hAnsi|cs|eastAsia)="(?:${GAMLE.join('|')})"`, 'g');
  for (const navn of Object.keys(zip.files)) {
    if (DELE.test(navn)) {
      const xml = await zip.file(navn)!.async('string');
      const ny = xml.replace(gamle, `w:$1="${SKRIFTTYPE}"`);
      if (ny !== xml) zip.file(navn, ny);
    } else if (TEMA.test(navn)) {
      // Temaets overskrifts- og brødtekstskrift (bruges af tekst uden fast skrifttype, fx sidehoved og -fod).
      const xml = await zip.file(navn)!.async('string');
      const ny = xml.replace(/(<a:(?:majorFont|minorFont)>\s*<a:latin typeface=")[^"]*("[^>]*?)(?:\s*panose="[^"]*")?(\s*\/>)/g, `$1${SKRIFTTYPE}$2$3`);
      if (ny !== xml) zip.file(navn, ny);
    }
  }
}
