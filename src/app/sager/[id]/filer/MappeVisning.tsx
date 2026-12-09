'use client';

import Link from 'next/link';
import { useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import JSZip from 'jszip';
import { supabaseBrowser } from '@/lib/supabase/client';
import { findDokument, skabelonSti } from '@/lib/dokumenter';
import { MAPPER, filnavn, uploadSti } from '@/lib/mappestruktur';
import { feltvaerdier, type Sag } from '@/lib/sag';
import { udfyldFelter } from '@/lib/felter';

export type Version = { kode: string; version: number; sti: string; kilde: string; revision: string | null; revisionsdato: string | null };
export type Upload = { mappe: string; navn: string; stoerrelse: number };

const kb = new Intl.NumberFormat('da-DK', { maximumFractionDigits: 0 });
const str = (b: number) => (b > 1e6 ? `${kb.format(b / 1e6)} MB` : `${kb.format(Math.max(1, b / 1e3))} kB`);

export function MappeVisning({ sag, versioner, uploads }: { sag: Sag; versioner: Version[]; uploads: Upload[] }) {
  const router = useRouter();
  const [status, setStatus] = useState('');
  const [arbejder, setArbejder] = useState(false);
  const [slet, setSlet] = useState<string | null>(null);
  const filvalg = useRef<HTMLInputElement>(null);
  const [maal, setMaal] = useState('');
  const sb = supabaseBrowser();

  const seneste = (kode: string) => versioner.find((v) => v.kode === kode);
  const udgivet = (kode: string) => versioner.find((v) => v.kode === kode && v.revision);
  const navnPaa = (kode: string) => (kode === 'A0' ? filnavn(sag.sagsnummer, 'A0', 'Dokumentfortegnelse') + '.xlsx'
    : filnavn(sag.sagsnummer, kode, findDokument(kode)!.titel) + '.docx');

  async function upload(filer: FileList | null) {
    if (!filer?.length) return;
    setArbejder(true); setStatus(`Uploader ${filer.length} fil(er)…`);
    for (const f of Array.from(filer)) {
      const { error } = await sb.storage.from('dokumenter').upload(uploadSti(sag.id, maal, f.name), f, { upsert: true });
      if (error) { setStatus(`${f.name} kunne ikke uploades. Tjek forbindelsen og prøv igen.`); setArbejder(false); return; }
    }
    setArbejder(false); setStatus('Upload færdig'); router.refresh();
  }

  async function sletFil(u: Upload) {
    const { error } = await sb.storage.from('dokumenter').remove([uploadSti(sag.id, u.mappe, u.navn)]);
    setSlet(null); setStatus(error ? 'Filen kunne ikke slettes.' : `${u.navn} slettet`); router.refresh();
  }

  async function hentFil(u: Upload) {
    const { data } = await sb.storage.from('dokumenter').createSignedUrl(uploadSti(sag.id, u.mappe, u.navn), 60, { download: true });
    if (data) location.href = data.signedUrl;
  }

  /** Word-filen med opdaterede stamdata. Ikke startede dokumenter tages fra skabelonen. */
  async function dokument(kode: string, v?: Version) {
    let buf: ArrayBuffer;
    if (v) {
      const { data, error } = await sb.storage.from('dokumenter').download(v.sti);
      if (error || !data) throw new Error(kode);
      buf = await data.arrayBuffer();
    } else {
      buf = await (await fetch(skabelonSti(kode))).arrayBuffer();
    }
    const rev = udgivet(kode);
    return udfyldFelter(buf, feltvaerdier(sag, v?.revision ? v : rev ?? undefined));
  }

  async function hentZip() {
    setArbejder(true);
    try {
      const zip = new JSZip();
      const rod = zip.folder(`${sag.sagsnummer || 'Sag'} - ${sag.navn}`.replace(/[\\/:*?"<>|]/g, '-'))!;
      const afl = rod.folder('X1 - Aflevering')!;
      const a0 = await (await fetch(`/sager/${sag.id}/dokumentfortegnelse`)).arrayBuffer();
      for (const m of MAPPER) {
        const mappe = rod.folder(m.navn)!;
        for (const u of m.undermapper ?? []) mappe.folder(u);
        for (const kode of m.dokumenter) {
          setStatus(`Samler ${m.navn}…`);
          if (kode === 'A0') { mappe.file(navnPaa('A0'), a0); afl.folder(m.navn)!.file(navnPaa('A0'), a0); continue; }
          mappe.file(navnPaa(kode), await dokument(kode, seneste(kode)));
          const u = udgivet(kode);
          if (u) afl.folder(m.navn)!.file(navnPaa(kode), await dokument(kode, u));
        }
      }
      for (const u of uploads) {
        setStatus(`Henter ${u.navn}…`);
        const { data } = await sb.storage.from('dokumenter').download(uploadSti(sag.id, u.mappe, u.navn));
        if (!data) continue;
        rod.file(`${u.mappe}/${u.navn}`, data);
        if (!u.mappe.startsWith('X1')) afl.file(`${u.mappe}/${u.navn}`, data);
      }
      setStatus('Pakker ZIP…');
      const blob = await zip.generateAsync({ type: 'blob', compression: 'DEFLATE' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob); a.download = `${sag.sagsnummer || 'Sag'} - ${sag.navn}.zip`; a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 10000);
      setStatus('Mappestrukturen er hentet');
    } catch {
      setStatus('Mappestrukturen kunne ikke samles. Prøv igen.');
    } finally { setArbejder(false); }
  }

  const raekke = { display: 'grid', gridTemplateColumns: 'minmax(0,1fr) auto auto', gap: 12, alignItems: 'center', padding: '6px 4px 6px 28px', borderTop: '1px solid var(--line)' } as const;

  const filer = (mappe: string) => uploads.filter((u) => u.mappe === mappe).map((u) => (
    <div key={`${mappe}/${u.navn}`} style={raekke}>
      <span style={{ overflowWrap: 'anywhere' }}>{u.navn}</span>
      <span className="muted num">{str(u.stoerrelse)}</span>
      <span style={{ display: 'flex', gap: 4 }}>
        <button className="btn" onClick={() => hentFil(u)} title={`Henter ${u.navn}`}>Hent</button>
        {slet === `${mappe}/${u.navn}` ? (
          <><button className="btn" style={{ color: 'var(--err)' }} onClick={() => sletFil(u)}>Bekræft sletning</button>
            <button className="btn" onClick={() => setSlet(null)}>Fortryd</button></>
        ) : <button className="btn" onClick={() => setSlet(`${mappe}/${u.navn}`)} title={`Sletter ${u.navn} fra mappen`}>Slet</button>}
      </span>
    </div>
  ));

  const uploadKnap = (mappe: string) => (
    <button className="btn" disabled={arbejder} onClick={() => { setMaal(mappe); filvalg.current?.click(); }}
      title={`Uploader filer til ${mappe}`}>Upload fil</button>
  );

  return (
    <div style={{ display: 'grid', gap: 16 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
        <h1 style={{ flex: 1 }}>Mapper og filer</h1>
        <span aria-live="polite" className={status.includes('kunne ikke') ? 'err' : 'muted'}>{status}</span>
        <button className="btn primary" onClick={hentZip} disabled={arbejder} style={{ borderColor: 'var(--line)' }}
          title="Henter hele sagens mappestruktur med Word-dokumenter, dokumentliste og uploadede filer">Hent mappestruktur (ZIP)</button>
      </div>
      <p className="muted" style={{ margin: 0 }}>
        Dokumenterne ligger automatisk i deres mappe med opdaterede stamdata. Udgivne revisioner kopieres til X1 - Aflevering.
      </p>
      <input ref={filvalg} type="file" multiple hidden onChange={(e) => { upload(e.target.files); e.target.value = ''; }} />

      <div className="card" style={{ padding: 0 }}>
        {MAPPER.map((m) => (
          <section key={m.navn} style={{ padding: '10px 14px', borderTop: '1px solid var(--line)' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <strong style={{ flex: 1, fontWeight: 600 }}>{m.navn}</strong>
              {m.navn !== 'X1 - Aflevering' && uploadKnap(m.navn)}
            </div>
            {m.dokumenter.map((kode) => {
              const v = seneste(kode), u = udgivet(kode);
              return (
                <div key={kode} style={raekke}>
                  <span style={{ overflowWrap: 'anywhere' }}>{navnPaa(kode)}</span>
                  <span className="muted num">
                    {kode === 'A0' ? 'Genereres automatisk' : v ? `${v.kilde === 'ai' ? 'AI-udkast · ' : ''}Version ${v.version}${u ? ` · Rev. ${u.revision}` : ''}` : 'Ikke startet'}
                  </span>
                  {kode === 'A0'
                    ? <a className="btn" href={`/sager/${sag.id}/dokumentfortegnelse`} title="Henter dokumentfortegnelsen">Hent</a>
                    : <Link className="btn" href={`/sager/${sag.id}/${encodeURIComponent(kode)}`} title={`Åbner ${kode} i editoren`}>Åbn</Link>}
                </div>
              );
            })}
            {m.navn === 'X1 - Aflevering' && (
              <div style={{ ...raekke, gridTemplateColumns: '1fr' }}>
                <span className="muted">
                  {versioner.some((v) => v.revision) ? `${new Set(versioner.filter((v) => v.revision).map((v) => v.kode)).size} udgivne dokumenter samles her i ZIP-filen` : 'Ingen udgivne revisioner endnu'}
                </span>
              </div>
            )}
            {filer(m.navn)}
            {(m.undermapper ?? []).map((u) => {
              const sti = `${m.navn}/${u}`;
              return (
                <div key={sti}>
                  <div style={{ ...raekke, gridTemplateColumns: '1fr auto' }}>
                    <span style={{ fontWeight: 500 }}>{u}</span>{uploadKnap(sti)}
                  </div>
                  {filer(sti)}
                </div>
              );
            })}
          </section>
        ))}
      </div>
    </div>
  );
}
