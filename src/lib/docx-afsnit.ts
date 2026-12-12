// Læs og skriv afsnitsfelter (w:sdt med tag "afsnit:<nr>") direkte i en DOCX på serveren.
import JSZip from 'jszip';
import { DOMParser, XMLSerializer, type Element as XElement } from '@xmldom/xmldom';
import { fraOmml, M, tilOmml } from '@/lib/formel';
import { brugSkrifttype } from '@/lib/skrifttype';
import { opdaterNumre, REF_PREFIX, refId } from '@/lib/docx-numre';

const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';

type Felt = { tag: string; el: XElement };

/** Fodnotetekster pr. dokument (id -> tekst), så fodnoter kan læses tilbage som [^tekst]. */
const fodnoteTekster = new WeakMap<object, Map<string, string>>();

async function dokument(buf: ArrayBuffer | Uint8Array) {
  const zip = await JSZip.loadAsync(buf);
  const xml = await zip.file('word/document.xml')!.async('string');
  const doc = new DOMParser().parseFromString(xml, 'text/xml');
  const fx = await zip.file('word/footnotes.xml')?.async('string');
  const fod = fx ? new DOMParser().parseFromString(fx, 'text/xml') : null;
  if (fod) {
    const noter = new Map<string, string>();
    const fs = fod.getElementsByTagNameNS(W, 'footnote');
    for (let i = 0; i < fs.length; i++) {
      const ts = fs[i].getElementsByTagNameNS(W, 't');
      let t = ''; for (let k = 0; k < ts.length; k++) t += ts[k].textContent ?? '';
      noter.set(fs[i].getAttributeNS(W, 'id') ?? '', t.trim());
    }
    fodnoteTekster.set(doc, noter);
  }
  return { zip, doc, fod };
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

const OVERSKRIFT = /^Overskrift(\d)$/;
/** Overskriftsniveau for afsnittet: stilen på overskriften lige før feltet (fx Overskrift3 for "2.2"). */
function afsnitNiveau(sdt: XElement): number {
  for (let n = sdt.previousSibling, i = 0; n && i < 6; n = n.previousSibling) {
    if (n.nodeType !== 1) continue; i++;
    const m = OVERSKRIFT.exec(stil(n as XElement) ?? '');
    if (m) return Number(m[1]);
  }
  return 3;
}

/** Tekst fra et afsnit med **fed**, _{sænket}, ^{hævet} og [^fodnote], så formatering overlever en ny skrivning. */
function linjeAf(p: XElement): string {
  const rs = p.getElementsByTagNameNS(W, 'r');
  const noter = p.ownerDocument ? fodnoteTekster.get(p.ownerDocument) : undefined;
  let s = '';
  for (let j = 0; j < rs.length; j++) {
    const fld = rs[j].parentNode as XElement | null;
    if (fld?.localName === 'fldSimple') {
      const rf = new RegExp(`^\\s*REF\\s+${REF_PREFIX}(\\S+)`).exec(fld.getAttributeNS(W, 'instr') ?? '');
      if (rf) { if (fld.getElementsByTagNameNS(W, 'r')[0] === rs[j]) s += `{ref:${rf[1]}}`; continue; }
    }
    const ref = rs[j].getElementsByTagNameNS(W, 'footnoteReference')[0];
    if (ref) { s += `[^${noter?.get(ref.getAttributeNS(W, 'id') ?? '') ?? ''}]`; continue; }
    const ts = rs[j].getElementsByTagNameNS(W, 't');
    let t = '';
    for (let k = 0; k < ts.length; k++) t += ts[k].textContent ?? '';
    if (!t) continue;
    const va = rs[j].getElementsByTagNameNS(W, 'vertAlign')[0]?.getAttributeNS(W, 'val');
    if (va === 'subscript') t = `_{${t}}`; else if (va === 'superscript') t = `^{${t}}`;
    const fed = rs[j].getElementsByTagNameNS(W, 'b')[0] && stil(p) !== 'Tabeloverskrift';
    s += fed && !OVERSKRIFT.test(stil(p) ?? '') ? `**${t}**` : t;
  }
  return s.replace(/\*\*\*\*/g, '');
}

function tekstAf(sdt: XElement): string {
  const indhold = sdt.getElementsByTagNameNS(W, 'sdtContent')[0];
  const linjer: string[] = [];
  let forrige: XElement | null = null;
  for (let n = indhold.firstChild; n; n = n.nextSibling) {
    if (n.nodeType !== 1) continue;
    const el = n as XElement;
    if (el.localName === 'tbl') {
      const rows = el.getElementsByTagNameNS(W, 'tr');
      for (let r = 0; r < rows.length; r++) {
        const tcs = rows[r].getElementsByTagNameNS(W, 'tc');
        const celler: string[] = [];
        for (let c = 0; c < tcs.length; c++) {
          const ps = tcs[c].getElementsByTagNameNS(W, 'p');
          celler.push(Array.from({ length: ps.length }, (_, i) => linjeAf(ps[i]).replace(/^\*\*(.*)\*\*$/, '$1')).join(' ').trim());
        }
        linjer.push(`| ${celler.join(' | ')} |`);
      }
      forrige = el; continue;
    }
    if (el.localName !== 'p') continue;
    // Figurer skrives tilbage som [figur: fil | tekst], så de overlever næste skriv_afsnit.
    const descr = el.getElementsByTagNameNS(WP, 'docPr')[0]?.getAttribute('descr');
    if (descr?.startsWith('figur:')) { linjer.push(`[${descr}]`); forrige = el; continue; }
    if (stil(el) === 'Billedtekst' && forrige?.getElementsByTagNameNS(WP, 'docPr')[0]?.getAttribute('descr')?.startsWith('figur:')) { forrige = el; continue; }
    // Tabeltekst med automatisk nummer læses tilbage som "Tabel: tekst #id".
    const seqTabel = Array.from({ length: el.getElementsByTagNameNS(W, 'fldSimple').length }, (_, i) => el.getElementsByTagNameNS(W, 'fldSimple')[i])
      .some((f) => /^\s*SEQ\s+Tabel/i.test(f.getAttributeNS(W, 'instr') ?? ''));
    if (seqTabel) {
      const bm = el.getElementsByTagNameNS(W, 'bookmarkStart')[0]?.getAttributeNS(W, 'name') ?? '';
      const tekst = linjeAf(el).replace(/^Tabel\s*[\d.]*\s*[:.]?\s*/, '');
      linjer.push(`Tabel: ${tekst}${bm.startsWith(REF_PREFIX) ? ` #${bm.slice(REF_PREFIX.length)}` : ''}`);
      forrige = el; continue;
    }
    // Formler og symbolforklaringer læses tilbage som $$ … $$ (nr) og :: symbol | forklaring.
    const oMath = el.getElementsByTagNameNS(M, 'oMath')[0];
    const tabs = el.getElementsByTagNameNS(W, 'tab');
    const symboltab = Array.from({ length: tabs.length }, (_, i) => tabs[i]).some((t) => t.getAttributeNS(W, 'pos') === String(SYMBOLTAB));
    if (symboltab) {
      if (oMath) linjer.push(`:: ${fraOmml(oMath)} | ${linjeAf(el).trim()}`);
      forrige = el; continue; // "hvor" skrives automatisk
    }
    if (oMath) {
      const nr = /\(([^)]+)\)\s*$/.exec(linjeAf(el))?.[1];
      linjer.push(`$$ ${fraOmml(oMath)} $$${nr ? ` (${nr})` : ''}`);
      forrige = el; continue;
    }
    const niveau = OVERSKRIFT.exec(stil(el) ?? '')?.[1];
    const t = linjeAf(el);
    const keep = el.getElementsByTagNameNS(W, 'keepNext').length > 0;
    const ufed = keep && /^\*\*[^*]+\*\*$/.test(t);
    const uunder = keep && el.getElementsByTagNameNS(W, 'u').length > 0;
    if (niveau) linjer.push(`${'#'.repeat(Math.max(1, Number(niveau) - afsnitNiveau(sdt)) + 1)} ${t}`);
    else if (ufed) linjer.push(`#### ${t.slice(2, -2)}`);
    else if (uunder) linjer.push(`#### ${t}`);
    else if (stil(el) === 'Listeafsnit' && /^\d{1,2}\./.test(t)) linjer.push(t.replace(/^(\d{1,2})\.\s*/, '$1. '));
    else if (stil(el) === 'Listeafsnit') linjer.push(`- ${t.replace(/^[-•–]\s*/, '')}`);
    else linjer.push(t);
    forrige = el;
  }
  return linjer.join('\n').trim();
}

/** Skabelonindhold (tabeller, eksempeltekst) mellem feltet og næste overskrift eller felt. */
function efterfoelgende(sdt: XElement): XElement[] {
  const ud: XElement[] = [];
  let naeste: XElement | null = null;
  for (let n = sdt.nextSibling; n; n = n.nextSibling) {
    if (n.nodeType !== 1) continue;
    const el = n as XElement;
    if (el.localName === 'sdt' || el.localName === 'sectPr') { naeste = el; break; }
    if (el.localName === 'p' && OVERSKRIFT.test(stil(el) ?? '')) { naeste = el; break; }
    if (el.getElementsByTagNameNS(W, 'sectPr').length) continue; // sektionsskift bevares altid
    if (el.localName === 'p' || el.localName === 'tbl') ud.push(el);
  }
  // Sideskift bevares kun foran et nyt kapitel (Overskrift1/2).
  const kapitel = !!naeste && /^Overskrift[12]$/.test(stil(naeste) ?? '');
  const sideskift = (el: XElement) => Array.from({ length: el.getElementsByTagNameNS(W, 'br').length },
    (_, i) => el.getElementsByTagNameNS(W, 'br')[i]).some((b) => b.getAttributeNS(W, 'type') === 'page');
  return ud.filter((el) => !(kapitel && el.localName === 'p' && sideskift(el)));
}

/** Kort beskrivelse af skabelonindhold efter hvert felt, så agenten ved, hvad der står under teksten. */
export async function skabelonEfter(buf: ArrayBuffer | Uint8Array): Promise<Record<string, string[]>> {
  const { doc } = await dokument(buf);
  return Object.fromEntries(afsnitsfelter(doc).map((f) => [f.tag, efterfoelgende(f.el).map((e) => {
    const ts = e.getElementsByTagNameNS(W, 't'); let t = '';
    for (let i = 0; i < ts.length && t.length < 80; i++) t += (e.localName === 'tbl' ? ' ' : '') + (ts[i].textContent ?? '');
    return `${e.localName === 'tbl' ? 'Tabel' : 'Tekst'}: ${t.trim().slice(0, 80)}`;
  }).filter((x) => x.length > 7)]));
}

export async function laesAfsnit(buf: ArrayBuffer | Uint8Array): Promise<Record<string, string>> {
  const { doc } = await dokument(buf);
  return Object.fromEntries(afsnitsfelter(doc).map((f) => [f.tag, tekstAf(f.el)]));
}

type Doc = ReturnType<DOMParser['parseFromString']>;

// Skabelonernes brødtekst er indrykket 2 cm (Normal: w:ind left=1134). Alt, vi skriver, flugter med den.
const BRØD = 1134;
const TABELBREDDE = 11906 - 1418 - 1134 - BRØD; // A4 minus margener minus indrykning = 8220 twips

function ind(doc: Doc, ppr: XElement, left: number, hanging = 0) {
  const e = doc.createElementNS(W, 'w:ind');
  e.setAttributeNS(W, 'w:left', String(left));
  if (hanging) e.setAttributeNS(W, 'w:hanging', String(hanging)); else e.setAttributeNS(W, 'w:firstLine', '0');
  ppr.appendChild(e);
}

/** Fodnote-del for et dokument under skrivning (sættes af skrivAfsnit). */
const fodnoteDel = new WeakMap<object, { fod: Doc; naeste: number }>();
const FODNOTE_RPR = '<w:rPr><w:b w:val="0"/><w:i/><w:iCs/><w:sz w:val="16"/><w:szCs w:val="16"/></w:rPr>';

/** Opretter en fodnote (lille, kursiv, ikke fed) og returnerer henvisnings-runnet. */
function fodnote(doc: Doc, tekst: string): XElement | null {
  const del = fodnoteDel.get(doc);
  if (!del) return null;
  const id = String(del.naeste++);
  const esc = tekst.replace(/&/g, '&amp;').replace(/</g, '&lt;');
  const xml = `<w:footnote xmlns:w="${W}" w:id="${id}"><w:p><w:pPr><w:spacing w:after="0" w:line="240" w:lineRule="auto"/><w:ind w:left="0"/></w:pPr>`
    + `<w:r><w:rPr><w:i/><w:sz w:val="16"/><w:vertAlign w:val="superscript"/></w:rPr><w:footnoteRef/></w:r>`
    + `<w:r>${FODNOTE_RPR}<w:t xml:space="preserve"> ${esc}</w:t></w:r></w:p></w:footnote>`;
  del.fod.documentElement!.appendChild(del.fod.importNode(new DOMParser().parseFromString(xml, 'text/xml').documentElement!, true));
  const r = doc.createElementNS(W, 'w:r');
  const rpr = doc.createElementNS(W, 'w:rPr');
  const va = doc.createElementNS(W, 'w:vertAlign'); va.setAttributeNS(W, 'w:val', 'superscript'); rpr.appendChild(va);
  r.appendChild(rpr);
  const ref = doc.createElementNS(W, 'w:footnoteReference'); ref.setAttributeNS(W, 'w:id', id); r.appendChild(ref);
  return r;
}

/** Runs med **fed**, _{sænket}, ^{hævet} (matematisk notation) og [^fodnote]. */
const MARKUP = /(\*\*[^*]+\*\*|_\{[^}]*\}|\^\{[^}]*\}|\[\^[^\]]+\]|\{ref:[^}]+\})/;
function runs(doc: Doc, p: XElement, tekst: string, altFed = false, rprEkstra?: (rpr: XElement) => void) {
  const dele = tekst.split(MARKUP).filter(Boolean);
  for (const d0 of dele) {
    if (/^\[\^/.test(d0)) { const r = fodnote(doc, d0.slice(2, -1).trim()); if (r) p.appendChild(r); continue; }
    if (/^\{ref:/.test(d0)) { p.appendChild(felt(doc, `REF ${REF_PREFIX}${refId(d0.slice(5, -1))} \\h`, '?')); continue; }
    // **fed** kan indeholde sænket/hævet skrift: kør den indre tekst igennem igen med fed.
    if (/^\*\*.*\*\*$/.test(d0) && MARKUP.test(d0.slice(2, -2))) { runs(doc, p, d0.slice(2, -2), true, rprEkstra); continue; }
    const fed = altFed || /^\*\*.*\*\*$/.test(d0);
    const va = /^_\{/.test(d0) ? 'subscript' : /^\^\{/.test(d0) ? 'superscript' : null;
    const d = va ? d0.slice(2, -1) : d0.replace(/^\*\*(.*)\*\*$/, '$1');
    const r = doc.createElementNS(W, 'w:r');
    if (fed || va || rprEkstra) {
      const rpr = doc.createElementNS(W, 'w:rPr');
      if (fed) rpr.appendChild(doc.createElementNS(W, 'w:b'));
      rprEkstra?.(rpr);
      if (va) { const v = doc.createElementNS(W, 'w:vertAlign'); v.setAttributeNS(W, 'w:val', va); rpr.appendChild(v); }
      r.appendChild(rpr);
    }
    const t = doc.createElementNS(W, 'w:t');
    t.setAttributeNS('http://www.w3.org/XML/1998/namespace', 'xml:space', 'preserve');
    t.textContent = d;
    r.appendChild(t);
    p.appendChild(r);
  }
}

function pMedStil(doc: Doc, stilnavn: string | null, ekstra?: (ppr: XElement) => void) {
  const p = doc.createElementNS(W, 'w:p');
  if (stilnavn || ekstra) {
    const ppr = doc.createElementNS(W, 'w:pPr');
    if (stilnavn) { const st = doc.createElementNS(W, 'w:pStyle'); st.setAttributeNS(W, 'w:val', stilnavn); ppr.appendChild(st); }
    ekstra?.(ppr);
    p.appendChild(ppr);
  }
  return p;
}

const PUNKT = /^(?:[-•–]|\*(?!\*))\s+/;
const NUMMER = /^(\d{1,2})[.)]\s+(?=\S)/;

/** Brødtekst og listepunkter. Alt står på brødtekstens venstrekant (2 cm), uanset hvad skabelonen eller
 *  teksten ellers ville give: indrykning sættes eksplicit, og mellemrum/tabulatorer forrest fjernes. */
function afsnitP(doc: Doc, linje: string, opts: { naesteErListe?: boolean } = {}) {
  linje = linje.replace(/^[\s \t]+/, '');
  const punkt = PUNKT.test(linje), nummer = NUMMER.exec(linje);
  if (!punkt && !nummer) { const p = pMedStil(doc, null, (ppr) => ind(doc, ppr, BRØD)); runs(doc, p, linje); return p; }
  // Punkt: tegnet ved brødtekstens kant, teksten 0,5 cm (nummer: 0,75 cm) længere inde med hængende indrykning.
  const bredde = nummer ? 425 : 284;
  const p = pMedStil(doc, 'Listeafsnit', (ppr) => {
    if (!opts.naesteErListe) { const sp = doc.createElementNS(W, 'w:spacing'); sp.setAttributeNS(W, 'w:after', '160'); ppr.appendChild(sp); }
    ind(doc, ppr, BRØD + bredde, bredde);
  });
  const r = doc.createElementNS(W, 'w:r');
  const t = doc.createElementNS(W, 'w:t'); t.textContent = nummer ? `${nummer[1]}.` : '–'; r.appendChild(t);
  r.appendChild(doc.createElementNS(W, 'w:tab'));
  p.appendChild(r);
  runs(doc, p, nummer ? linje.slice(nummer[0].length) : linje.replace(PUNKT, ''));
  return p;
}

// Formler: tabulator i midten af tekstbredden (formlen) og ved højre margen (nummeret).
// Tabulatorpositioner regnes fra venstre margen: tekstbredde = A4 - margener = 9354 twips.
const TEKSTBREDDE = 11906 - 1418 - 1134;
const FORMEL = /^\$\$\s*(.+?)\s*\$\$\s*(?:\(([^)]+)\))?$/;
const SYMBOL = /^::\s*(.+?)\s*\|\s*(.*)$/;
const SYMBOLTAB = 2 * BRØD + 1; // 2269: kendetegner symbolforklaringen, så den kan læses tilbage
const MATH_NS = `xmlns:w="${W}" xmlns:m="${M}"`;

function formelP(doc: Doc, udtryk: string, nr?: string) {
  const xml = `<w:p ${MATH_NS}><w:pPr><w:keepNext/><w:tabs><w:tab w:val="center" w:pos="${Math.round((BRØD + TEKSTBREDDE) / 2)}"/>`
    + `<w:tab w:val="right" w:pos="${TEKSTBREDDE}"/></w:tabs><w:spacing w:before="120" w:after="120"/><w:ind w:left="${BRØD}" w:firstLine="0"/></w:pPr>`
    + `<w:r><w:tab/></w:r><m:oMath>${tilOmml(udtryk)}</m:oMath>`
    + (nr ? `<w:r><w:tab/><w:t xml:space="preserve">(${nr.replace(/&/g, '&amp;').replace(/</g, '&lt;')})</w:t></w:r>` : '') + `</w:p>`;
  return doc.importNode(new DOMParser().parseFromString(xml, 'text/xml').documentElement!, true) as unknown as XElement;
}

/** Symbolforklaring under en formel: "hvor" og derefter symbol, tabulator, forklaring (hængende indrykning). */
function symbolP(doc: Doc, symbol: string | null, forklaring: string, sidste: boolean) {
  const ppr = `<w:pPr>${symbol === null || !sidste ? '<w:keepNext/>' : ''}<w:tabs><w:tab w:val="left" w:pos="${SYMBOLTAB}"/></w:tabs>`
    + `<w:spacing w:after="${sidste ? 160 : 0}"/><w:ind w:left="${symbol === null ? BRØD : SYMBOLTAB}" w:hanging="${symbol === null ? 0 : SYMBOLTAB - BRØD}"/></w:pPr>`;
  const indhold = symbol === null ? `<w:r><w:t>hvor</w:t></w:r>` : `<m:oMath>${tilOmml(symbol)}</m:oMath><w:r><w:tab/></w:r>`;
  const p = doc.importNode(new DOMParser().parseFromString(`<w:p ${MATH_NS}>${ppr}${indhold}</w:p>`, 'text/xml').documentElement!, true) as unknown as XElement;
  if (symbol !== null) runs(doc, p, forklaring);
  return p;
}

/** Skabelonernes overskriftsfarve. Alle overskrifter, også de unummererede, bruger den. */
const OVERSKRIFTSFARVE = '7D0A29';

/** "## Titel" giver en nummereret overskrift ét niveau under afsnittet, "###" to niveauer.
 *  Niveau 5 og dybere (og "####") bliver en unummereret underoverskrift i skabelonens stil
 *  (overskriftsfarve og understreget, som fx "Kontrolklasse" i A1.1 afsnit 2.3). */
function overskriftP(doc: Doc, linje: string, base: number) {
  const m = /^(#{2,4})\s+(.*)$/.exec(linje)!;
  const niveau = m[1].length === 4 ? 99 : base + m[1].length - 1;
  if (niveau <= 4) { const p = pMedStil(doc, `Overskrift${niveau}`); runs(doc, p, m[2]); return p; }
  const p = pMedStil(doc, null, (ppr) => {
    ppr.appendChild(doc.createElementNS(W, 'w:keepNext'));
    const sp = doc.createElementNS(W, 'w:spacing'); sp.setAttributeNS(W, 'w:before', '200'); sp.setAttributeNS(W, 'w:after', '60'); ppr.appendChild(sp);
  });
  runs(doc, p, m[2].replace(/\*\*/g, ''), false, (rpr) => {
    const c = doc.createElementNS(W, 'w:color'); c.setAttributeNS(W, 'w:val', OVERSKRIFTSFARVE); rpr.appendChild(c);
    const u = doc.createElementNS(W, 'w:u'); u.setAttributeNS(W, 'w:val', 'single'); rpr.appendChild(u);
  });
  return p;
}

// Tabeller skrives med 9 pt i cellerne som skabelonernes egne tabeller.
const CELLE_PT = 9;
const CELLEMARGEN = 2 * 108; // twips, venstre + højre standardmargen i en celle
const tegnbredde = (fed: boolean) => CELLE_PT * 20 * (fed ? 0.56 : 0.52); // twips pr. tegn, Arial

/** Kolonnebredder: hver kolonne mindst så bred, at dens længste ord står på én linje
 *  (så ord ikke brydes midt i), og resten af tabelbredden fordeles efter tekstmængde. */
function kolonnebredder(rækker: string[][], n: number): number[] {
  const ren = (t: string) => t.replace(/\*\*|_\{|\^\{|\}|\[\^[^\]]*\]/g, '');
  const min = Array.from({ length: n }, (_, c) => Math.max(600, ...rækker.map((r, ri) =>
    Math.max(0, ...ren(r[c] ?? '').split(/\s+/).map((o) => o.length)) * tegnbredde(ri === 0) + CELLEMARGEN)));
  const mængde = Array.from({ length: n }, (_, c) => Math.max(1, ...rækker.map((r) => Math.min(60, ren(r[c] ?? '').length))));
  const rest = TABELBREDDE - min.reduce((a, b) => a + b, 0);
  if (rest <= 0) return min.map((m) => Math.round((TABELBREDDE * m) / min.reduce((a, b) => a + b, 0)));
  const sum = mængde.reduce((a, b) => a + b, 0);
  const bredder = min.map((m, c) => Math.round(m + (rest * mængde[c]) / sum));
  bredder[n - 1] += TABELBREDDE - bredder.reduce((a, b) => a + b, 0);
  return bredder;
}

/** Tabel fra linjer "| a | b |". Første række er overskrift. */
function tabel(doc: Doc, rækker: string[][]) {
  const tbl = doc.createElementNS(W, 'w:tbl');
  const pr = doc.createElementNS(W, 'w:tblPr');
  const st = doc.createElementNS(W, 'w:tblStyle'); st.setAttributeNS(W, 'w:val', 'Tabel-Gitter'); pr.appendChild(st);
  const w = doc.createElementNS(W, 'w:tblW'); w.setAttributeNS(W, 'w:w', '5000'); w.setAttributeNS(W, 'w:type', 'pct'); pr.appendChild(w);
  tbl.appendChild(pr);
  const n = Math.max(...rækker.map((r) => r.length));
  const bredder = kolonnebredder(rækker, n);
  w.setAttributeNS(W, 'w:w', String(TABELBREDDE)); w.setAttributeNS(W, 'w:type', 'dxa');
  const ti = doc.createElementNS(W, 'w:tblInd'); ti.setAttributeNS(W, 'w:w', String(BRØD)); ti.setAttributeNS(W, 'w:type', 'dxa'); pr.appendChild(ti);
  const layout = doc.createElementNS(W, 'w:tblLayout'); layout.setAttributeNS(W, 'w:type', 'fixed'); pr.appendChild(layout);
  const grid = doc.createElementNS(W, 'w:tblGrid');
  for (const b of bredder) { const g = doc.createElementNS(W, 'w:gridCol'); g.setAttributeNS(W, 'w:w', String(b)); grid.appendChild(g); }
  tbl.appendChild(grid);
  rækker.forEach((række, ri) => {
    const tr = doc.createElementNS(W, 'w:tr');
    if (ri === 0) { const trpr = doc.createElementNS(W, 'w:trPr'); trpr.appendChild(doc.createElementNS(W, 'w:tblHeader')); tr.appendChild(trpr); }
    for (let c = 0; c < n; c++) {
      const tc = doc.createElementNS(W, 'w:tc');
      const tcpr = doc.createElementNS(W, 'w:tcPr');
      const tcw = doc.createElementNS(W, 'w:tcW'); tcw.setAttributeNS(W, 'w:w', String(bredder[c])); tcw.setAttributeNS(W, 'w:type', 'dxa'); tcpr.appendChild(tcw);
      if (ri === 0) {
        const shd = doc.createElementNS(W, 'w:shd');
        shd.setAttributeNS(W, 'w:val', 'clear'); shd.setAttributeNS(W, 'w:color', 'auto'); shd.setAttributeNS(W, 'w:fill', 'D9D9D9');
        tcpr.appendChild(shd);
      }
      const va = doc.createElementNS(W, 'w:vAlign'); va.setAttributeNS(W, 'w:val', 'center'); tcpr.appendChild(va);
      tc.appendChild(tcpr);
      const p = pMedStil(doc, null, (ppr) => {
        const sp = doc.createElementNS(W, 'w:spacing'); sp.setAttributeNS(W, 'w:before', '40'); sp.setAttributeNS(W, 'w:after', '40'); ppr.appendChild(sp);
        const ind = doc.createElementNS(W, 'w:ind'); ind.setAttributeNS(W, 'w:left', '0'); ind.setAttributeNS(W, 'w:right', '0'); ind.setAttributeNS(W, 'w:firstLine', '0'); ppr.appendChild(ind);
        const jc = doc.createElementNS(W, 'w:jc'); jc.setAttributeNS(W, 'w:val', 'left'); ppr.appendChild(jc);
      });
      runs(doc, p, række[c] ?? '', ri === 0, (rpr) => {
        const sz = doc.createElementNS(W, 'w:sz'); sz.setAttributeNS(W, 'w:val', String(CELLE_PT * 2)); rpr.appendChild(sz);
        const szc = doc.createElementNS(W, 'w:szCs'); szc.setAttributeNS(W, 'w:val', String(CELLE_PT * 2)); rpr.appendChild(szc);
      });
      tc.appendChild(p); tr.appendChild(tc);
    }
    tbl.appendChild(tr);
  });
  return tbl;
}

/** Figurspecifikationer i linjer af formen [figur: fil | figurtekst] (fil kan være "tegning.pdf#side=2&udsnit=…"). */
export function figurFiler(tekst: string): string[] {
  return tekst.split(/\n/).map((l) => FIGUR.exec(l.trim())?.[1]).filter((f): f is string => !!f);
}

/** Simpelt felt (fldSimple) med et midlertidigt resultat; opdaterNumre regner det rigtige ud. */
function felt(doc: Doc, instr: string, resultat: string) {
  const f = doc.createElementNS(W, 'w:fldSimple'); f.setAttributeNS(W, 'w:instr', ` ${instr} `);
  const r = doc.createElementNS(W, 'w:r'); const rpr = doc.createElementNS(W, 'w:rPr'); rpr.appendChild(doc.createElementNS(W, 'w:noProof')); r.appendChild(rpr);
  const t = doc.createElementNS(W, 'w:t'); t.textContent = resultat; r.appendChild(t); f.appendChild(r);
  return f;
}

/** Bogmærke-id'er, der er ledige i dokumentet under skrivning. */
const bogmaerkeId = new WeakMap<object, { n: number }>();
function bogmaerke(doc: Doc, navn: string, indhold: XElement[]) {
  const t = bogmaerkeId.get(doc) ?? { n: 0 };
  if (!t.n) { const bs = doc.getElementsByTagNameNS(W, 'bookmarkStart'); for (let i = 0; i < bs.length; i++) t.n = Math.max(t.n, Number(bs[i].getAttributeNS(W, 'id')) || 0); t.n += 1000; }
  bogmaerkeId.set(doc, t);
  const id = String(++t.n);
  const s = doc.createElementNS(W, 'w:bookmarkStart'); s.setAttributeNS(W, 'w:id', id); s.setAttributeNS(W, 'w:name', navn);
  const e = doc.createElementNS(W, 'w:bookmarkEnd'); e.setAttributeNS(W, 'w:id', id);
  return [s, ...indhold, e];
}
const tekstRun = (doc: Doc, tekst: string) => { const r = doc.createElementNS(W, 'w:r'); const t = doc.createElementNS(W, 'w:t'); t.setAttributeNS('http://www.w3.org/XML/1998/namespace', 'xml:space', 'preserve'); t.textContent = tekst; r.appendChild(t); return r; };

/** "Plan af stueetage #plan" -> tekst og id. Et nummer foran ("Figur 3: …") fjernes, da nummeret sættes automatisk. */
export function tekstOgId(raa: string, type: 'Figur' | 'Tabel') {
  const m = /\s+#([A-Za-z0-9_]+)\s*$/.exec(raa);
  const tekst = (m ? raa.slice(0, m.index) : raa).replace(new RegExp(`^${type}\\s*[\\d.]*\\s*[:.]?\\s*`, 'i'), '').trim();
  return { tekst, id: m?.[1] ?? null };
}

/** Figur- eller tabeltekst i skabelonens stil: "Figur 1: …" og "Tabel 2.3.1: …" (kapitelnummer + løbenummer). */
function billedtekstP(doc: Doc, type: 'Figur' | 'Tabel', tekst: string, id: string | null) {
  const p = pMedStil(doc, 'Billedtekst', (ppr) => {
    if (type === 'Tabel') ppr.appendChild(doc.createElementNS(W, 'w:keepNext'));
    else { const jc = doc.createElementNS(W, 'w:jc'); jc.setAttributeNS(W, 'w:val', 'center'); ppr.appendChild(jc); }
  });
  p.appendChild(tekstRun(doc, `${type} `));
  const nummer = type === 'Figur' ? [felt(doc, 'SEQ Figur \\* ARABIC', '1')]
    : [felt(doc, 'STYLEREF 3 \\s', '1'), tekstRun(doc, '.'), felt(doc, 'SEQ Tabel \\* ARABIC \\s 3', '1')];
  for (const n of id ? bogmaerke(doc, `${REF_PREFIX}${id}`, nummer) : nummer) p.appendChild(n);
  if (tekst) { p.appendChild(tekstRun(doc, ': ')); runs(doc, p, tekst); }
  return p;
}

/** Bredde og højde i pixel for PNG og JPEG. */
function billedMaal(b: Uint8Array): { w: number; h: number; ext: 'png' | 'jpeg' } {
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  if (b[0] === 0x89 && b[1] === 0x50) return { w: dv.getUint32(16), h: dv.getUint32(20), ext: 'png' };
  if (b[0] === 0xff && b[1] === 0xd8) {
    for (let i = 2; i + 9 < b.length;) {
      if (b[i] !== 0xff) { i++; continue; }
      const m = b[i + 1];
      if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return { h: dv.getUint16(i + 5), w: dv.getUint16(i + 7), ext: 'jpeg' };
      i += 2 + dv.getUint16(i + 2);
    }
  }
  throw new Error('Billedet skal være PNG eller JPG.');
}

/** Indsætter et billede (PNG/JPG, højst 15 cm bredt og 18 cm højt) med automatisk nummereret figurtekst. */
async function figurP(zip: JSZip, doc: Doc, spec: string, raaTekst: string, billede: Uint8Array) {
  const { w, h, ext } = billedMaal(billede);
  const relsSti = 'word/_rels/document.xml.rels';
  const rels = new DOMParser().parseFromString(await zip.file(relsSti)!.async('string'), 'text/xml');
  const R = 'http://schemas.openxmlformats.org/package/2006/relationships';
  const ider = new Set(Array.from({ length: rels.getElementsByTagNameNS(R, 'Relationship').length }, (_, i) => rels.getElementsByTagNameNS(R, 'Relationship')[i].getAttribute('Id')));
  let n = 1; while (ider.has(`rIdFig${n}`)) n++;
  const rid = `rIdFig${n}`, media = `media/figur_${Date.now()}_${n}.${ext === 'png' ? 'png' : 'jpeg'}`;
  zip.file(`word/${media}`, billede);
  const rel = rels.createElementNS(R, 'Relationship');
  rel.setAttribute('Id', rid); rel.setAttribute('Type', 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/image'); rel.setAttribute('Target', media);
  rels.documentElement!.appendChild(rel);
  zip.file(relsSti, new XMLSerializer().serializeToString(rels));
  const ct = await zip.file('[Content_Types].xml')!.async('string');
  const e = ext === 'png' ? 'png' : 'jpeg';
  if (!new RegExp(`Extension="${e}"`, 'i').test(ct)) zip.file('[Content_Types].xml', ct.replace(/(<Types[^>]*>)/, `$1<Default Extension="${e}" ContentType="image/${e}"/>`));

  let cx = 15 * 360000, cy = Math.round((cx * h) / w);
  if (cy > 18 * 360000) { cy = 18 * 360000; cx = Math.round((cy * w) / h); }
  const { tekst, id } = tekstOgId(raaTekst, 'Figur');
  const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
  const descr = esc(`figur: ${spec}${tekst || id ? ` | ${tekst}${id ? ` #${id}` : ''}` : ''}`);
  const docPrIder = doc.getElementsByTagNameNS(WP, 'docPr');
  let did = 90000; for (let i = 0; i < docPrIder.length; i++) did = Math.max(did, Number(docPrIder[i].getAttribute('id')) || 0);
  did++;
  const xml = `<w:p xmlns:w="${W}" xmlns:wp="${WP}" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><w:pPr><w:keepNext/><w:spacing w:after="60"/><w:jc w:val="center"/></w:pPr><w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${cy}"/><wp:docPr id="${did}" name="Figur ${did}" descr="${descr}"/><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:nvPicPr><pic:cNvPr id="${did}" name="${esc(spec.split('#')[0])}"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="${rid}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>`;
  const p = doc.importNode(new DOMParser().parseFromString(xml, 'text/xml').documentElement!, true) as unknown as XElement;
  return [p, billedtekstP(doc, 'Figur', tekst, id ?? refId(spec))];
}

/** Erstatter indholdet af de angivne afsnit. Afsnit, der ikke findes, returneres i `ukendte`.
 *  Linjer af formen [figur: fil | tekst] bliver til billeder; PNG-data gives i `billeder` (nøgle = filnavn). */
export async function skrivAfsnit(buf: ArrayBuffer | Uint8Array, tekster: Record<string, string>, billeder: Record<string, Uint8Array> = {}, hele: string[] = []) {
  const { zip, doc, fod } = await dokument(buf);
  if (fod) {
    const ids = Array.from({ length: fod.getElementsByTagNameNS(W, 'footnote').length },
      (_, i) => Number(fod.getElementsByTagNameNS(W, 'footnote')[i].getAttributeNS(W, 'id')) || 0);
    fodnoteDel.set(doc, { fod, naeste: Math.max(1, ...ids) + 1 });
  }
  const felter = new Map(afsnitsfelter(doc).map((f) => [f.tag, f.el]));
  const ukendte = Object.keys(tekster).filter((t) => !felter.has(t));
  for (const [tag, tekst] of Object.entries(tekster)) {
    const sdt = felter.get(tag);
    if (!sdt) continue;
    const indhold = sdt.getElementsByTagNameNS(W, 'sdtContent')[0];
    while (indhold.firstChild) indhold.removeChild(indhold.firstChild);
    if (hele.includes(tag)) for (const el of efterfoelgende(sdt)) el.parentNode?.removeChild(el);
    const linjer = tekst.replace(/\r/g, '').split(/\n+/).map((l) => l.trim()).filter(Boolean);
    if (!linjer.length) linjer.push('');
    for (let i = 0; i < linjer.length; i++) {
      const l = linjer[i];
      const f = FIGUR.exec(l);
      if (f && billeder[f[1]]) { for (const p of await figurP(zip, doc, f[1], f[2] ?? '', billeder[f[1]])) indhold.appendChild(p); continue; }
      if (/^\|.*\|$/.test(l)) {
        const rækker: string[][] = [];
        while (i < linjer.length && /^\|.*\|$/.test(linjer[i])) {
          const celler = linjer[i].slice(1, -1).split('|').map((c) => c.trim());
          if (!celler.every((c) => /^:?-{3,}:?$/.test(c))) rækker.push(celler);
          i++;
        }
        i--;
        indhold.appendChild(tabel(doc, rækker));
        indhold.appendChild(pMedStil(doc, null)); // luft efter tabellen
        continue;
      }
      if (/^#{2,4}\s+/.test(l)) { indhold.appendChild(overskriftP(doc, l, afsnitNiveau(sdt))); continue; }
      const fm = FORMEL.exec(l);
      if (fm) { indhold.appendChild(formelP(doc, fm[1], fm[2])); continue; }
      if (SYMBOL.test(l)) {
        indhold.appendChild(symbolP(doc, null, '', false));
        while (i < linjer.length && SYMBOL.test(linjer[i])) {
          const sm = SYMBOL.exec(linjer[i])!;
          indhold.appendChild(symbolP(doc, sm[1], sm[2], !SYMBOL.test(linjer[i + 1] ?? '')));
          i++;
        }
        i--; continue;
      }
      // "Tabel x: …" lige før en tabel bliver tabeloverskrift
      if (/^Tabel\s*[\d.]*\s*:/.test(l) && /^\|/.test(linjer[i + 1] ?? '')) { const t = tekstOgId(l, 'Tabel'); indhold.appendChild(billedtekstP(doc, 'Tabel', t.tekst, t.id)); continue; }
      const liste = (x?: string) => !!x && (PUNKT.test(x) || NUMMER.test(x));
      indhold.appendChild(afsnitP(doc, l, { naesteErListe: liste(l) && liste(linjer[i + 1]) }));
    }
  }
  // Figur- og tabelnumre samt krydshenvisninger i hele dokumentet.
  const { ukendteHenvisninger } = opdaterNumre(doc, await zip.file('word/styles.xml')?.async('string'), await zip.file('word/numbering.xml')?.async('string'));
  zip.file('word/document.xml', new XMLSerializer().serializeToString(doc));
  if (fod) {
    // Fodnoter fra omskrevne afsnit, som ikke længere henvises til, fjernes.
    const brugte = new Set(Array.from({ length: doc.getElementsByTagNameNS(W, 'footnoteReference').length },
      (_, i) => doc.getElementsByTagNameNS(W, 'footnoteReference')[i].getAttributeNS(W, 'id')));
    const alle = fod.getElementsByTagNameNS(W, 'footnote');
    for (let i = alle.length - 1; i >= 0; i--) {
      const f = alle[i];
      if (!f.getAttributeNS(W, 'type') && !brugte.has(f.getAttributeNS(W, 'id'))) f.parentNode?.removeChild(f);
    }
    zip.file('word/footnotes.xml', new XMLSerializer().serializeToString(fod));
  }
  await brugSkrifttype(zip);
  const ud = await zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
  return { docx: ud, ukendte, ukendteHenvisninger };
}
