// Lægger firmaets udseende på et Word-dokument eller A0 i Excel:
// - logoet byttes ind i skabelonernes pladsholder "Firmalogo" (proportionerne bevares inden for pladsholderens ramme),
// - skabelonernes neutrale farve byttes med firmaets farve,
// - har firmaet uploadet sit eget brevpapir (DOCX), bruges dets sidehoved på forsiden og dets sidefod på alle sider.
//   Sidehovedet på de følgende sider beholder dokumentets titel og sagsdata, men med firmaets logo.
// Alt sker i XML, og delene får faste navne, så det kan gentages hver gang et dokument åbnes uden at vokse.
import JSZip from 'jszip';
import { DOMParser, XMLSerializer, type Document as XDoc, type Element as XEl } from '@xmldom/xmldom';
import { STANDARD_FARVE, gyldigFarve, type FirmaLayout } from '@/lib/firma-felter';

const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const WP = 'http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing';
const A = 'http://schemas.openxmlformats.org/drawingml/2006/main';
const PR = 'http://schemas.openxmlformats.org/package/2006/relationships';
const CT = 'http://schemas.openxmlformats.org/package/2006/content-types';
const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const HEADER_CT = 'application/vnd.openxmlformats-officedocument.wordprocessingml.header+xml';
const FOOTER_CT = 'application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml';

const parse = (s: string) => new DOMParser().parseFromString(s, 'text/xml');
const ser = (d: XDoc) => new XMLSerializer().serializeToString(d);
const els = (n: XDoc | XEl, ns: string, t: string) => Array.from(n.getElementsByTagNameNS(ns, t));
const tekst = async (zip: JSZip, sti: string) => (zip.file(sti) ? zip.file(sti)!.async('string') : null);

// ---------- billeder ----------

/** Bredde og højde i pixels for PNG og JPEG. */
export function billedMaal(b: Uint8Array): { w: number; h: number; ext: 'png' | 'jpeg' } | null {
  if (b[0] === 0x89 && b[1] === 0x50) {
    const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
    return { w: v.getUint32(16), h: v.getUint32(20), ext: 'png' };
  }
  if (b[0] === 0xff && b[1] === 0xd8) {
    let i = 2;
    while (i + 9 < b.length) {
      if (b[i] !== 0xff) { i++; continue; }
      const m = b[i + 1];
      const len = (b[i + 2] << 8) | b[i + 3];
      if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) {
        return { h: (b[i + 5] << 8) | b[i + 6], w: (b[i + 7] << 8) | b[i + 8], ext: 'jpeg' };
      }
      i += 2 + len;
    }
  }
  return null;
}

/** Største størrelse med billedets proportioner inden for rammen bx × by. */
const passer = (w: number, h: number, bx: number, by: number) => {
  const s = Math.min(bx / w, by / h);
  return { cx: Math.round(w * s), cy: Math.round(h * s) };
};

async function sikrDefault(zip: JSZip, ext: string, type: string) {
  const ct = parse((await tekst(zip, '[Content_Types].xml'))!);
  const findes = els(ct, CT, 'Default').some((d) => d.getAttribute('Extension')?.toLowerCase() === ext);
  if (findes) return;
  const d = ct.createElementNS(CT, 'Default');
  d.setAttribute('Extension', ext); d.setAttribute('ContentType', type);
  ct.documentElement!.insertBefore(d, ct.documentElement!.firstChild);
  zip.file('[Content_Types].xml', ser(ct));
}

const relsSti = (part: string) => { const i = part.lastIndexOf('/'); return `${part.slice(0, i)}/_rels/${part.slice(i + 1)}.rels`; };
const fuldSti = (part: string, target: string) => {
  const dir = part.slice(0, part.lastIndexOf('/')).split('/');
  for (const s of target.split('/')) { if (s === '..') dir.pop(); else if (s !== '.') dir.push(s); }
  return dir.join('/');
};
const relativ = (part: string, sti: string) => (sti.startsWith('word/') && part.startsWith('word/') ? sti.slice(5) : sti);

/** Logoet i alle sidehoveder, hvor skabelonen har pladsholderen "Firmalogo". */
async function brugLogo(zip: JSZip, logo: Uint8Array) {
  const maal = billedMaal(logo);
  if (!maal) return;
  const ext = maal.ext === 'png' ? 'png' : 'jpeg';
  const sti = `word/media/firmalogo.${ext}`;
  let brugt = false;
  for (const part of Object.keys(zip.files).filter((n) => /^word\/header[^/]*\.xml$/.test(n))) {
    const doc = parse((await tekst(zip, part))!);
    const tegninger = [...els(doc, WP, 'inline'), ...els(doc, WP, 'anchor')]
      .filter((t) => els(t, WP, 'docPr')[0]?.getAttribute('name') === 'Firmalogo');
    if (!tegninger.length) continue;
    const rp = relsSti(part);
    const rels = parse((await tekst(zip, rp)) ?? `<Relationships xmlns="${PR}"/>`);
    for (const t of tegninger) {
      const docPr = els(t, WP, 'docPr')[0];
      const ext0 = els(t, WP, 'extent')[0];
      // Pladsholderens oprindelige ramme gemmes i descr, så logoet altid tilpasses samme ramme.
      const gemt = docPr.getAttribute('descr')?.match(/^Firmalogo (\d+)x(\d+)$/);
      const bx = gemt ? +gemt[1] : +(ext0.getAttribute('cx') ?? 0);
      const by = gemt ? +gemt[2] : +(ext0.getAttribute('cy') ?? 0);
      if (!bx || !by) continue;
      docPr.setAttribute('descr', `Firmalogo ${bx}x${by}`);
      const { cx, cy } = passer(maal.w, maal.h, bx, by);
      for (const e of [ext0, ...els(t, A, 'ext').filter((x) => x.parentNode && (x.parentNode as XEl).localName === 'xfrm')]) {
        e.setAttribute('cx', String(cx)); e.setAttribute('cy', String(cy));
      }
      for (const blip of els(t, A, 'blip')) {
        const rid = blip.getAttributeNS(R, 'embed');
        const rel = els(rels, PR, 'Relationship').find((x) => x.getAttribute('Id') === rid);
        if (rel) rel.setAttribute('Target', relativ(part, sti));
        for (const x of els(blip, A, 'extLst')) blip.removeChild(x); // evt. SVG-udgave
      }
    }
    zip.file(part, ser(doc));
    zip.file(rp, ser(rels));
    brugt = true;
  }
  if (brugt) {
    zip.file(sti, logo);
    await sikrDefault(zip, ext, `image/${ext}`);
  }
}

// ---------- farve ----------

async function brugFarve(zip: JSZip, farve: string) {
  const re = new RegExp(`"${STANDARD_FARVE}"`, 'gi');
  for (const n of Object.keys(zip.files)) {
    if (!/^word\/(document|styles|numbering|header\d*|footer\d*|header_firma\d*|footer_firma\d*)\.xml$|^word\/theme\/theme\d*\.xml$/.test(n)) continue;
    const xml = (await tekst(zip, n))!;
    const ny = xml.replace(re, `"${farve}"`);
    if (ny !== xml) zip.file(n, ny);
  }
}

// ---------- brevpapir ----------

type Kilde = { part: string; xml: string };

/** Sidehoved og sidefødder fra brevpapiret: forsiden bruger "første side", ellers standard. */
async function brevdele(brev: JSZip) {
  const doc = parse((await tekst(brev, 'word/document.xml'))!);
  const rels = parse((await tekst(brev, 'word/_rels/document.xml.rels'))!);
  const body = els(doc, W, 'body')[0];
  const sect = body ? Array.from(body.childNodes).filter((n): n is XEl => (n as XEl).localName === 'sectPr').pop() ?? els(doc, W, 'sectPr').pop() : undefined;
  if (!sect) return null;
  const forside = els(sect, W, 'titlePg').length > 0 && els(sect, W, 'titlePg')[0].getAttributeNS(W, 'val') !== '0';
  const ref = (tag: string, type: string) => {
    const r = els(sect, W, tag).find((x) => x.getAttributeNS(W, 'type') === type);
    const t = r && els(rels, PR, 'Relationship').find((x) => x.getAttribute('Id') === r.getAttributeNS(R, 'id'))?.getAttribute('Target');
    return t ? fuldSti('word/document.xml', t) : null;
  };
  const del = async (p: string | null): Promise<Kilde | null> => (p && brev.file(p) ? { part: p, xml: (await tekst(brev, p))! } : null);
  return {
    hoved: await del((forside && ref('headerReference', 'first')) || ref('headerReference', 'default')),
    fod: await del(ref('footerReference', 'default')),
    forsidefod: await del((forside && ref('footerReference', 'first')) || ref('footerReference', 'default')),
  };
}

/** Kopierer en del (sidehoved/-fod) fra brevpapiret med billeder og links under et fast navn. */
async function kopierDel(brev: JSZip, zip: JSZip, k: Kilde, navn: string, ct: XDoc, typer: Map<string, string>) {
  zip.file(navn, k.xml);
  const kildeRels = await tekst(brev, relsSti(k.part));
  if (!kildeRels) { zip.remove(relsSti(navn)); return; }
  const rels = parse(kildeRels);
  let i = 0;
  for (const rel of els(rels, PR, 'Relationship')) {
    if (rel.getAttribute('TargetMode') === 'External') continue;
    const fra = fuldSti(k.part, rel.getAttribute('Target')!);
    const fil = brev.file(fra);
    if (!fil) continue;
    const base = fra.slice(fra.lastIndexOf('/') + 1);
    const til = `word/media/${navn.slice(5, -4)}_${++i}_${base}`;
    zip.file(til, await fil.async('uint8array'));
    rel.setAttribute('Target', relativ(navn, til));
    const ov = typer.get(fra);
    if (ov) leggOverride(ct, `/${til}`, ov);
  }
  zip.file(relsSti(navn), ser(rels));
}

function leggOverride(ct: XDoc, sti: string, type: string) {
  const o = els(ct, CT, 'Override').find((x) => x.getAttribute('PartName') === sti) ?? ct.createElementNS(CT, 'Override');
  o.setAttribute('PartName', sti); o.setAttribute('ContentType', type);
  if (!o.parentNode) ct.documentElement!.appendChild(o);
}

/** Tilføjer "Side X af Y" i sidefoden, hvis brevpapirets sidefod ikke selv har sidetal. */
function medSidetal(xml: string): string {
  if (/\bPAGE\b/.test(xml)) return xml;
  const fld = (i: string) => `<w:fldSimple w:instr=" ${i} "><w:r><w:rPr><w:sz w:val="16"/></w:rPr><w:t>1</w:t></w:r></w:fldSimple>`;
  const run = (t: string) => `<w:r><w:rPr><w:sz w:val="16"/></w:rPr><w:t xml:space="preserve">${t}</w:t></w:r>`;
  const p = `<w:p><w:pPr><w:jc w:val="right"/></w:pPr>${run('Side ')}${fld('PAGE')}${run(' af ')}${fld('NUMPAGES')}</w:p>`;
  return xml.replace(/<\/w:ftr>\s*$/, `${p}</w:ftr>`);
}

/** Typografier, som brevpapirets dele bruger, men som dokumentet ikke har, kopieres med. */
async function kopierTypografier(brev: JSZip, zip: JSZip, xmls: string[]) {
  const brugte = new Set<string>();
  for (const x of xmls) for (const m of x.matchAll(/<w:(?:pStyle|rStyle|tblStyle) w:val="([^"]+)"/g)) brugte.add(m[1]);
  if (!brugte.size) return;
  const kilde = await tekst(brev, 'word/styles.xml');
  const maal = await tekst(zip, 'word/styles.xml');
  if (!kilde || !maal) return;
  const ks = parse(kilde); const ms = parse(maal);
  const har = new Set(els(ms, W, 'style').map((s) => s.getAttributeNS(W, 'styleId')));
  let aendret = false;
  for (const s of els(ks, W, 'style')) {
    const id = s.getAttributeNS(W, 'styleId');
    if (!id || har.has(id) || !brugte.has(id)) continue;
    ms.documentElement!.appendChild(ms.importNode(s, true));
    har.add(id); aendret = true;
  }
  if (aendret) zip.file('word/styles.xml', ser(ms));
}

async function brugBrevpapir(zip: JSZip, brevpapir: Uint8Array) {
  let brev: JSZip;
  try { brev = await JSZip.loadAsync(brevpapir); } catch { return; }
  if (!brev.file('word/document.xml')) return;
  const dele = await brevdele(brev);
  if (!dele || (!dele.hoved && !dele.fod && !dele.forsidefod)) return;

  const ct = parse((await tekst(zip, '[Content_Types].xml'))!);
  const bct = parse((await tekst(brev, '[Content_Types].xml'))!);
  const typer = new Map(els(bct, CT, 'Override').map((o) => [o.getAttribute('PartName')!.slice(1), o.getAttribute('ContentType')!]));
  for (const d of els(bct, CT, 'Default')) {
    const ext = d.getAttribute('Extension')!.toLowerCase();
    if (!els(ct, CT, 'Default').some((x) => x.getAttribute('Extension')?.toLowerCase() === ext)) {
      ct.documentElement!.insertBefore(ct.importNode(d, true), ct.documentElement!.firstChild);
    }
  }

  const docRels = parse((await tekst(zip, 'word/_rels/document.xml.rels'))!);
  const nyRel = (id: string, type: 'header' | 'footer', target: string) => {
    const r = els(docRels, PR, 'Relationship').find((x) => x.getAttribute('Id') === id) ?? docRels.createElementNS(PR, 'Relationship');
    r.setAttribute('Id', id); r.setAttribute('Type', `${REL}/${type}`); r.setAttribute('Target', target);
    if (!r.parentNode) docRels.documentElement!.appendChild(r);
  };
  const skrevne: string[] = [];
  const ids: { hoved?: string; fod?: string; forsidefod?: string } = {};
  if (dele.hoved) {
    await kopierDel(brev, zip, dele.hoved, 'word/header_firma1.xml', ct, typer);
    leggOverride(ct, '/word/header_firma1.xml', HEADER_CT); nyRel('rIdFirmaH1', 'header', 'header_firma1.xml'); ids.hoved = 'rIdFirmaH1';
    skrevne.push(dele.hoved.xml);
  }
  if (dele.fod) {
    await kopierDel(brev, zip, { ...dele.fod, xml: medSidetal(dele.fod.xml) }, 'word/footer_firma1.xml', ct, typer);
    leggOverride(ct, '/word/footer_firma1.xml', FOOTER_CT); nyRel('rIdFirmaF1', 'footer', 'footer_firma1.xml'); ids.fod = 'rIdFirmaF1';
    skrevne.push(dele.fod.xml);
  }
  if (dele.forsidefod) {
    await kopierDel(brev, zip, dele.forsidefod, 'word/footer_firma2.xml', ct, typer);
    leggOverride(ct, '/word/footer_firma2.xml', FOOTER_CT); nyRel('rIdFirmaF2', 'footer', 'footer_firma2.xml'); ids.forsidefod = 'rIdFirmaF2';
    skrevne.push(dele.forsidefod.xml);
  }

  // Sektionerne peger på firmaets dele: forsidens sidehoved, sidefoden på alle sider.
  const doc = parse((await tekst(zip, 'word/document.xml'))!);
  for (const sect of els(doc, W, 'sectPr')) {
    for (const ref of els(sect, W, 'headerReference')) {
      if (ids.hoved && ref.getAttributeNS(W, 'type') === 'first') ref.setAttributeNS(R, 'r:id', ids.hoved);
    }
    for (const ref of els(sect, W, 'footerReference')) {
      const type = ref.getAttributeNS(W, 'type');
      const id = type === 'first' ? ids.forsidefod : ids.fod;
      if (id) ref.setAttributeNS(R, 'r:id', id);
    }
  }
  zip.file('word/document.xml', ser(doc));
  zip.file('word/_rels/document.xml.rels', ser(docRels));
  zip.file('[Content_Types].xml', ser(ct));
  await kopierTypografier(brev, zip, skrevne);
}

/** Første billede i brevpapirets forsidehoved, til brug som logo, når firmaet ikke har uploadet et logo. */
export async function logoFraBrevpapir(brevpapir: Uint8Array): Promise<Uint8Array | null> {
  try {
    const brev = await JSZip.loadAsync(brevpapir);
    const dele = await brevdele(brev);
    if (!dele?.hoved) return null;
    const rels = await tekst(brev, relsSti(dele.hoved.part));
    if (!rels) return null;
    const doc = parse(dele.hoved.xml);
    const relDoc = parse(rels);
    for (const blip of els(doc, A, 'blip')) {
      const t = els(relDoc, PR, 'Relationship').find((x) => x.getAttribute('Id') === blip.getAttributeNS(R, 'embed'))?.getAttribute('Target');
      const f = t && brev.file(fuldSti(dele.hoved.part, t));
      if (!f) continue;
      const b = await f.async('uint8array');
      if (billedMaal(b)) return b;
    }
  } catch { /* ugyldigt brevpapir */ }
  return null;
}

/** Firmaets udseende på et Word-dokument (zip). Kaldes ved fletning, før skrifttypen sættes. */
export async function brugFirma(zip: JSZip, layout: FirmaLayout) {
  if (layout.brevpapir) await brugBrevpapir(zip, layout.brevpapir);
  const logo = layout.logo ?? (layout.brevpapir ? await logoFraBrevpapir(layout.brevpapir) : null);
  if (logo) await brugLogo(zip, logo);
  const farve = gyldigFarve(layout.profil.farve);
  if (farve && farve !== STANDARD_FARVE) await brugFarve(zip, farve);
}

/** Firmaets farve og logo i A0 i Excel (logoet er VML-billederne til venstre/højre i sidehovedet). */
export async function brugFirmaExcel(zip: JSZip, layout: FirmaLayout) {
  const farve = gyldigFarve(layout.profil.farve);
  const stil = await tekst(zip, 'xl/styles.xml');
  if (farve && stil) zip.file('xl/styles.xml', stil.replace(new RegExp(`"FF${STANDARD_FARVE}"`, 'gi'), `"FF${farve}"`));
  const logo = layout.logo ?? (layout.brevpapir ? await logoFraBrevpapir(layout.brevpapir) : null);
  const maal = logo && billedMaal(logo);
  if (!logo || !maal) return;
  const ext = maal.ext === 'png' ? 'png' : 'jpeg';
  for (const n of Object.keys(zip.files).filter((x) => /^xl\/drawings\/vmlDrawing\d+\.vml$/.test(x))) {
    let vml = (await tekst(zip, n))!;
    const rp = relsSti(n);
    const rels = await tekst(zip, rp);
    if (!rels) continue;
    const relDoc = parse(rels);
    let aendret = false;
    vml = vml.replace(/<v:shape id="([LR]\w*)"([^>]*?)style='([^']*)'([^>]*)>([\s\S]*?)<\/v:shape>/g, (hel, id, a, style, b, indre) => {
      const rid = indre.match(/o:relid="([^"]+)"/)?.[1];
      const rel = els(relDoc, PR, 'Relationship').find((x) => x.getAttribute('Id') === rid);
      if (!rel) return hel;
      rel.setAttribute('Target', `../media/firmalogo.${ext}`);
      const { cx, cy } = passer(maal.w, maal.h, 70.5, 75);
      aendret = true;
      return `<v:shape id="${id}"${a}style='${style.replace(/width:[\d.]+pt;\s*height:[\d.]+pt/, `width:${cx.toFixed(1)}pt;height:${cy.toFixed(1)}pt`)}'${b}>${indre}</v:shape>`;
    });
    if (aendret) { zip.file(n, vml); zip.file(rp, ser(relDoc)); }
  }
  zip.file(`xl/media/firmalogo.${ext}`, logo);
  await sikrDefault(zip, ext, `image/${ext}`);
}
