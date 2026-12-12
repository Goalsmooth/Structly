// Kontrolskemaet (B3.1.1.1 Bilag – Kontrolskema) udfyldes automatisk ud fra kontrollens kommentarer og svar.
// Skabelonen er public/templates/B3.1.1.1.docx. Tabellerne findes ud fra overskrifterne ("Kontrollerede dokumenter"
// og "Kontrollantens kommentar"), så en ny skabelon kan lægges ind uden kodeændringer, så længe de overskrifter står der.
import JSZip from 'jszip';
import { DOMParser, XMLSerializer, type Document as XDoc, type Element as XEl } from '@xmldom/xmldom';
import { udfyldFelter } from '@/lib/felter';
import type { FirmaLayout } from '@/lib/firma-felter';
import { feltvaerdier, datoDK, type Sag } from '@/lib/sag';
import {
  ALVORLIGHED, INDLAEG, kodeForMappe, sorterNr, type Kommentar, type Kontrol, type KontrolDokument,
} from '@/lib/kontrol-felles';

const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';

export type SkemaData = {
  sag: Sag;
  firma?: FirmaLayout | null;
  kontrol: Kontrol;
  kontrollant: string;
  dokumenter: KontrolDokument[];
  kommentarer: Kommentar[];
  rev?: { revision: string | null; revisionsdato: string | null };
};

const iso = (t: string | null | undefined) => (t ? datoDK(t.slice(0, 10)) : '');
const el = (n: XEl | null | undefined, navn: string) => (n ? Array.from(n.getElementsByTagNameNS(W, navn)) : []);
const tekst = (n: XEl) => el(n, 't').map((t) => t.textContent ?? '').join('');
const boern = (n: XEl, navn: string) => Array.from(n.childNodes).filter((c): c is XEl => c.nodeType === 1 && (c as XEl).localName === navn);

/** Sætter tekstlinjer i en tabelcelle med cellens egen afsnitsformatering. */
function saetCelle(doc: XDoc, tc: XEl, linjer: string[]) {
  const ps = boern(tc, 'p');
  const proto = ps[0];
  const pPr = proto ? boern(proto, 'pPr')[0] : undefined;
  const rPr = pPr ? boern(pPr, 'rPr')[0] : undefined;
  for (const p of ps) tc.removeChild(p);
  for (const linje of linjer.length ? linjer : ['']) {
    const p = doc.createElementNS(W, 'w:p');
    if (pPr) p.appendChild(pPr.cloneNode(true));
    if (linje) {
      const r = doc.createElementNS(W, 'w:r');
      if (rPr) r.appendChild(rPr.cloneNode(true));
      const t = doc.createElementNS(W, 'w:t');
      t.setAttribute('xml:space', 'preserve');
      t.textContent = linje;
      r.appendChild(t);
      p.appendChild(r);
    }
    tc.appendChild(p);
  }
}

/** Fjerner gul markering og pladsholderstil, så udfyldte felter står som almindelig tekst. */
function rens(n: XEl) {
  for (const h of el(n, 'highlight')) h.parentNode?.removeChild(h);
  for (const s of el(n, 'rStyle')) if (s.getAttributeNS(W, 'val') === 'Pladsholdertekst') s.parentNode?.removeChild(s);
  for (const s of el(n, 'showingPlcHdr')) s.parentNode?.removeChild(s);
}

function findTabel(doc: XDoc, overskrift: string): XEl | undefined {
  return el(doc.documentElement as unknown as XEl, 'tbl').find((t) => tekst(t).includes(overskrift));
}

const kodeFor = (x: KontrolDokument) => x.kode ?? (x.fil ? kodeForMappe(x.fil.slice(0, x.fil.lastIndexOf('/'))) : null);

/**
 * "Kontrollerede dokumenter": rækker for kontrollerede dokumenter (og deres grupper) skifter fra grå til sort,
 * får version og dato, og bemærkningen viser antal kommentarer. Underrækker (fx A1.6 Laster) tælles ud fra ID-serien.
 */
function kontrollerede(doc: XDoc, d: SkemaData) {
  const tbl = findTabel(doc, 'Kontrollerede dokumenter');
  if (!tbl) return;
  const koder = new Set(d.dokumenter.map(kodeFor).filter((k): k is string => !!k));
  const rows = boern(tbl, 'tr').map((tr) => {
    const tcs = boern(tr, 'tc');
    const navn = tcs[0] ? tekst(tcs[0]).trim() : '';
    const id = tcs[3] ? /([GAB])\.(\d{3})\s*-\s*(\d{2,3})/.exec(tekst(tcs[3]).replace(/\s/g, '')) : null;
    return { tr, tcs, navn, kode: /^([AB]\d+(?:\.\d+)*)\b/.exec(navn)?.[1] ?? null,
      serie: id?.[1], fra: id ? Number(id[2]) : 0, til: id ? Number(id[2].slice(0, 3 - id[3].length) + id[3]) : 0 };
  }).filter((r) => r.tcs.length >= 5 && r.serie);
  const iSerie = (nr: string, r: (typeof rows)[number]) => nr[0] === r.serie && Number(nr.slice(2)) >= r.fra && Number(nr.slice(2)) <= r.til;
  const tekstAntal = (ks: Kommentar[]) => {
    const lukket = ks.filter((k) => k.status === 'lukket').length;
    return `${ks.length} ${ks.length === 1 ? 'kommentar' : 'kommentarer'}, ${lukket === ks.length ? 'alle lukket' : `${lukket} lukket`}`;
  };
  for (const r of rows) {
    const dok = r.kode && koder.has(r.kode) ? d.dokumenter.filter((x) => kodeFor(x) === r.kode) : [];
    const gruppe = !!r.kode && [...koder].some((k) => k.startsWith(`${r.kode}.`));
    const iRaekke = d.kommentarer.filter((k) => iSerie(k.nr, r));
    if (!dok.length && !gruppe && !iRaekke.length) continue;
    for (const c of el(r.tr, 'color')) if (/^BFBFBF$/i.test(c.getAttributeNS(W, 'val') ?? '')) c.parentNode?.removeChild(c);
    if (dok.length === 1 && dok[0].kode) {
      saetCelle(doc, r.tcs[1], [`v${dok[0].version ?? ''}`]);
      saetCelle(doc, r.tcs[2], [iso(dok[0].opdateret)]);
    }
    // Dokumentrækker tæller dokumentets kommentarer, øvrige rækker kommentarerne i deres ID-serie. Grupper tælles ikke.
    const ks = dok.length ? d.kommentarer.filter((k) => dok.some((x) => x.id === k.dokument_id)) : gruppe ? [] : iRaekke;
    if (ks.length) saetCelle(doc, r.tcs[4], [tekstAntal(ks)]);
    else if (dok.length) saetCelle(doc, r.tcs[4], ['Ingen bemærkninger']);
  }
}

function kommentarTabel(doc: XDoc, d: SkemaData) {
  const tbl = findTabel(doc, 'Kontrollantens kommentar');
  if (!tbl) return;
  const raekker = boern(tbl, 'tr');
  if (raekker.length < 3) return;
  const foerste = raekker[2];
  const oevrige = raekker[3] ?? raekker[2];
  for (const r of raekker.slice(2)) tbl.removeChild(r);
  const sorteret = [...d.kommentarer].sort((a, b) => sorterNr(a.nr, b.nr));
  const flereRunder = d.kontrol.runde > 1;
  const r = (n: number) => (flereRunder ? `R${n}: ` : '');

  sorteret.forEach((k, i) => {
    const tr = (i === 0 ? foerste : oevrige).cloneNode(true) as XEl;
    const tcs = boern(tr, 'tc');
    const dok = d.dokumenter.find((x) => x.id === k.dokument_id);
    const emne = [dok ? (dok.kode ?? dok.navn) : 'Generelt', k.afsnit ?? '', k.side ? `Side ${k.side}` : ''].filter(Boolean);
    const bem = [`${r(k.runde)}${ALVORLIGHED[k.alvorlighed]}: ${k.tekst}`];
    if (k.citat && k.citat.length <= 200) bem.push(`»${k.citat.replace(/\s+/g, ' ').trim()}«`);
    const svar: string[] = [];
    let kontrolSvar: string[] = [];
    for (const x of k.indlaeg) {
      if (x.rolle === 'udfoerende') svar.push(`${r(x.runde)}${INDLAEG[x.type]}${x.tekst ? `: ${x.tekst}` : ''}`);
      else if (x.type === 'genaabnet') { bem.push(`${r(x.runde)}Genåbnet${x.tekst ? `: ${x.tekst}` : ''}`); kontrolSvar = []; }
      else if (x.type === 'lukket') kontrolSvar = [`OK ${iso(x.oprettet)}`, ...(x.tekst ? [x.tekst] : [])];
    }
    if (k.status !== 'lukket') kontrolSvar = [k.status === 'besvaret' ? 'Afventer' : 'Åben'];
    const vaerdier = [[k.nr], emne, bem, svar, kontrolSvar];
    tcs.forEach((tc, j) => saetCelle(doc, tc, vaerdier[j] ?? []));
    tbl.appendChild(tr);
  });
  if (!sorteret.length) tbl.appendChild(foerste);
}

function overskrift(doc: XDoc, d: SkemaData) {
  for (const p of el(doc.documentElement as unknown as XEl, 'p')) {
    const t = tekst(p);
    if (t.startsWith('Kontrolrapport 01')) {
      for (const x of el(p, 't')) if (x.textContent?.includes('Kontrolrapport 01')) {
        x.textContent = x.textContent.replace('01', String(d.kontrol.nr).padStart(2, '0')).replace('Projektering', d.kontrol.fase);
      }
      rens(p);
    } else if (t.startsWith('Projektfase:')) {
      rens(p);
    } else if (t.startsWith('Kontrollant:')) {
      for (const x of el(p, 't')) if (x.textContent === 'Indsæt navn') x.textContent = d.kontrollant;
      rens(p);
    }
  }
}

export async function lavKontrolskema(skabelon: ArrayBuffer | Uint8Array, d: SkemaData): Promise<Uint8Array> {
  const felter = { ...feltvaerdier(d.sag, d.rev), Kontroldato: iso(d.kontrol.startet), Projektfase: d.kontrol.fase };
  const udfyldt = await udfyldFelter(skabelon, felter, d.firma);
  const zip = await JSZip.loadAsync(udfyldt);
  const doc = new DOMParser().parseFromString(await zip.file('word/document.xml')!.async('string'), 'text/xml');
  overskrift(doc, d);
  kontrollerede(doc, d);
  kommentarTabel(doc, d);
  zip.file('word/document.xml', new XMLSerializer().serializeToString(doc));
  return zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
}
