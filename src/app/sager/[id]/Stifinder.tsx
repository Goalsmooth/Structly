'use client';

// Sagens stifinder: den faste mappestruktur (src/lib/mappestruktur.ts) som i Windows Stifinder.
// Dokumenterne (A1.1, A2.1 …) ligger automatisk i deres mappe, så snart de findes som version.
// Egne filer uploades med knap eller træk og slip, og kan forhåndsvises, omdøbes, flyttes og slettes.
import Link from 'next/link';
import { startTransition, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  ArrowBendUpRight, ArrowUp, CaretRight, DotsThree, DownloadSimple, Eye, File, FileDoc, FileImage, FilePdf,
  FilePlus, FileXls, Folder, PencilSimple, SealCheck, Trash, UploadSimple, X,
} from '@phosphor-icons/react';
import { UdgivDialog } from '@/components/UdgivDialog';
import { kandidater } from '@/lib/kontrol-kandidater';
import { KAN_KONTROLLERES } from '@/lib/kontrol-felles';
import { supabaseBrowser } from '@/lib/supabase/client';
import { Toast } from '@/components/Toast';
import { ALLE_MAPPER, MAPPER, uploadSti } from '@/lib/mappestruktur';
import type { Sag } from '@/lib/sag';
import {
  aendretDato, dokumentFil, dokumentNavn, forhaandsvisning, gemFil, hentZip, seneste, stoerrelse, udgivet,
  type Upload, type Version,
} from './sagsfiler';

type El =
  | { type: 'mappe'; id: string; sti: string; navn: string }
  | { type: 'dok'; id: string; kode: string; navn: string; v?: Version; u?: Version }
  | { type: 'a0'; id: string; navn: string }
  | { type: 'fil'; id: string; f: Upload }
  | { type: 'udgivet'; id: string; kode: string; navn: string; v: Version };

type Handling = { label: string; ikon: React.ReactNode; run: () => void; farlig?: boolean };
type Dialog = { type: 'vis'; f: Upload; url: string } | { type: 'flyt'; f: Upload } | null;

const AFLEVERING = 'X1 - Aflevering';
const INTERN = 'application/x-structly-fil';
const kanUploade = (sti: string) => sti !== '' && !sti.startsWith(AFLEVERING);
const sidsteDel = (sti: string) => sti.split('/').pop()!;
const foraelder = (sti: string) => (sti.includes('/') ? sti.slice(0, sti.lastIndexOf('/')) : '');

/** Filer fra træk og slip, også indholdet af hele mapper (lægges fladt i målmappen). */
async function droppedeFiler(dt: DataTransfer): Promise<File[]> {
  const entries = Array.from(dt.items).map((i) => i.webkitGetAsEntry?.()).filter(Boolean) as FileSystemEntry[];
  if (!entries.length) return Array.from(dt.files);
  const ud: File[] = [];
  const laes = async (e: FileSystemEntry): Promise<void> => {
    if (e.isFile) { ud.push(await new Promise<File>((ok, fejl) => (e as FileSystemFileEntry).file(ok, fejl))); return; }
    const r = (e as FileSystemDirectoryEntry).createReader();
    for (;;) {
      const del = await new Promise<FileSystemEntry[]>((ok, fejl) => r.readEntries(ok, fejl));
      if (!del.length) break;
      for (const d of del) await laes(d);
    }
  };
  for (const e of entries) await laes(e);
  return ud;
}

function FilIkon({ navn }: { navn: string }) {
  const p = { size: 20, 'aria-hidden': true } as const;
  if (/\.docx?$/i.test(navn)) return <FileDoc {...p} />;
  if (/\.pdf$/i.test(navn)) return <FilePdf {...p} />;
  if (/\.(xlsx?|csv)$/i.test(navn)) return <FileXls {...p} />;
  if (forhaandsvisning(navn) === 'billede') return <FileImage {...p} />;
  return <File {...p} />;
}

/** Sagens kontrolstatus, som stifinderen viser ved dokumenterne og bruger i "Udgiv til kontrol". */
export type KontrolInfo = {
  status: 'til_kontrol' | 'rettelser' | 'godkendt' | null;
  kontrollant: string | null;
  dokumenter: { kode: string | null; fil: string | null; version: number | null; kilde_aendret: string | null }[];
};

export function Stifinder({ sag, versioner, uploads: fraServer, kontrol }: { sag: Sag; versioner: Version[]; uploads: Upload[]; kontrol: KontrolInfo }) {
  const router = useRouter();
  // Mappeskift sker i browseren (history.pushState), så der ikke hentes noget fra serveren. Next holder useSearchParams i takt.
  const sp = useSearchParams().get('mappe') ?? '';
  const mappe = ALLE_MAPPER.includes(sp) ? sp : '';
  // Listen opdateres med det samme ved upload, flyt og sletning; serveren henter bagefter i baggrunden.
  const [uploads, setUploads] = useState(fraServer);
  useEffect(() => setUploads(fraServer), [fraServer]);
  const opdater = () => startTransition(() => router.refresh());
  const sb = useMemo(() => supabaseBrowser(), []);
  const [status, setStatus] = useState('');
  const [arbejder, setArbejder] = useState(false);
  const [over, setOver] = useState<string | null>(null);
  const [menu, setMenu] = useState<{ x: number; y: number; el: El | null } | null>(null);
  const [omdoeb, setOmdoeb] = useState<string | null>(null);
  const [dialog, setDialog] = useState<Dialog>(null);
  const [flytMaal, setFlytMaal] = useState('');
  const filInput = useRef<HTMLInputElement>(null);
  // "Udgiv til kontrol": null = lukket, '' = alle (forvalgt: nye og ændrede), ellers nøglen på ét dokument.
  const [udgiv, setUdgiv] = useState<string | null>(null);
  const kand = useMemo(() => (udgiv === null ? [] : kandidater(versioner, uploads, kontrol.dokumenter, udgiv || undefined)),
    [udgiv, versioner, uploads, kontrol.dokumenter]);
  const aabenKontrol = kontrol.status !== 'godkendt' && kontrol.status !== null;
  const iKontrol = (kode: string | null, fil?: string) => aabenKontrol && kontrol.dokumenter.some((d) => (fil ? d.fil === fil : d.kode === kode));
  const uploadMaal = useRef(mappe);
  // Fil, der er ved at blive slettet (kan fortrydes, til beskeden er væk).
  const [sletter, setSletter] = useState<Upload | null>(null);
  const fortrudt = useRef(false);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const href = (sti: string) => (sti ? `/sager/${sag.id}?mappe=${encodeURIComponent(sti)}` : `/sager/${sag.id}#filer`);
  const gaaTil = (sti: string) => { window.history.pushState(null, '', href(sti)); setMenu(null); setStatus(''); };
  /** Link til en mappe: almindeligt link (kan åbnes i ny fane), men et normalt klik skifter mappe uden serverkald. */
  const MappeLink = ({ sti, ...p }: { sti: string } & Omit<React.AnchorHTMLAttributes<HTMLAnchorElement>, 'href'>) => (
    <a {...p} href={href(sti)} onClick={(e) => {
      if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      e.preventDefault(); gaaTil(sti);
    }} />
  );
  const fejl = /kunne ikke|findes allerede|må ikke/.test(status);

  /** Indholdet af en mappe, i samme rækkefølge som i Stifinder: mapper, dokumenter, filer. */
  function indhold(sti: string): El[] {
    if (!sti) return MAPPER.map((m) => ({ type: 'mappe', id: m.navn, sti: m.navn, navn: m.navn }));
    const top = MAPPER.find((m) => m.navn === sti);
    const ud: El[] = [];
    if (top) {
      for (const u of top.undermapper ?? []) ud.push({ type: 'mappe', id: `${sti}/${u}`, sti: `${sti}/${u}`, navn: u });
      for (const kode of top.dokumenter) {
        if (kode === 'A0') ud.push({ type: 'a0', id: 'A0', navn: dokumentNavn(sag, 'A0') });
        else ud.push({ type: 'dok', id: kode, kode, navn: dokumentNavn(sag, kode), v: seneste(versioner, kode), u: udgivet(versioner, kode) });
      }
      if (sti === AFLEVERING) {
        for (const m of MAPPER) for (const kode of m.dokumenter) {
          const v = kode !== 'A0' ? udgivet(versioner, kode) : undefined;
          if (v) ud.push({ type: 'udgivet', id: `udgivet:${kode}`, kode, navn: dokumentNavn(sag, kode), v });
        }
      }
    }
    for (const f of uploads.filter((u) => u.mappe === sti && u !== sletter).sort((a, b) => a.navn.localeCompare(b.navn, 'da'))) {
      ud.push({ type: 'fil', id: `fil:${f.navn}`, f });
    }
    return ud;
  }
  const elementer = indhold(mappe);

  // Luk højreklik-menuen ved klik udenfor, Escape eller rulning.
  useEffect(() => {
    if (!menu) return;
    const luk = () => setMenu(null);
    const tast = (e: KeyboardEvent) => { if (e.key === 'Escape') luk(); };
    window.addEventListener('pointerdown', luk);
    window.addEventListener('scroll', luk, true);
    window.addEventListener('keydown', tast);
    document.querySelector<HTMLButtonElement>('.sf-menu button')?.focus();
    return () => { window.removeEventListener('pointerdown', luk); window.removeEventListener('scroll', luk, true); window.removeEventListener('keydown', tast); };
  }, [menu]);

  useEffect(() => {
    const d = dialogRef.current;
    if (!d) return;
    if (dialog && !d.open) d.showModal();
    if (!dialog && d.open) d.close();
  }, [dialog]);

  async function upload(maal: string, filer: File[]) {
    if (!filer.length || !kanUploade(maal)) return;
    setArbejder(true);
    for (const [i, f] of filer.entries()) {
      setStatus(filer.length > 1 ? `Uploader ${i + 1} af ${filer.length}…` : `Uploader ${f.name}…`);
      const { error } = await sb.storage.from('dokumenter').upload(uploadSti(sag.id, maal, f.name), f, { upsert: true, contentType: f.type || undefined });
      if (error) { setStatus(`${f.name} kunne ikke uploades. Tjek forbindelsen og prøv igen.`); setArbejder(false); opdater(); return; }
      const ny: Upload = { mappe: maal, navn: f.name, stoerrelse: f.size, aendret: new Date().toISOString() };
      setUploads((l) => [...l.filter((u) => !(u.mappe === maal && u.navn === f.name)), ny]);
    }
    setArbejder(false);
    setStatus(`${filer.length === 1 ? filer[0].name : `${filer.length} filer`} uploadet til ${sidsteDel(maal)}`);
    opdater();
  }

  function vaelgFiler(maal: string) { uploadMaal.current = maal; filInput.current?.click(); }

  async function flyt(f: Upload, maal: string, nytNavn = f.navn) {
    if (maal === f.mappe && nytNavn === f.navn) return;
    if (uploads.some((u) => u.mappe === maal && u.navn === nytNavn)) {
      setStatus(`${nytNavn} findes allerede i ${sidsteDel(maal)}. Omdøb eller slet den ene fil først.`); return;
    }
    setArbejder(true);
    const { error } = await sb.storage.from('dokumenter').move(uploadSti(sag.id, f.mappe, f.navn), uploadSti(sag.id, maal, nytNavn));
    setArbejder(false);
    setStatus(error ? `${f.navn} kunne ikke ${maal === f.mappe ? 'omdøbes' : 'flyttes'}. Prøv igen.`
      : maal === f.mappe ? `Omdøbt til ${nytNavn}` : `${f.navn} flyttet til ${sidsteDel(maal)}`);
    if (!error) setUploads((l) => l.map((u) => (u === f ? { ...u, mappe: maal, navn: nytNavn } : u)));
    opdater();
  }

  // Sletning sker først, når beskeden med Fortryd er væk, så et fejlklik kan fortrydes uden "Er du sikker?".
  function sletSenere(f: Upload) {
    if (sletter) void slet(sletter);
    fortrudt.current = false;
    setSletter(f);
  }
  function sletFaerdig() {
    if (sletter && !fortrudt.current) void slet(sletter);
    setSletter(null);
  }

  async function slet(f: Upload) {
    const { error } = await sb.storage.from('dokumenter').remove([uploadSti(sag.id, f.mappe, f.navn)]);
    setStatus(error ? `${f.navn} kunne ikke slettes. Prøv igen.` : `${f.navn} slettet`);
    if (!error) setUploads((l) => l.filter((u) => u !== f));
    opdater();
  }

  async function hentUpload(f: Upload) {
    const { data } = await sb.storage.from('dokumenter').createSignedUrl(uploadSti(sag.id, f.mappe, f.navn), 60, { download: f.navn });
    if (data) location.href = data.signedUrl; else setStatus(`${f.navn} kunne ikke hentes. Prøv igen.`);
  }

  async function vis(f: Upload) {
    const { data } = await sb.storage.from('dokumenter').createSignedUrl(uploadSti(sag.id, f.mappe, f.navn), 600);
    if (data) setDialog({ type: 'vis', f, url: data.signedUrl }); else setStatus(`${f.navn} kunne ikke vises. Prøv igen.`);
  }

  async function hentWord(kode: string, v?: Version) {
    setArbejder(true); setStatus(`Henter ${kode}…`);
    try { gemFil(await dokumentFil(sb, sag, versioner, kode, v), dokumentNavn(sag, kode)); setStatus(''); }
    catch { setStatus(`${kode} kunne ikke hentes. Prøv igen.`); }
    finally { setArbejder(false); }
  }

  async function zip() {
    setArbejder(true);
    try { await hentZip(sb, sag, versioner, uploads, setStatus); setStatus('Mappestrukturen er hentet'); }
    catch { setStatus('Mappestrukturen kunne ikke samles. Prøv igen.'); }
    finally { setArbejder(false); }
  }

  const editor = (kode: string) => `/sager/${sag.id}/${encodeURIComponent(kode)}`;

  function handlinger(el: El | null): Handling[] {
    const s = 18;
    if (!el) return [
      ...(kanUploade(mappe) ? [{ label: 'Upload filer her', ikon: <UploadSimple size={s} />, run: () => vaelgFiler(mappe) }] : []),
      { label: 'Hent hele sagen (ZIP)', ikon: <DownloadSimple size={s} />, run: zip },
    ];
    switch (el.type) {
      case 'mappe': return [
        { label: 'Åbn', ikon: <Folder size={s} />, run: () => gaaTil(el.sti) },
        ...(kanUploade(el.sti) ? [{ label: 'Upload filer hertil', ikon: <UploadSimple size={s} />, run: () => vaelgFiler(el.sti) }] : []),
      ];
      case 'dok': return [
        el.v ? { label: 'Åbn i editoren', ikon: <FileDoc size={s} />, run: () => router.push(editor(el.kode)) }
          : { label: 'Generér dokument', ikon: <FilePlus size={s} />, run: () => router.push(editor(el.kode)) },
        { label: 'Hent som Word', ikon: <DownloadSimple size={s} />, run: () => hentWord(el.kode, el.v) },
        ...(el.v && el.kode !== 'B3.1.1.1' ? [{ label: 'Udgiv til kontrol', ikon: <SealCheck size={s} />, run: () => setUdgiv(`kode:${el.kode}`) }] : []),
      ];
      case 'a0': return [
        { label: 'Åbn dokumentliste', ikon: <FileDoc size={s} />, run: () => router.push(`/sager/${sag.id}/dokumentliste`) },
        { label: 'Hent som Excel', ikon: <DownloadSimple size={s} />, run: () => { location.href = `/sager/${sag.id}/dokumentfortegnelse`; } },
        { label: 'Hent som Word', ikon: <DownloadSimple size={s} />, run: () => { location.href = `/sager/${sag.id}/dokumentfortegnelse?format=docx`; } },
        { label: 'Hent som PDF', ikon: <DownloadSimple size={s} />, run: () => { location.href = `/sager/${sag.id}/dokumentfortegnelse?format=pdf`; } },
      ];
      case 'udgivet': return [{ label: `Hent Rev. ${el.v.revision} som Word`, ikon: <DownloadSimple size={s} />, run: () => hentWord(el.kode, el.v) }];
      case 'fil': return [
        ...(forhaandsvisning(el.f.navn) ? [{ label: 'Forhåndsvis', ikon: <Eye size={s} />, run: () => vis(el.f) }] : []),
        { label: 'Hent', ikon: <DownloadSimple size={s} />, run: () => hentUpload(el.f) },
        ...(KAN_KONTROLLERES.test(el.f.navn) && !el.f.mappe.startsWith(AFLEVERING)
          ? [{ label: 'Udgiv til kontrol', ikon: <SealCheck size={s} />, run: () => setUdgiv(`fil:${el.f.mappe}/${el.f.navn}`) }] : []),
        { label: 'Omdøb', ikon: <PencilSimple size={s} />, run: () => setOmdoeb(el.id) },
        { label: 'Flyt til …', ikon: <ArrowBendUpRight size={s} />, run: () => { setFlytMaal(el.f.mappe); setDialog({ type: 'flyt', f: el.f }); } },
        { label: 'Slet', ikon: <Trash size={s} />, run: () => sletSenere(el.f), farlig: true },
      ];
    }
  }

  function aabnMenu(e: React.MouseEvent | React.KeyboardEvent, el: El | null, ved?: HTMLElement) {
    e.preventDefault(); e.stopPropagation();
    const r = ved?.getBoundingClientRect();
    const x = r ? r.right - 220 : (e as React.MouseEvent).clientX;
    const y = r ? r.bottom + 4 : (e as React.MouseEvent).clientY;
    setMenu({ x: Math.max(8, Math.min(x, innerWidth - 228)), y: Math.min(y, innerHeight - 240), el });
  }

  // Træk og slip: filer fra computeren uploades, filer fra listen flyttes.
  function slip(e: React.DragEvent, maal: string) {
    e.preventDefault(); e.stopPropagation(); setOver(null);
    if (!kanUploade(maal)) return;
    const intern = e.dataTransfer.getData(INTERN);
    if (intern) { const f = uploads.find((u) => `${u.mappe}\n${u.navn}` === intern); if (f) flyt(f, maal); return; }
    droppedeFiler(e.dataTransfer).then((filer) => upload(maal, filer));
  }
  const traekOver = (e: React.DragEvent, maal: string) => {
    if (!kanUploade(maal)) return;
    e.preventDefault(); e.stopPropagation();
    e.dataTransfer.dropEffect = e.dataTransfer.types.includes(INTERN) ? 'move' : 'copy';
    if (over !== maal) setOver(maal);
  };

  function statusTekst(el: El) {
    switch (el.type) {
      case 'mappe': { const n = indhold(el.sti).length; return n ? `${n} ${n === 1 ? 'element' : 'elementer'}` : 'Tom'; }
      case 'a0': return 'Opdateres automatisk';
      case 'udgivet': return `Rev. ${el.v.revision}`;
      case 'fil': return iKontrol(null, `${el.f.mappe}/${el.f.navn}`) ? <span className="sf-kontrol">I kontrol</span> : '';
      case 'dok': return el.v
        ? <>{el.v.kilde === 'ai' && <span className="sf-ai">AI-udkast · </span>}Version {el.v.version}{el.u ? ` · Rev. ${el.u.revision}` : ''}
          {iKontrol(el.kode) && <span className="sf-kontrol"> · I kontrol</span>}</>
        : 'Ikke startet';
    }
  }

  function navn(el: El) { return el.type === 'fil' ? el.f.navn : el.navn; }

  function primaer(el: El) {
    const indhold = (
      <>
        <span className={`sf-ikon${el.type === 'mappe' ? ' mappe' : ''}`}>
          {el.type === 'mappe' ? <Folder size={20} weight="fill" aria-hidden /> : <FilIkon navn={navn(el)} />}
        </span>
        <span className="sf-navn">{navn(el)}</span>
      </>
    );
    switch (el.type) {
      case 'mappe': return <MappeLink className="sf-aabn" sti={el.sti}>{indhold}</MappeLink>;
      case 'dok': return <Link className="sf-aabn" href={editor(el.kode)} title={el.v ? `Åbner ${el.kode} i editoren` : `Genererer ${el.kode} ud fra skabelonen med sagens stamdata`}>{indhold}</Link>;
      case 'a0': return <Link className="sf-aabn" href={`/sager/${sag.id}/dokumentliste`} title="Åbner dokumentlisten, hvor den kan redigeres og hentes som Excel, Word eller PDF">{indhold}</Link>;
      case 'udgivet': return <button className="sf-aabn" onClick={() => hentWord(el.kode, el.v)} title={`Henter Rev. ${el.v.revision} som Word`}>{indhold}</button>;
      case 'fil': {
        if (omdoeb === el.id) return <Omdoeb f={el.f} gem={(n) => { setOmdoeb(null); if (n) flyt(el.f, el.f.mappe, n); }} />;
        const p = forhaandsvisning(el.f.navn);
        return <button className="sf-aabn" onClick={() => (p ? vis(el.f) : hentUpload(el.f))} title={p ? `Forhåndsviser ${el.f.navn}` : `Henter ${el.f.navn}`}>{indhold}</button>;
      }
    }
  }

  const stier = mappe ? mappe.split('/').map((_, i, a) => a.slice(0, i + 1).join('/')) : [];

  return (
    <div className={`card sf${over === mappe && kanUploade(mappe) ? ' over' : ''}`} style={{ padding: 0 }}
      onDragOver={(e) => traekOver(e, mappe)}
      onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver(null); }}
      onDrop={(e) => slip(e, mappe)}
      onContextMenu={(e) => aabnMenu(e, null)}>
      <div className="sf-bar">
        {mappe
          ? <MappeLink className="btn ikon" sti={foraelder(mappe)} aria-label="Op til overordnet mappe" title="Op til overordnet mappe"><ArrowUp size={18} aria-hidden /></MappeLink>
          : <span className="btn ikon" aria-hidden style={{ opacity: .35, cursor: 'default' }}><ArrowUp size={18} /></span>}
        <nav aria-label="Mappesti" className="sf-sti">
          <ol>
            <li><MappeLink sti="" aria-current={!mappe ? 'page' : undefined}>Sagsmappe</MappeLink></li>
            {stier.map((s) => (
              <li key={s}><CaretRight size={12} aria-hidden className="muted" />
                <MappeLink sti={s} aria-current={s === mappe ? 'page' : undefined}
                  onDragOver={(e) => traekOver(e, s)} onDrop={(e) => slip(e, s)}>{sidsteDel(s)}</MappeLink>
              </li>
            ))}
          </ol>
        </nav>
        <span aria-live="polite" className={`sf-status ${fejl ? 'err' : 'muted'}`}>{status}</span>
        {kanUploade(mappe) && (
          <button className="btn primary" onClick={() => vaelgFiler(mappe)} disabled={arbejder} title={`Uploader filer til ${sidsteDel(mappe)}. Du kan også trække filer ind.`}>
            <UploadSimple size={18} aria-hidden />Upload filer
          </button>
        )}
        <button className="btn" onClick={() => setUdgiv('')} disabled={arbejder} title="Lås dokumenter som en fast udgave, som den uafhængige kontrollant kan kommentere">
          <SealCheck size={18} aria-hidden />Udgiv til kontrol
        </button>
        <button className="btn" onClick={zip} disabled={arbejder} title="Henter hele sagens mappestruktur med Word-dokumenter, dokumentliste og uploadede filer">
          <DownloadSimple size={18} aria-hidden />Hent sagen (ZIP)
        </button>
      </div>

      {elementer.length > 0 && <div className="sf-hoved" aria-hidden>
        <span>Navn</span><span>Status</span><span className="sf-bred">Ændret</span><span className="sf-bred">Størrelse</span><span />
      </div>}

      <ul className="sf-liste" aria-label={mappe ? `Indhold af ${sidsteDel(mappe)}` : 'Sagens mapper'}>
        {elementer.map((el) => (
          <li key={el.id}
            className={`sf-raekke${el.type === 'mappe' && over === el.sti ? ' over' : ''}`}
            draggable={el.type === 'fil' && omdoeb !== el.id}
            onDragStart={el.type === 'fil' ? (e) => { e.dataTransfer.setData(INTERN, `${el.f.mappe}\n${el.f.navn}`); e.dataTransfer.effectAllowed = 'move'; } : undefined}
            onDragOver={el.type === 'mappe' ? (e) => traekOver(e, el.sti) : undefined}
            onDrop={el.type === 'mappe' ? (e) => slip(e, el.sti) : undefined}
            onContextMenu={(e) => aabnMenu(e, el)}
            onKeyDown={(e) => { if (e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10')) aabnMenu(e, el, e.currentTarget as HTMLElement); }}>
            {primaer(el)}
            <span className="sf-celle sf-tilstand muted num">{statusTekst(el)}</span>
            <span className="sf-celle sf-bred muted num">{el.type === 'fil' ? aendretDato(el.f.aendret) : el.type === 'dok' || el.type === 'udgivet' ? aendretDato(el.v?.oprettet) : ''}</span>
            <span className="sf-celle sf-bred muted num" style={{ textAlign: 'right' }}>{el.type === 'fil' ? stoerrelse(el.f.stoerrelse) : ''}</span>
            <button className="btn ikon sf-mere" aria-label={`Handlinger for ${navn(el)}`} aria-haspopup="menu"
              onClick={(e) => aabnMenu(e, el, e.currentTarget)}><DotsThree size={20} weight="bold" aria-hidden /></button>
          </li>
        ))}
      </ul>

      {!elementer.length && (
        <div className="sf-tom">
          {mappe === AFLEVERING
            ? <p className="muted">Ingen udgivne revisioner endnu. Når et dokument udgives med en revision, lægges det her og i ZIP-filens X1 - Aflevering.</p>
            : <>
              <UploadSimple size={28} aria-hidden className="muted" />
              <p className="muted">Mappen er tom. Træk filer eller hele mapper hertil, eller vælg Upload filer.</p>
            </>}
        </div>
      )}
      {mappe === AFLEVERING && elementer.length > 0 && (
        <p className="muted sf-note">Udgivne revisioner samles her automatisk. Mappen kan ikke redigeres.</p>
      )}
      {over && kanUploade(over) && (
        <div className="sf-slip" aria-hidden>Slip for at lægge filerne i {sidsteDel(over)}</div>
      )}

      <input ref={filInput} type="file" multiple hidden aria-label="Vælg filer til upload"
        onChange={(e) => { upload(uploadMaal.current, Array.from(e.target.files ?? [])); e.target.value = ''; }} />

      {menu && (
        <div className="sf-menu" role="menu" style={{ left: menu.x, top: menu.y }}
          onPointerDown={(e) => e.stopPropagation()} onContextMenu={(e) => e.preventDefault()}
          onKeyDown={(e) => {
            if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
            e.preventDefault();
            const knapper = Array.from(e.currentTarget.querySelectorAll('button'));
            const i = knapper.indexOf(document.activeElement as HTMLButtonElement);
            knapper[(i + (e.key === 'ArrowDown' ? 1 : -1) + knapper.length) % knapper.length]?.focus();
          }}>
          {handlinger(menu.el).map((h) => (
            <button key={h.label} role="menuitem" className={h.farlig ? 'err' : undefined} disabled={arbejder}
              onClick={() => { setMenu(null); h.run(); }}>
              <span aria-hidden>{h.ikon}</span>{h.label}
            </button>
          ))}
        </div>
      )}

      {sletter && <Toast tekst={`${sletter.navn} slettet`} fortryd={() => { fortrudt.current = true; }} onLuk={sletFaerdig} />}
      <UdgivDialog sagId={sag.id} aaben={udgiv !== null} kandidater={kand} kontrollant={kontrol.kontrollant} status={kontrol.status}
        onLuk={() => { setUdgiv(null); opdater(); }} />

      <dialog ref={dialogRef} className={`sf-dialog${dialog?.type === 'vis' ? ' stor' : ''}`} onClose={() => setDialog(null)}
        onClick={(e) => { if (e.target === e.currentTarget) setDialog(null); }}>
        {dialog?.type === 'vis' && (
          <>
            <header>
              <strong className="sf-navn">{dialog.f.navn}</strong>
              <button className="btn" onClick={() => hentUpload(dialog.f)}><DownloadSimple size={18} aria-hidden />Hent</button>
              <button className="btn ikon" onClick={() => setDialog(null)} aria-label="Luk forhåndsvisning"><X size={18} aria-hidden /></button>
            </header>
            {forhaandsvisning(dialog.f.navn) === 'pdf'
              ? <iframe src={dialog.url} title={`Forhåndsvisning af ${dialog.f.navn}`} />
              // eslint-disable-next-line @next/next/no-img-element
              : <div className="sf-billede"><img src={dialog.url} alt={dialog.f.navn} /></div>}
          </>
        )}
        {dialog?.type === 'flyt' && (
          <form method="dialog" onSubmit={() => flyt(dialog.f, flytMaal)}>
            <h2>Flyt {dialog.f.navn}</h2>
            <label className="f"><span>Til mappe</span>
              <select value={flytMaal} onChange={(e) => setFlytMaal(e.target.value)} autoFocus>
                {ALLE_MAPPER.filter(kanUploade).map((m) => <option key={m} value={m}>{m.replace('/', ' › ')}</option>)}
              </select>
            </label>
            <div className="sf-knapper">
              <button type="button" className="btn" onClick={() => setDialog(null)}>Fortryd</button>
              <button type="submit" className="btn primary" disabled={flytMaal === dialog.f.mappe}>Flyt</button>
            </div>
          </form>
        )}
      </dialog>
    </div>
  );
}

/** Omdøbning direkte i rækken som i Stifinder: Enter gemmer, Escape fortryder. Endelsen er ikke markeret. */
function Omdoeb({ f, gem }: { f: Upload; gem: (navn: string | null) => void }) {
  const ref = useRef<HTMLInputElement>(null);
  const [fejl, setFejl] = useState('');
  const faerdig = useRef(false);
  useEffect(() => {
    const i = ref.current!;
    i.focus();
    const prik = f.navn.lastIndexOf('.');
    i.setSelectionRange(0, prik > 0 ? prik : f.navn.length);
  }, [f.navn]);
  const afslut = () => {
    if (faerdig.current || !ref.current) return;
    const n = ref.current.value.trim();
    if (/[\\/:*?"<>|]/.test(n)) { setFejl('Navnet må ikke indeholde \\ / : * ? " < > |'); return; }
    faerdig.current = true;
    gem(n && n !== f.navn ? n : null);
  };
  return (
    <span className="sf-aabn sf-omdoeb">
      <span className="sf-ikon"><FilIkon navn={f.navn} /></span>
      <input ref={ref} defaultValue={f.navn} aria-label={`Nyt navn til ${f.navn}`} aria-invalid={!!fejl} aria-describedby={fejl ? 'omdoeb-fejl' : undefined}
        onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); afslut(); } if (e.key === 'Escape') { e.stopPropagation(); faerdig.current = true; gem(null); } }}
        onBlur={afslut} />
      {fejl && <span id="omdoeb-fejl" className="err hint">{fejl}</span>}
    </span>
  );
}
