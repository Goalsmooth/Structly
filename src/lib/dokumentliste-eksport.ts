import 'server-only';
// Eksport af A0 Dokumentfortegnelse: Excel (firmaets skabelon), Word (bygget her) og PDF (Word konverteret af ONLYOFFICE).
import { randomUUID } from 'node:crypto';
import JSZip from 'jszip';
import { supabaseAdmin } from './supabase/admin';
import { ONLYOFFICE_URL, signer } from './onlyoffice';
import { a0Filnavn, type Firma, type Raekke } from './dokumentliste';
import { datoDK, type Sag } from './sag';

export type A0Data = { sag: Sag; raekker: Raekke[]; firmaer: Firma[]; idag: string };

export function a0Hoved({ sag, raekker, idag }: A0Data) {
  const a0 = raekker.find((r) => r.kode === 'A0');
  return {
    dato: a0?.vis.dato && a0.vis.dato !== '-' ? a0.vis.dato : datoDK(idag),
    revision: a0?.vis.revision ?? '-',
    revisionsdato: a0?.vis.revisionsdato ?? '-',
    filnavn: a0Filnavn(sag.sagsnummer),
    formaal: `konstruktionsdokumentationen vedr. ${sag.adresse ?? 'sagen'}.`,
  };
}

// ---------- Word ----------
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const FONT = 'Trebuchet MS';
const run = (t: string, o: { b?: boolean; sz?: number; farve?: string } = {}) =>
  `<w:r><w:rPr>${o.b ? '<w:b/>' : ''}${o.farve ? `<w:color w:val="${o.farve}"/>` : ''}${o.sz ? `<w:sz w:val="${o.sz}"/><w:szCs w:val="${o.sz}"/>` : ''}</w:rPr><w:t xml:space="preserve">${esc(t)}</w:t></w:r>`;
const para = (indhold: string, o: { jc?: string; efter?: number; foer?: number; keep?: boolean } = {}) =>
  `<w:p><w:pPr>${o.keep ? '<w:keepNext/>' : ''}<w:spacing w:before="${o.foer ?? 0}" w:after="${o.efter ?? 0}"/>${o.jc ? `<w:jc w:val="${o.jc}"/>` : ''}</w:pPr>${indhold}</w:p>`;
const KANT = '<w:tcBorders><w:bottom w:val="single" w:sz="4" w:color="BFBFBF"/></w:tcBorders>';
const celle = (w: number, indhold: string, o: { span?: number; fyld?: string; jc?: string; kant?: boolean } = {}) =>
  `<w:tc><w:tcPr><w:tcW w:w="${w}" w:type="dxa"/>${o.span ? `<w:gridSpan w:val="${o.span}"/>` : ''}${o.kant === false ? '' : KANT}${o.fyld ? `<w:shd w:val="clear" w:color="auto" w:fill="${o.fyld}"/>` : ''}<w:vAlign w:val="center"/></w:tcPr>${para(indhold, { jc: o.jc })}</w:tc>`;

// A4 stående, 2 cm margener: 9638 twips til tabellen.
const KOL = [
  { navn: 'Afsnitsnr.', w: 1250 }, { navn: 'Titel', w: 2628 }, { navn: 'Dato', w: 1000 }, { navn: 'Rev.', w: 480 },
  { navn: 'Rev. dato', w: 1000 }, { navn: 'Firma', w: 760 }, { navn: 'Udarb.', w: 600 }, { navn: 'Kontr.', w: 600 },
  { navn: 'Godk.', w: 600 }, { navn: 'Udsendt', w: 720 },
];
const BREDDE = KOL.reduce((s, k) => s + k.w, 0);

export async function a0Word(d: A0Data): Promise<Buffer> {
  const { sag } = d;
  const h = a0Hoved(d);
  const info: [string, string][] = [
    ['Adresse:', sag.adresse ?? '-'], ['Matr.nr.:', sag.matrikel ?? '-'], ['Sagsnr.:', sag.sagsnummer ?? '-'], ['Dato:', h.dato],
    ['Revision:', h.revision], ['Revisionsdato:', h.revisionsdato], ['Udførende:', sag.udfoert_af ?? '-'], ['Filnavn:', h.filnavn],
  ];
  const infoTabel = `<w:tbl><w:tblPr><w:tblW w:w="${BREDDE}" w:type="dxa"/><w:tblLayout w:type="fixed"/></w:tblPr><w:tblGrid><w:gridCol w:w="1800"/><w:gridCol w:w="${BREDDE - 1800}"/></w:tblGrid>
${info.map(([k, v]) => `<w:tr>${celle(1800, run(k, { farve: '595959' }), { kant: false })}${celle(BREDDE - 1800, run(v), { kant: false })}</w:tr>`).join('')}</w:tbl>`;

  const hovedraekke = `<w:tr><w:trPr><w:tblHeader/><w:cantSplit/></w:trPr>${KOL.map((k, i) =>
    celle(k.w, run(k.navn, { b: true, sz: 14 }), { fyld: 'EDEDEB', jc: i >= 2 ? 'center' : undefined })).join('')}</w:tr>`;
  const raekker = d.raekker.map((r) => {
    if (r.type === 'overskrift') {
      return `<w:tr><w:trPr><w:cantSplit/></w:trPr>${celle(BREDDE, run(r.afsnitsnr, { b: true }), { span: KOL.length, kant: false })}</w:tr>`;
    }
    const v = r.vis;
    const vaerdier = [r.afsnitsnr, r.titel, v.dato, v.revision, v.revisionsdato, v.firma, v.udarbejdet_af, v.kontrolleret_af, v.godkendt_af, v.udsendt ? 'Ja' : '-'];
    return `<w:tr><w:trPr><w:cantSplit/></w:trPr>${KOL.map((k, i) => celle(k.w, run(vaerdier[i] || '-', { sz: 16 }), { jc: i >= 2 ? 'center' : undefined })).join('')}</w:tr>`;
  }).join('');
  const liste = `<w:tbl><w:tblPr><w:tblW w:w="${BREDDE}" w:type="dxa"/><w:tblLayout w:type="fixed"/><w:tblCellMar><w:left w:w="57" w:type="dxa"/><w:right w:w="57" w:type="dxa"/></w:tblCellMar></w:tblPr>
<w:tblGrid>${KOL.map((k) => `<w:gridCol w:w="${k.w}"/>`).join('')}</w:tblGrid>${hovedraekke}${raekker}</w:tbl>`;

  const body = [
    para(run(sag.navn, { b: true, sz: 32 }), { efter: 60 }),
    para(run('A0 Dokumentfortegnelse', { sz: 26, farve: '404040' }), { efter: 240 }),
    infoTabel,
    para(run('Formålet med dokumentet', { b: true }), { foer: 240, efter: 60 }),
    para(run(`Formålet med dokumentet er at vise de dokumenter, der er gældende for ${h.formaal}`), { efter: 60 }),
    para(run('Nærværende dokument er dynamisk og udfyldes løbende.'), { efter: 240 }),
    liste,
    para(run('Note', { b: true, sz: 16 }), { foer: 200, efter: 40, keep: true }),
    ...d.firmaer.map((f) => para(run(`${f.kort}`, { sz: 16, b: true }) + run(`  ${f.navn}`, { sz: 16 }))),
  ].join('\n');

  const document = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
<w:body>${body}
<w:sectPr><w:footerReference w:type="default" r:id="rIdFod"/><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134" w:header="567" w:footer="567" w:gutter="0"/></w:sectPr>
</w:body></w:document>`;
  const fld = (instr: string) => `<w:r><w:rPr><w:sz w:val="16"/></w:rPr><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:rPr><w:sz w:val="16"/></w:rPr><w:instrText xml:space="preserve"> ${instr} </w:instrText></w:r><w:r><w:rPr><w:sz w:val="16"/></w:rPr><w:fldChar w:fldCharType="separate"/></w:r><w:r><w:rPr><w:sz w:val="16"/></w:rPr><w:t>1</w:t></w:r><w:r><w:rPr><w:sz w:val="16"/></w:rPr><w:fldChar w:fldCharType="end"/></w:r>`;
  const footer = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:ftr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:p><w:pPr><w:tabs><w:tab w:val="right" w:pos="${BREDDE}"/></w:tabs></w:pPr>${run(h.filnavn, { sz: 16, farve: '595959' })}<w:r><w:tab/></w:r>${run('Side ', { sz: 16 })}${fld('PAGE')}${run(' af ', { sz: 16 })}${fld('NUMPAGES')}</w:p></w:ftr>`;
  const styles = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
<w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="${FONT}" w:hAnsi="${FONT}" w:cs="${FONT}" w:eastAsia="${FONT}"/><w:sz w:val="18"/><w:szCs w:val="18"/><w:lang w:val="da-DK"/></w:rPr></w:rPrDefault>
<w:pPrDefault><w:pPr><w:spacing w:after="0" w:line="252" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>
<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style>
</w:styles>`;
  const zip = new JSZip();
  zip.file('[Content_Types].xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>
<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>
<Override PartName="/word/footer1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/></Types>`);
  zip.file('_rels/.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`);
  zip.file('word/_rels/document.xml.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rIdStyles" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/><Relationship Id="rIdFod" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer" Target="footer1.xml"/></Relationships>`);
  zip.file('word/document.xml', document);
  zip.file('word/styles.xml', styles);
  zip.file('word/footer1.xml', footer);
  return zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
}

// ---------- PDF ----------
/** Konverterer Word-filen til PDF med ONLYOFFICE Document Servers ConvertService. */
export async function a0Pdf(docx: Buffer, titel: string): Promise<Buffer> {
  if (!ONLYOFFICE_URL) throw new Error('PDF kræver ONLYOFFICE_URL (Document Server).');
  const sb = supabaseAdmin();
  const key = randomUUID();
  const sti = `_editor/${key}.docx`;
  const up = await sb.storage.from('dokumenter').upload(sti, docx, { contentType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' });
  if (up.error) throw new Error(up.error.message);
  try {
    const signed = await sb.storage.from('dokumenter').createSignedUrl(sti, 600);
    if (signed.error) throw new Error(signed.error.message);
    const payload = { async: false, filetype: 'docx', outputtype: 'pdf', key, title: `${titel}.docx`, url: signed.data.signedUrl };
    const res = await fetch(`${ONLYOFFICE_URL}/converter`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json', authorization: `Bearer ${signer({ payload })}` },
      body: JSON.stringify({ ...payload, token: signer(payload) }),
    });
    const svar = (await res.json().catch(() => ({}))) as { fileUrl?: string; endConvert?: boolean; error?: number };
    if (!res.ok || svar.error || !svar.fileUrl) throw new Error(`Konvertering til PDF fejlede (${svar.error ?? res.status}).`);
    const pdf = await fetch(svar.fileUrl);
    if (!pdf.ok) throw new Error(`PDF kunne ikke hentes (${pdf.status}).`);
    return Buffer.from(await pdf.arrayBuffer());
  } finally {
    await sb.storage.from('dokumenter').remove([sti]);
  }
}
