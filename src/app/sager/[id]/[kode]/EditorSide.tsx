'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { DocEditor, type DocEditorApi } from '@/components/DocEditor';
import type { EditorOpsaetning } from '@/lib/editor-forbered';
import { feltvaerdier, type Sag } from '@/lib/sag';
import { naesteRevision } from '@/lib/revision';

type Rev = { revision: string | null; revisionsdato: string | null };
type Props = {
  sag: Sag; kode: string; titel: string; filnavn: string;
  opsaetning: Promise<EditorOpsaetning>; serverUrl: string;
  seneste: { version: number; sti: string; kilde: string; note: string | null } | null;
  udgivet: Rev | null;
};

const iDag = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

export function EditorSide({ sag, kode, titel, filnavn, seneste, udgivet, opsaetning, serverUrl }: Props) {
  const api = useRef<DocEditorApi>(null);
  const [version, setVersion] = useState(seneste?.version ?? 0);
  const [status, setStatus] = useState('Indlæser dokument…');
  const [klar, setKlar] = useState(false);
  const [aendret, setAendret] = useState(false);
  const [arbejder, setArbejder] = useState(false);
  const [rev, setRev] = useState<Rev | null>(udgivet);
  const [aiUdkast, setAiUdkast] = useState(seneste?.kilde === 'ai');

  const DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
  // Ved åbning fletter serveren stamdata ind (se lib/editor-forbered). Ved gem og hent flettes i browseren;
  // fletteren (JSZip) hentes først, når den skal bruges, så siden og editoren starter hurtigere.
  const flet = async (b: Blob, r: Rev | null) => {
    const { udfyldFelter } = await import('@/lib/felter');
    return new Blob([(await udfyldFelter(await b.arrayBuffer(), feltvaerdier(sag, r ?? undefined))) as Uint8Array<ArrayBuffer>], { type: DOCX });
  };

  useEffect(() => {
    if (!aendret) return;
    const advar = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', advar);
    return () => window.removeEventListener('beforeunload', advar);
  }, [aendret]);

  function paaKlar() {
    setKlar(true);
    void import('@/lib/felter'); void import('@/lib/supabase/client'); // klar til første gem
    setAendret(false);
    setStatus(version ? `Version ${version}` : 'Ny fra skabelon – ikke gemt');
  }

  async function gem(udgiv = false) {
    if (!api.current) return;
    // Revisionsnoten vises i dokumentets revisionshistorik i A0 Dokumentfortegnelse.
    const note = udgiv ? window.prompt(`Hvad er ændret i revision ${naesteRevision(rev?.revision)}? (valgfri, vises i A0)`, '') : null;
    if (udgiv && note === null) return;
    setArbejder(true); setStatus(udgiv ? 'Udgiver revision…' : 'Gemmer…');
    try {
      const nyRev: Rev | null = udgiv ? { revision: naesteRevision(rev?.revision), revisionsdato: iDag() } : null;
      const blob = await flet(await api.current.exportDocx(), nyRev ?? rev);
      const ny = version + 1;
      const sti = `${sag.id}/${kode}/v${ny}.docx`;
      const { supabaseBrowser } = await import('@/lib/supabase/client');
      const sb = supabaseBrowser();
      const up = await sb.storage.from('dokumenter').upload(sti, blob, { contentType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' });
      if (up.error) throw up.error;
      const ins = await sb.from('dokumentversioner').insert({ sag_id: sag.id, kode, version: ny, sti, ...(nyRev ?? {}), ...(note?.trim() ? { note: note.trim() } : {}) });
      if (ins.error) throw ins.error;
      if (nyRev) setRev(nyRev);
      setVersion(ny); setAendret(false); setAiUdkast(false);
      setStatus(nyRev ? `Revision ${nyRev.revision} udgivet (version ${ny})` : `Gemt som version ${ny}`);
    } catch {
      setStatus('Kunne ikke gemme. Tjek forbindelsen og prøv igen.');
    } finally { setArbejder(false); }
  }

  async function hentWord() {
    if (!api.current) return;
    const blob = await flet(await api.current.exportDocx(), rev);
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = `${filnavn}.docx`; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  }

  return (
    <div style={{ display: 'grid', gridTemplateRows: aiUdkast ? 'auto auto 1fr' : 'auto 1fr', height: '100vh' }}>
      <header className="top">
        <Link href={`/sager/${sag.id}`} className="btn" title="Tilbage til sagens oversigt">← {sag.navn}</Link>
        <strong className="num">{kode}</strong><span>{titel}</span>
        <span className="grow" />
        <span aria-live="polite" className={status.startsWith('Kunne') || status.includes('kunne ikke') ? 'err' : 'muted'}>
          {aendret ? 'Ikke gemte ændringer' : status}
        </span>
        <button className="btn" onClick={hentWord} disabled={!klar} title="Gemmer dokumentet som Word-fil på din computer">Hent som Word</button>
        <button className="btn" onClick={() => gem(true)} disabled={!klar || arbejder}
          title={`Gemmer og udgiver som revision ${naesteRevision(rev?.revision)} med dagens dato`}>Udgiv rev. {naesteRevision(rev?.revision)}</button>
        <button className="btn primary" onClick={() => gem()} disabled={!klar || arbejder} title="Gemmer en ny låst arbejdsversion på sagen">
          {arbejder ? 'Gemmer…' : 'Gem version'}
        </button>
      </header>
      {aiUdkast && (
        <div role="status" style={{ padding: '8px 20px', background: '#fff6e5', borderBottom: '1px solid #f0dcb0', fontSize: 13 }}>
          <strong>AI-udkast.</strong> {seneste?.note ?? 'Teksten er skrevet af AI-agenten.'} Gennemlæs og ret, og gem derefter en ny version.
        </div>
      )}
      <DocEditor ref={api} opsaetning={opsaetning} serverUrl={serverUrl}
        onReady={paaKlar} onChange={() => { if (klar) setAendret(true); }} onError={setStatus} />
    </div>
  );
}
