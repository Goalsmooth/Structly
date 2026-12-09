'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { DocEditor, type DocEditorApi } from '@/components/DocEditor';
import { supabaseBrowser } from '@/lib/supabase/client';
import { feltvaerdier, type Sag } from '@/lib/sag';

type Props = { sag: Sag; kode: string; titel: string; seneste: { version: number; sti: string } | null; bruger: string };

export function EditorSide({ sag, kode, titel, seneste, bruger }: Props) {
  const api = useRef<DocEditorApi>(null);
  const [kilde, setKilde] = useState<Blob | null>(null);
  const [version, setVersion] = useState(seneste?.version ?? 0);
  const [status, setStatus] = useState('Indlæser dokument…');
  const [klar, setKlar] = useState(false);
  const [aendret, setAendret] = useState(false);
  const [arbejder, setArbejder] = useState(false);
  const fletter = useRef(false);
  const filnavn = `${sag.sagsnummer || 'sag'}_C05_${kode} ${titel}_N01`;

  useEffect(() => {
    (async () => {
      if (seneste) {
        const { data, error } = await supabaseBrowser().storage.from('dokumenter').download(seneste.sti);
        if (error || !data) return setStatus('Dokumentet kunne ikke hentes. Genindlæs siden.');
        setKilde(data);
      } else {
        const r = await fetch(`/templates/${kode}.docx`);
        if (!r.ok) return setStatus('Skabelonen kunne ikke hentes. Genindlæs siden.');
        setKilde(await r.blob());
      }
    })();
  }, [kode, seneste]);

  useEffect(() => {
    if (!aendret) return;
    const advar = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', advar);
    return () => window.removeEventListener('beforeunload', advar);
  }, [aendret]);

  async function paaKlar() {
    fletter.current = true;
    await api.current?.setFields(feltvaerdier(sag));
    await new Promise((r) => setTimeout(r, 300)); // lad editorens opdateringer fra fletningen falde til ro
    fletter.current = false;
    setKlar(true);
    setAendret(false);
    setStatus(version ? `Version ${version}` : 'Ny fra skabelon – ikke gemt');
  }

  async function gem() {
    if (!api.current) return;
    setArbejder(true); setStatus('Gemmer…');
    try {
      const blob = await api.current.exportDocx();
      const ny = version + 1;
      const sti = `${sag.id}/${kode}/v${ny}.docx`;
      const sb = supabaseBrowser();
      const up = await sb.storage.from('dokumenter').upload(sti, blob, { contentType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' });
      if (up.error) throw up.error;
      const ins = await sb.from('dokumentversioner').insert({ sag_id: sag.id, kode, version: ny, sti });
      if (ins.error) throw ins.error;
      setVersion(ny); setAendret(false); setStatus(`Gemt som version ${ny}`);
    } catch {
      setStatus('Kunne ikke gemme. Tjek forbindelsen og prøv igen.');
    } finally { setArbejder(false); }
  }

  async function hentWord() {
    if (!api.current) return;
    const blob = await api.current.exportDocx();
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = `${filnavn}.docx`; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  }

  return (
    <div style={{ display: 'grid', gridTemplateRows: 'auto 1fr', height: '100vh' }}>
      <header className="top">
        <Link href={`/sager/${sag.id}`} className="btn" title="Tilbage til sagens oversigt">← {sag.navn}</Link>
        <strong className="num">{kode}</strong><span>{titel}</span>
        <span className="grow" />
        <span aria-live="polite" className={status.startsWith('Kunne') || status.includes('kunne ikke') ? 'err' : 'muted'}>
          {aendret ? 'Ikke gemte ændringer' : status}
        </span>
        <button className="btn" onClick={hentWord} disabled={!klar} title="Gemmer dokumentet som Word-fil på din computer">Hent som Word</button>
        <button className="btn primary" onClick={gem} disabled={!klar || arbejder} title="Gemmer en ny låst version på sagen">
          {arbejder ? 'Gemmer…' : 'Gem version'}
        </button>
      </header>
      {kilde && (
        <DocEditor ref={api} source={kilde} fileName={`${filnavn}.docx`} userName={bruger}
          onReady={paaKlar} onChange={() => { if (!fletter.current && klar) setAendret(true); }} onError={setStatus} />
      )}
    </div>
  );
}
