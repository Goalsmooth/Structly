'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { supabaseBrowser } from '@/lib/supabase/client';
import { hentBr18Nu, indekser, omdoeb, opretKilde, slet } from './actions';

type Kilde = { id: string; norm: string; titel: string | null; sti: string | null; sider: number | null; status: string; fejl: string | null; indekseret: string | null };
type Br18 = { opdateret: string | null; kilder: number; status: { version?: { forrige?: string | null }; faerdig?: boolean; mangler?: number; fejl?: string[] } | null };

const dato = new Intl.DateTimeFormat('da-DK', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
const STATUS: Record<string, string> = { venter: 'Venter', indekserer: 'Indekserer…', klar: 'Klar', fejl: 'Fejl' };

export function Vidensbase({ kilder, br18 }: { kilder: Kilde[]; br18: Br18 }) {
  const router = useRouter();
  const sb = supabaseBrowser();
  const [status, setStatus] = useState('');
  const [arbejder, start] = useTransition();
  const [ret, setRet] = useState<string | null>(null);
  const [bekraeft, setBekraeft] = useState<string | null>(null);

  async function upload(filer: FileList | null) {
    const liste = Array.from(filer ?? []).filter((f) => /\.pdf$/i.test(f.name));
    if (!liste.length) { setStatus('Vælg en eller flere PDF-filer.'); return; }
    for (const [i, f] of liste.entries()) {
      const nr = `${i + 1} af ${liste.length}`;
      setStatus(`Uploader ${f.name} (${nr})…`);
      const k = await opretKilde(f.name);
      if (!k.id || !k.sti) { setStatus(k.fejl ?? 'Fejl'); return; }
      const { error } = await sb.storage.from('viden').upload(k.sti, f, { contentType: 'application/pdf', upsert: true });
      if (error) { setStatus(`${f.name} kunne ikke uploades: ${error.message}`); await slet(k.id); return; }
      setStatus(`Læser og indekserer ${f.name} (${nr}). Store normer kan tage et minut…`);
      const r = await indekser(k.id);
      if ('fejl' in r && r.fejl) setStatus(`${f.name}: ${r.fejl}`);
      router.refresh();
    }
    setStatus(`${liste.length} fil(er) indekseret.`);
  }

  return (
    <div style={{ display: 'grid', gap: 24 }}>
      <section className="card" style={{ display: 'grid', gap: 12 }}>
        <h2 style={{ margin: 0 }}>Eurocodes og egne normer</h2>
        <label className="f">
          <span>Upload PDF&apos;er (flere ad gangen). Normens betegnelse læses fra forsiden og kan rettes bagefter.</span>
          <input type="file" accept="application/pdf,.pdf" multiple disabled={arbejder}
            onChange={(e) => { const f = e.target.files; start(() => upload(f)); e.target.value = ''; }} />
        </label>
        <p aria-live="polite" className="muted" style={{ margin: 0, minHeight: 20 }}>{status}</p>
        {kilder.length === 0 ? <p className="muted" style={{ margin: 0 }}>Ingen normer endnu.</p> : (
          <ul style={{ listStyle: 'none', margin: 0, padding: 0, borderTop: '1px solid var(--line)' }}>
            {kilder.map((k) => (
              <li key={k.id} style={{ display: 'grid', gridTemplateColumns: '1fr auto auto', gap: 12, alignItems: 'center', padding: '10px 4px', borderBottom: '1px solid var(--line)' }}>
                {ret === k.id ? (
                  <form style={{ display: 'flex', gap: 6 }} action={(f) => start(async () => {
                    const r = await omdoeb(k.id, String(f.get('norm'))); setStatus(r.fejl ?? 'Navnet er gemt.'); setRet(null);
                  })}>
                    <input name="norm" defaultValue={k.norm} aria-label="Normens betegnelse" autoFocus style={{ flex: 1 }} />
                    <button className="btn primary" type="submit">Gem</button>
                    <button className="btn" type="button" onClick={() => setRet(null)}>Fortryd</button>
                  </form>
                ) : (
                  <span>
                    <strong style={{ fontWeight: 500 }}>{k.norm}</strong>
                    <span className="muted"> · {k.titel}</span>
                    {k.fejl && <span className="err" style={{ display: 'block' }}>{k.fejl}</span>}
                  </span>
                )}
                <span className="muted num">{STATUS[k.status] ?? k.status}{k.sider ? ` · ${k.sider} sider` : ''}</span>
                {bekraeft === k.id ? (
                  <span style={{ display: 'flex', gap: 6 }}>
                    <button className="btn" style={{ color: 'var(--err)' }} onClick={() => start(async () => { await slet(k.id); setBekraeft(null); })}>Bekræft sletning</button>
                    <button className="btn" onClick={() => setBekraeft(null)}>Fortryd</button>
                  </span>
                ) : (
                  <span style={{ display: 'flex', gap: 6 }}>
                    <button className="btn" onClick={() => setRet(k.id)} title="Ret normens betegnelse, som bruges i henvisninger">Ret navn</button>
                    {k.status !== 'klar' && <button className="btn" disabled={arbejder} onClick={() => start(async () => { const r = await indekser(k.id); setStatus('fejl' in r && r.fejl ? r.fejl : 'Indekseret.'); })}>Prøv igen</button>}
                    <button className="btn" onClick={() => setBekraeft(k.id)} title="Sletter PDF'en og dens tekst fra vidensbasen">Slet</button>
                  </span>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="card" style={{ display: 'grid', gap: 10 }}>
        <h2 style={{ margin: 0 }}>BR18 (bygningsreglementet.dk)</h2>
        <p style={{ margin: 0 }}>
          {br18.opdateret ? <>Senest hentet {dato.format(new Date(br18.opdateret))} · {br18.kilder} dokumenter
            {br18.status?.version?.forrige ? <> · forrige udgave: BR18 ({br18.status.version.forrige})</> : null}</> : 'Ikke hentet endnu.'}
        </p>
        {br18.status?.mangler ? <p className="muted" style={{ margin: 0 }}>Ikke alt nåede at blive hentet. Klik igen for at fortsætte.</p> : null}
        {br18.status?.fejl?.length ? <p className="err" style={{ margin: 0 }}>{br18.status.fejl.join(' · ')}</p> : null}
        <div>
          <button className="btn primary" disabled={arbejder} title="Henter nye og ændrede sider fra bygningsreglementet.dk"
            onClick={() => start(async () => {
              setStatus('');
              const r = await hentBr18Nu();
              setStatus('fejl' in r && r.fejl ? `BR18: ${r.fejl}` : `BR18: ${'nye' in r ? r.nye : 0} nye eller ændrede dokumenter.`);
              router.refresh();
            })}>{arbejder ? 'Arbejder…' : 'Hent BR18 nu'}</button>
        </div>
      </section>
    </div>
  );
}
