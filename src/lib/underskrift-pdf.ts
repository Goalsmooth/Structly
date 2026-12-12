// Underskriftssiden i PDF'en: en side bagerst med alle underskrifter og kontrolkoden,
// og en lille note nederst på hver side. Ren pdf-lib, så den kan testes uden server.
import { PDFDocument, StandardFonts, rgb, type PDFFont } from 'pdf-lib';
import { ROLLE_TEKST, underskriftTid, visKode, type Underskrift } from './underskrift-felles';

/** Tekst, som standardskriften ikke kan skrive (fx emoji), erstattes med "?". */
function sikker(font: PDFFont, s: string) {
  return [...s].map((c) => { try { font.encodeText(c); return c; } catch { return '?'; } }).join('');
}

type Linje = Pick<Underskrift, 'navn' | 'email' | 'rolle' | 'oprettet'>;

/** Lægger en underskriftsside bagerst og en lille note nederst på hver side. */
export async function stempel(basis: Uint8Array, info: { dokument: string; sag: string; revision: string; kode: string; url: string }, linjer: Linje[]) {
  const pdf = await PDFDocument.load(basis);
  const [alm, fed] = await Promise.all([pdf.embedFont(StandardFonts.Helvetica), pdf.embedFont(StandardFonts.HelveticaBold)]);
  const graa = rgb(0.42, 0.44, 0.43), sort = rgb(0.1, 0.11, 0.1), groen = rgb(0.1, 0.42, 0.3);
  const kode = visKode(info.kode);

  for (const side of pdf.getPages()) {
    side.drawText(sikker(alm, `Underskrevet digitalt i Structly · kontrolkode ${kode}`), { x: 28, y: 14, size: 7, font: alm, color: graa });
  }

  const side = pdf.addPage([595.28, 841.89]);
  const v = 56;
  let y = 780;
  const skriv = (t: string, o: { size?: number; font?: PDFFont; color?: typeof sort; x?: number } = {}) => {
    side.drawText(sikker(o.font ?? alm, t), { x: o.x ?? v, y, size: o.size ?? 10, font: o.font ?? alm, color: o.color ?? sort });
  };
  skriv('Underskrifter', { size: 20, font: fed }); y -= 30;
  skriv(info.dokument, { size: 11, font: fed }); y -= 16;
  skriv(info.sag, { color: graa }); y -= 14;
  skriv(`Revision ${info.revision}`, { color: graa }); y -= 34;

  for (const l of linjer) {
    side.drawRectangle({ x: v, y: y - 62, width: 483, height: 78, borderColor: rgb(0.85, 0.86, 0.85), borderWidth: 0.8 });
    side.drawRectangle({ x: v, y: y - 62, width: 3, height: 78, color: groen });
    skriv(ROLLE_TEKST[l.rolle].toUpperCase(), { size: 8, font: fed, color: groen, x: v + 16 }); y -= 18;
    skriv(l.navn, { size: 13, font: fed, x: v + 16 }); y -= 16;
    skriv(`Underskrevet ${underskriftTid(l.oprettet)}`, { x: v + 16 }); y -= 14;
    skriv(`Identitet bekræftet med adgangskode til Structly-kontoen ${l.email}`, { size: 9, color: graa, x: v + 16 }); y -= 44;
    if (y < 200) break;
  }

  y = 150;
  side.drawLine({ start: { x: v, y: y + 22 }, end: { x: v + 483, y: y + 22 }, thickness: 0.6, color: rgb(0.85, 0.86, 0.85) });
  skriv('Kontrolkode', { size: 8, font: fed, color: graa }); y -= 22;
  skriv(kode, { size: 20, font: fed }); y -= 22;
  skriv(`Tjek underskrifterne, og at filen er uændret, på ${info.url}`, { size: 9 }); y -= 14;
  skriv('Hver underskrift er gemt med tidspunkt og et fingeraftryk (SHA-256) af denne PDF.', { size: 9, color: graa }); y -= 12;
  skriv('Ændres filen bagefter, passer fingeraftrykket ikke længere.', { size: 9, color: graa });

  pdf.setTitle(info.dokument);
  pdf.setProducer('Structly');
  return pdf.save();
}

