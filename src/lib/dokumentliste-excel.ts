import 'server-only';
// A0 som Excel i firmaets skabelon (public/templates/A0.xlsx). Skabelonen redigeres direkte i XML, så logoet i sidehovedet,
// afkrydsningsfelterne i "Udsendt" og al formatering bevares (ExcelJS taber dem).
import JSZip from 'jszip';
import { a0Hoved, type A0Data } from './dokumentliste-eksport';
import { brugFirmaExcel } from './brevpapir';
import type { FirmaLayout } from './firma-felter';

const xesc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const KOLS = 'ABCDEFGHIJ';
const tekstCelle = (ref: string, s: string | undefined, v: string) =>
  `<c r="${ref}"${s ? ` s="${s}"` : ''} t="inlineStr"><is><t xml:space="preserve">${xesc(v)}</t></is></c>`;

/** Erstatter en celle med en tekst og beholder dens formatering. */
function saetCelle(xml: string, ref: string, v: string) {
  const re = new RegExp(`<c r="${ref}"([^>]*?)(?:/>|>[\\s\\S]*?</c>)`);
  return xml.replace(re, (_m, attr: string) => tekstCelle(ref, attr.match(/ s="(\d+)"/)?.[1], v));
}

type RaekkeStil = { s: (string | undefined)[]; ht?: string };
/** Stilarter (s-attributter) for kolonne A–I i en skabelonrække. */
function raekkeStil(xml: string, nr: number): RaekkeStil {
  const row = xml.match(new RegExp(`<row r="${nr}"[^>]*>([\\s\\S]*?)</row>`));
  const ht = row?.[0].match(/ ht="([\d.]+)"/)?.[1];
  const s = [...'ABCDEFGHI'].map((k) => row?.[1].match(new RegExp(`<c r="${k}${nr}"(?: s="(\\d+)")?`))?.[1]);
  return { s, ht };
}

const tekst = async (zip: JSZip, sti: string) => {
  const f = zip.file(sti);
  if (!f) throw new Error(`A0-skabelonen mangler ${sti}`);
  return f.async('string');
};

export async function a0Excel(skabelon: ArrayBuffer | Buffer, d: A0Data, firma?: FirmaLayout | null): Promise<Buffer> {
  const zip = await JSZip.loadAsync(skabelon);
  if (firma) await brugFirmaExcel(zip, firma);
  const h = a0Hoved(d);
  const { sag } = d;

  // Forside
  let f = await tekst(zip, 'xl/worksheets/sheet1.xml');
  const forside: [string, string][] = [
    ['A1', sag.navn], ['C4', sag.adresse ?? '-'], ['C5', sag.matrikel ?? '-'], ['C6', sag.sagsnummer ?? '-'], ['C7', h.dato],
    ['C8', h.revision], ['C9', h.revisionsdato], ['C10', sag.udfoert_af ?? '-'], ['C11', `${h.filnavn}.xlsx`], ['A15', h.formaal],
  ];
  for (const [ref, v] of forside) f = saetCelle(f, ref, v);
  zip.file('xl/worksheets/sheet1.xml', f);

  // Dokumentliste: rækkerne skrives forfra med skabelonens formatering. Ny kolonne D "Rev." mellem Dato og Rev. dato.
  let l = await tekst(zip, 'xl/worksheets/sheet2.xml');
  const S = {
    hoved: raekkeStil(l, 1), mellemrum: raekkeStil(l, 2), dok: raekkeStil(l, 5), bilag: raekkeStil(l, 6),
    overskrift: raekkeStil(l, 4), note: raekkeStil(l, 49), firma: raekkeStil(l, 51),
  };
  const raekker: string[] = [];
  const skriv = (stil: RaekkeStil, v: (string | boolean | undefined)[]) => {
    const nr = raekker.length + 1;
    const s = [stil.s[0], stil.s[1], stil.s[2], stil.s[2], ...stil.s.slice(3)]; // D (Rev.) arver Dato-kolonnens stil
    const celler = s.map((st, i) => {
      const ref = `${KOLS[i]}${nr}`, x = v[i];
      if (typeof x === 'boolean') return `<c r="${ref}"${st ? ` s="${st}"` : ''} t="b"><v>${x ? 1 : 0}</v></c>`;
      return x ? tekstCelle(ref, st, x) : `<c r="${ref}"${st ? ` s="${st}"` : ''}/>`;
    }).join('');
    raekker.push(`<row r="${nr}" spans="1:10"${stil.ht ? ` ht="${stil.ht}" customHeight="1"` : ''}>${celler}</row>`);
  };
  skriv(S.hoved, ['Afsnitsnr.', 'Titel', 'Dato', 'Rev.', 'Rev. dato', 'Firma', 'Udarbejdet af', 'Kontrolleret af', 'Godkendt af', 'Udsendt']);
  skriv(S.mellemrum, []);
  for (const r of d.raekker) {
    if (r.type === 'overskrift') { skriv(S.overskrift, [r.afsnitsnr]); continue; }
    const v = r.vis;
    const under = /^bilag/i.test(r.afsnitsnr) || /\d-\d/.test(r.afsnitsnr); // bilag og underafsnit med mindre skrift som i skabelonen
    skriv(under ? S.bilag : S.dok, [r.afsnitsnr, r.titel, v.dato, v.revision, v.revisionsdato, v.firma, v.udarbejdet_af, v.kontrolleret_af, v.godkendt_af, v.udsendt]);
  }
  skriv(S.mellemrum, []);
  skriv(S.note, ['Note']);
  for (const fi of d.firmaer) skriv(S.firma, [fi.kort, fi.navn]);
  const sidste = raekker.length;

  const kolonner = '<cols><col min="1" max="1" width="10.7109375" customWidth="1"/><col min="2" max="2" width="70" customWidth="1"/>'
    + '<col min="3" max="3" width="9.5" style="19" customWidth="1"/><col min="4" max="4" width="4.7109375" style="19" customWidth="1"/>'
    + '<col min="5" max="5" width="9.5" style="19" customWidth="1"/><col min="6" max="6" width="7.5703125" style="3" customWidth="1"/>'
    + '<col min="7" max="9" width="5.28515625" style="3" customWidth="1"/><col min="10" max="10" width="4" style="3" customWidth="1"/></cols>';
  l = l.replace(/<sheetData>[\s\S]*<\/sheetData>|<sheetData\/>/, `<sheetData>${raekker.join('')}</sheetData>`)
    .replace(/<dimension ref="[^"]*"\/>/, `<dimension ref="A1:J${sidste}"/>`)
    .replace(/<cols>[\s\S]*?<\/cols>/, kolonner)
    .replace(/<selection [^>]*\/>/, '<selection activeCell="A1" sqref="A1"/>')
    .replace(/Sagsnavn:[^\n]*\nSagsnr\.:[^\n]*\nDato:[^\n]*/, () =>
      `Sagsnavn: ${xesc(sag.navn.replace(/&/g, '&&'))}\nSagsnr.: ${xesc(sag.sagsnummer ?? '-')}\nDato: ${h.dato} `);
  zip.file('xl/worksheets/sheet2.xml', l);

  // Udskriftsområdet følger listen. Beregningskæden passer ikke længere til formlerne, så Excel bygger den selv.
  zip.file('xl/workbook.xml', (await tekst(zip, 'xl/workbook.xml'))
    .replace(/(<definedName name="_xlnm\.Print_Area" localSheetId="1">)[^<]*/, `$1Dokumentliste!$$A$$1:$$J$$${sidste}`));
  if (zip.file('xl/calcChain.xml')) {
    zip.remove('xl/calcChain.xml');
    zip.file('[Content_Types].xml', (await tekst(zip, '[Content_Types].xml')).replace(/<Override PartName="\/xl\/calcChain\.xml"[^>]*\/>/, ''));
    zip.file('xl/_rels/workbook.xml.rels', (await tekst(zip, 'xl/_rels/workbook.xml.rels')).replace(/<Relationship [^>]*calcChain[^>]*\/>/, ''));
  }
  return zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
}
