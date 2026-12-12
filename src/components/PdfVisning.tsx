'use client';

// Viser en låst kontroludgave (PDF) med markerbar tekst, kommentarmarkeringer og ændringer siden forrige udgave.
// pdf.js hentes først, når visningen åbnes. Siderne tegnes, når de kommer i nærheden af skærmen.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ChatCircleText } from '@phosphor-icons/react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import type { Rect } from '@/lib/kontrol-felles';

export type Markering = { side: number; rects: Rect[]; citat: string; afsnit: string | null };
export type Fremhaevning = { id: string; side: number; rects: Rect[]; nr: string; aktiv: boolean; lukket: boolean };
type Linje = { side: number; x: number; y: number; b: number; h: number; tekst: string; fontH: number };
type Overskrift = { side: number; y: number; label: string };

type Props = {
  url: string;
  forrigeUrl?: string | null;
  afsnit?: { nr: string; titel: string }[];
  fremhaevninger: Fremhaevning[];
  kanMarkere: boolean;
  omraade: boolean;
  visAendringer: boolean;
  hopTil?: { side: number; y: number; n: number } | null;
  onMarkering?: (m: Markering) => void;
  onVaelg?: (id: string) => void;
  onAendringer?: (antal: number) => void;
  onFejl?: (tekst: string) => void;
};

let pdfjsP: Promise<typeof import('pdfjs-dist')> | null = null;
function pdfjs() {
  pdfjsP ??= import('pdfjs-dist').then((m) => {
    m.GlobalWorkerOptions.workerSrc = new URL('pdfjs-dist/build/pdf.worker.min.mjs', import.meta.url).toString();
    return m;
  });
  return pdfjsP;
}

// Tegn fra symbolskrifter (fx punkttegn i Word-lister) ligger i Unicodes private område og fjernes.
const norm = (s: string) => s.replace(/[\uE000-\uF8FF]/g, '').replace(/\s+/g, ' ').trim();

/** Tekstlinjer på alle sider med position i brøkdele af siden. */
async function laesLinjer(doc: PDFDocumentProxy): Promise<Linje[]> {
  const { Util } = await pdfjs();
  const ud: Linje[] = [];
  for (let s = 1; s <= doc.numPages; s++) {
    const page = await doc.getPage(s);
    const vp = page.getViewport({ scale: 1 });
    const tc = await page.getTextContent();
    const linjer: Linje[] = [];
    for (const it of tc.items) {
      if (!('str' in it) || !it.str.trim()) continue;
      const t = Util.transform(vp.transform, it.transform);
      const fontH = Math.hypot(t[2], t[3]);
      const x = t[4] / vp.width, y = (t[5] - fontH) / vp.height, b = (it.width * vp.scale) / vp.width, h = (fontH * 1.15) / vp.height;
      const l = linjer.find((m) => Math.abs(m.y + m.h - (y + h)) < 0.004);
      if (l) {
        const hoejre = Math.max(l.x + l.b, x + b);
        l.tekst += (x > l.x + l.b + 0.004 ? ' ' : '') + it.str;
        l.x = Math.min(l.x, x); l.b = hoejre - l.x; l.fontH = Math.max(l.fontH, fontH);
      } else linjer.push({ side: s, x, y, b, h, tekst: it.str, fontH });
    }
    linjer.sort((a, c) => a.y - c.y || a.x - c.x);
    ud.push(...linjer.map((l) => ({ ...l, tekst: norm(l.tekst) })));
    page.cleanup();
  }
  return ud;
}

/** Afsnitsoverskrifter: kendte afsnit fra skabelonen, ellers nummererede linjer med større skrift. Indholdsfortegnelsen springes over. */
function findOverskrifter(linjer: Linje[], afsnit?: { nr: string; titel: string }[]): Overskrift[] {
  const hs = linjer.map((l) => l.fontH).sort((a, b) => a - b);
  const broed = hs[Math.floor(hs.length / 2)] ?? 10;
  const ud: Overskrift[] = [];
  for (const l of linjer) {
    const t = l.tekst;
    if (/\.{4,}|…{2,}/.test(t) || t.length > 110) continue;
    const kendt = afsnit?.find((a) => {
      if (!t.startsWith(a.nr) || !/^\s/.test(t.slice(a.nr.length))) return false;
      const rest = t.slice(a.nr.length).trim().toLowerCase();
      return rest.startsWith(a.titel.toLowerCase().slice(0, 12)) && !/\s\d+$/.test(rest.slice(a.titel.length));
    });
    if (kendt) { ud.push({ side: l.side, y: l.y, label: `${kendt.nr} ${kendt.titel}` }); continue; }
    // Ellers: nummererede linjer med tydeligt større skrift. Med kendte afsnit kun kapiteloverskrifter (fx "6 Laster").
    const m = /^(\d{1,2}(?:\.\d{1,2}){0,4})\.?\s+([A-ZÆØÅ][^\d]{2,80})$/.exec(t);
    if (!m || /[.:;,]$/.test(t)) continue;
    if (afsnit?.length ? !m[1].includes('.') && l.fontH >= broed * 1.25 : l.fontH >= broed * 1.15) {
      ud.push({ side: l.side, y: l.y, label: `${m[1]} ${m[2].trim()}` });
    }
  }
  return ud;
}

export function PdfVisning(p: Props) {
  const rul = useRef<HTMLDivElement>(null);
  const [doc, setDoc] = useState<PDFDocumentProxy | null>(null);
  const [sider, setSider] = useState<{ b: number; h: number }[]>([]);
  const [bredde, setBredde] = useState(800);
  const [linjer, setLinjer] = useState<Linje[]>([]);
  const [aendringer, setAendringer] = useState<Linje[]>([]);
  const [forslag, setForslag] = useState<(Markering & { px: number; py: number }) | null>(null);
  const [traek, setTraek] = useState<{ side: number; x0: number; y0: number; x1: number; y1: number } | null>(null);
  const tegnet = useRef(new Map<number, number>());
  const sideEl = useRef(new Map<number, HTMLDivElement>());

  // Hent dokumentet og sidernes størrelse.
  useEffect(() => {
    let aktiv = true;
    let d: PDFDocumentProxy | null = null;
    setDoc(null); setSider([]); setLinjer([]); setAendringer([]); setForslag(null); tegnet.current.clear();
    (async () => {
      try {
        const lib = await pdfjs();
        d = await lib.getDocument({ url: p.url }).promise;
        if (!aktiv) return;
        const s: { b: number; h: number }[] = [];
        for (let i = 1; i <= d.numPages; i++) { const vp = (await d.getPage(i)).getViewport({ scale: 1 }); s.push({ b: vp.width, h: vp.height }); }
        if (!aktiv) return;
        setSider(s); setDoc(d);
        const l = await laesLinjer(d);
        if (aktiv) setLinjer(l);
      } catch {
        if (aktiv) p.onFejl?.('Dokumentet kunne ikke vises. Genindlæs siden.');
      }
    })();
    return () => { aktiv = false; void d?.destroy(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.url]);

  // Ændringer: linjer, som ikke fandtes i forrige udgave.
  useEffect(() => {
    if (!p.forrigeUrl || !linjer.length) { setAendringer([]); p.onAendringer?.(0); return; }
    let aktiv = true;
    let d: PDFDocumentProxy | null = null;
    (async () => {
      try {
        d = await (await pdfjs()).getDocument({ url: p.forrigeUrl! }).promise;
        const gamle = new Set((await laesLinjer(d)).map((l) => l.tekst));
        const nye = linjer.filter((l) => l.tekst.length > 2 && !gamle.has(l.tekst) && !/^(side\s*)?\d+(\s*(af|\/)\s*\d+)?$/i.test(l.tekst));
        if (aktiv) { setAendringer(nye); p.onAendringer?.(nye.length); }
      } catch { /* uden forrige udgave vises ingen ændringer */ }
    })();
    return () => { aktiv = false; void d?.destroy(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.forrigeUrl, linjer]);

  const overskrifter = useMemo(() => findOverskrifter(linjer, p.afsnit), [linjer, p.afsnit]);
  const afsnitVed = useCallback((side: number, y: number) => {
    let fundet: string | null = null;
    for (const o of overskrifter) { if (o.side < side || (o.side === side && o.y <= y + 0.005)) fundet = o.label; else break; }
    return fundet;
  }, [overskrifter]);

  // Bredden følger visningen.
  useEffect(() => {
    const el = rul.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setBredde(Math.min(980, el.clientWidth - 32)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Tegn sider, når de nærmer sig skærmen.
  useEffect(() => {
    if (!doc || !rul.current) return;
    let aktiv = true;
    const tegn = async (n: number, el: HTMLDivElement) => {
      if (tegnet.current.get(n) === bredde) return;
      tegnet.current.set(n, bredde);
      const lib = await pdfjs();
      const page = await doc.getPage(n);
      if (!aktiv) return;
      const skala = bredde / page.getViewport({ scale: 1 }).width;
      const vp = page.getViewport({ scale: skala });
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const canvas = document.createElement('canvas');
      canvas.width = Math.floor(vp.width * dpr); canvas.height = Math.floor(vp.height * dpr);
      canvas.className = 'pdf-canvas';
      await page.render({ canvas, viewport: page.getViewport({ scale: skala * dpr }) }).promise;
      if (!aktiv) return;
      const tekst = document.createElement('div');
      tekst.className = 'textLayer';
      el.style.setProperty('--total-scale-factor', String(skala));
      const tl = new lib.TextLayer({ textContentSource: page.streamTextContent(), container: tekst, viewport: vp });
      await tl.render();
      if (!aktiv) return;
      el.querySelector('.pdf-canvas')?.remove();
      el.querySelector('.textLayer')?.remove();
      el.prepend(canvas);
      canvas.after(tekst);
    };
    const io = new IntersectionObserver((es) => {
      for (const e of es) if (e.isIntersecting) { const n = Number((e.target as HTMLElement).dataset.side); void tegn(n, e.target as HTMLDivElement); }
    }, { root: rul.current, rootMargin: '1200px 0px' });
    sideEl.current.forEach((el) => io.observe(el));
    return () => { aktiv = false; io.disconnect(); };
  }, [doc, bredde, sider.length]);

  // Hop til en kommentar.
  useEffect(() => {
    const h = p.hopTil;
    const el = h && sideEl.current.get(h.side);
    if (!h || !el || !rul.current) return;
    rul.current.scrollTo({ top: el.offsetTop + h.y * el.clientHeight - rul.current.clientHeight / 3, behavior: 'smooth' });
  }, [p.hopTil, sider.length]);

  function relativ(el: HTMLElement, rs: DOMRect[]): Rect[] {
    const r = el.getBoundingClientRect();
    const ud: Rect[] = [];
    for (const x of rs) {
      if (x.width < 1 || x.height < 1) continue;
      const n = { x: (x.left - r.left) / r.width, y: (x.top - r.top) / r.height, b: x.width / r.width, h: x.height / r.height };
      const linje = ud.find((u) => Math.abs(u.y - n.y) < 0.004 && Math.abs(u.h - n.h) < 0.01);
      if (linje) { const h = Math.max(linje.x + linje.b, n.x + n.b); linje.x = Math.min(linje.x, n.x); linje.b = h - linje.x; }
      else ud.push(n);
    }
    return ud.slice(0, 40);
  }

  function slipMarkering() {
    if (!p.kanMarkere || p.omraade) return;
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed || !sel.rangeCount) { setForslag(null); return; }
    const range = sel.getRangeAt(0);
    const start = (range.startContainer.nodeType === 1 ? range.startContainer : range.startContainer.parentElement) as HTMLElement | null;
    const side = start?.closest<HTMLDivElement>('[data-side]');
    if (!side) return;
    const n = Number(side.dataset.side);
    const rects = relativ(side, Array.from(range.getClientRects()).filter((r) => {
      const s = side.getBoundingClientRect(); return r.top >= s.top - 2 && r.bottom <= s.bottom + 2;
    }));
    if (!rects.length) return;
    const sidste = rects[rects.length - 1];
    setForslag({
      side: n, rects, citat: norm(sel.toString()).slice(0, 1000), afsnit: afsnitVed(n, rects[0].y),
      px: Math.min(sidste.x + sidste.b, 0.92), py: sidste.y + sidste.h,
    });
  }

  function brugForslag() {
    if (!forslag) return;
    const { px: _x, py: _y, ...m } = forslag;
    p.onMarkering?.(m);
    setForslag(null);
    window.getSelection()?.removeAllRanges();
  }

  // Område-markering til tegninger og figurer: træk en firkant.
  function punkt(e: React.PointerEvent<HTMLDivElement>) {
    const r = e.currentTarget.getBoundingClientRect();
    return { x: Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)), y: Math.max(0, Math.min(1, (e.clientY - r.top) / r.height)) };
  }
  function slutTraek() {
    if (!traek) return;
    const x = Math.min(traek.x0, traek.x1), y = Math.min(traek.y0, traek.y1);
    const b = Math.abs(traek.x1 - traek.x0), h = Math.abs(traek.y1 - traek.y0);
    setTraek(null);
    if (b < 0.01 || h < 0.008) return;
    const citat = linjer.filter((l) => l.side === traek.side && l.y + l.h > y && l.y < y + h && l.x + l.b > x && l.x < x + b).map((l) => l.tekst).join(' ');
    p.onMarkering?.({ side: traek.side, rects: [{ x, y, b, h }], citat: citat.slice(0, 1000), afsnit: afsnitVed(traek.side, y) });
  }

  const pct = (v: number) => `${(v * 100).toFixed(3)}%`;

  return (
    <div ref={rul} className="pdf-rul" onMouseUp={slipMarkering} onKeyUp={(e) => { if (e.shiftKey) slipMarkering(); }}>
      {!sider.length && <div className="pdf-side tom" style={{ width: bredde, aspectRatio: '210 / 297' }} aria-busy="true"><span className="skel" /></div>}
      {sider.map((s, i) => {
        const n = i + 1;
        return (
          <div key={n} data-side={n} className="pdf-side" style={{ width: bredde, aspectRatio: `${s.b} / ${s.h}`, ['--scale-round-x' as string]: '1px', ['--scale-round-y' as string]: '1px' }}
            ref={(el) => { if (el) sideEl.current.set(n, el); else sideEl.current.delete(n); }}
            aria-label={`Side ${n} af ${sider.length}`} role="region">
            <div className="pdf-lag" aria-hidden>
              {p.visAendringer && aendringer.filter((l) => l.side === n).map((l, j) => (
                <span key={j} className="pdf-aendret" style={{ left: pct(l.x), top: pct(l.y), width: pct(l.b), height: pct(l.h) }} />
              ))}
            </div>
            <div className="pdf-lag klik">
              {p.fremhaevninger.filter((f) => f.side === n).map((f) => f.rects.map((r, j) => (
                <button key={`${f.id}-${j}`} type="button" tabIndex={j === 0 ? 0 : -1}
                  className={`pdf-fremh${f.aktiv ? ' aktiv' : ''}${f.lukket ? ' lukket' : ''}`}
                  style={{ left: pct(r.x), top: pct(r.y), width: pct(r.b), height: pct(r.h) }}
                  aria-label={`Kommentar ${f.nr}`} onClick={() => p.onVaelg?.(f.id)}>
                  {j === 0 && <span className="pdf-nr">{f.nr}</span>}
                </button>
              )))}
            </div>
            {p.omraade && p.kanMarkere && (
              <div className="pdf-lag omraade"
                onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); const q = punkt(e); setTraek({ side: n, x0: q.x, y0: q.y, x1: q.x, y1: q.y }); }}
                onPointerMove={(e) => { if (traek?.side === n) { const q = punkt(e); setTraek({ ...traek, x1: q.x, y1: q.y }); } }}
                onPointerUp={slutTraek}>
                {traek?.side === n && (
                  <span className="pdf-traek" style={{ left: pct(Math.min(traek.x0, traek.x1)), top: pct(Math.min(traek.y0, traek.y1)), width: pct(Math.abs(traek.x1 - traek.x0)), height: pct(Math.abs(traek.y1 - traek.y0)) }} />
                )}
              </div>
            )}
            {forslag?.side === n && (
              <button type="button" className="pdf-kommenter" style={{ left: pct(forslag.px), top: pct(forslag.py) }}
                onMouseUp={(e) => e.stopPropagation()} onClick={brugForslag}>
                <ChatCircleText size={16} aria-hidden />Kommentér
              </button>
            )}
          </div>
        );
      })}
    </div>
  );
}
