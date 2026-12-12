'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { supabaseBrowser } from '@/lib/supabase/client';
import { hentBr18Nu, indekser, omdoeb, opretKilde, slet } from './actions';

type Kilde = { id: string; norm: string; kategori: string | null; titel: string | null; sti: string | null; sider: number | null; status: string; fejl: string | null; indekseret: string | null };
type Br18 = { opdateret: string | null; kilder: number; status: { version?: { forrige?: string | null }; faerdig?: boolean; mangler?: number; fejl?: string[] } | null };

const dato = new Intl.DateTimeFormat('da-DK', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
const STATUS: Record<string, string> = { venter: 'Venter', indekserer: 'Indekserer…', klar: 'Klar', fejl: 'Fejl' };

const FILTYPER = '.pdf,.docx,.txt,.md';
const understoettet = (n: string) => /\.(pdf|docx|txt|md|markdown)$/i.test(n);

export function Vidensbase({ kilder, br18, kategorier, semantisk }: { kilder: Kilde[]; br18: Br18; kategorier: string[]; semantisk: boolean }) {
  const router = useRouter();
  const sb = supabaseBrowser();
  const [status, setStatus] = useState('');
  const [arbejder, start] = useTransition();
  const [ret, setRet] = useState<string | null>(null);
  const [bekraeft, setBekraeft] = useState<string | null>(null);
  const [kategori, setKategori] = useState(kategorier[0]);
  const [filter, setFilter] = useState('');
  const synlige = filter ? kilder.filter((k) => `${k.norm} ${k.titel} ${k.kategori}`.toLowerCase().includes(filter.toLowerCase())) : kilder;

  async function upload(filer: FileList | null) {
    const alle = Array.from(filer ?? []);
    const liste = alle.filter((f) => understoettet(f.name));
    const sprunget = alle.length - liste.length;
    if (!liste.length) { setStatus('Vælg PDF, Word (.docx) eller tekstfiler (.txt, .md).'); return; }
    let fejl = 0;
    for (const [i, f] of liste.entries()) {
      const nr = `${i + 1} af ${liste.length}`;
      setStatus(`Uploader ${f.name} (${nr})…`);
      const k = await opretKilde(f.name, kategori);
      if (!k.id || !k.sti) { setStatus(k.fejl ?? 'Fejl'); return; }
      const { error } = await sb.storage.from('viden').upload(k.sti, f, { contentType: f.type || 'application/octet-stream', upsert: true });
      if (error) { setStatus(`${f.name} kunne ikke uploades: ${error.message}`); await slet(k.id); return; }
      setStatus(`Læser og indekserer ${f.name} (${nr}). Store dokumenter kan tage et minut…`);
      const r = await indekser(k.id);
      if ('fejl' in r && r.fejl) fejl++;
      router.refresh();
    }
    setStatus(`${liste.length - fejl} af ${liste.length} fil(er) indekseret.${fejl ? ' Se fejl i listen.' : ''}${sprunget ? ` ${sprunget} fil(er) sprunget over (ikke PDF, Word eller tekst).` : ''}`);
  }

  return (
    <div style={{ display: 'grid', gap: 24 }}>
      <section className="card" style={{ display: 'grid', gap: 12 }}>
        <h2 style={{ margin: 0 }}>Eget materiale</h2>
        <div style={{ display: 'grid', gridTemplateColumns: '220px 1fr', gap: 10, alignItems: 'end' }}>
          <label className="f"><span>Kategori</span>
            <select value={kategori} onChange={(e) => setKategori(e.target.value)} disabled={arbejder}>
              {kategorier.map((k) => <option key={k}>{k}</option>)}
            </select>
          </label>
          <label className="f">
            <span>Upload PDF, Word eller tekst (flere ad gangen). For normer læses betegnelsen fra forsiden; navnet kan rettes bagefter.</span>
            <input type="file" accept={FILTYPER} multiple disabled={arbejder}
              onChange={(e) => { const f = e.target.files; start(() => upload(f)); e.target.value = ''; }} />
          </label>
        </div>
        {!semantisk && <p className="muted" style={{ margin: 0 }}>Søgning på betydning er slået fra, fordi VOYAGE_API_KEY ikke er sat. Agenten søger kun på ord indtil da.</p>}
        <p aria-live="polite" className="muted" style={{ margin: 0, minHeight: 20 }}>{status}</p>
        {kilder.length > 8 && <input type="search" placeholder="Filtrér listen…" aria-label="Filtrér materialet" value={filter} onChange={(e) => setFilter(e.target.value)} />}
        {kilder.length === 0 ? <p className="muted" style={{ margin: 0 }}>Intet materiale endnu.</p> : (
          <ul style={{ listStyle: 'none', margin: 0, padding: 0, borderTop: '1px solid var(--line)' }}>
            {synlige.map((k) => (
              <li key={k.id} style={{ display: 'grid', gridTemplateColumns: '1fr auto auto', gap: 12, alignItems: 'center', padding: '10px 4px', borderBottom: '1px solid var(--line)' }}>
                {ret === k.id ? (
                  <form style={{ display: 'flex', gap: 6 }} action={(f) => start(async () => {
                    const r = await omdoeb(k.id, String(f.get('norm'))); setStatus(r.fejl ?? 'Navnet er gemt.'); setRet(null);
                  })}>
                    <input name="norm" defaultValue={k.norm} aria-label="Kildens navn" autoFocus style={{ flex: 1 }} />
                    <button className="btn primary" type="submit">Gem</button>
                    <button className="btn" type="button" onClick={() => setRet(null)}>Fortryd</button>
                  </form>
                ) : (
                  <span>
                    <strong style={{ fontWeight: 500 }}>{k.norm}</strong>
                    <span className="muted"> · {k.kategori ?? 'Andet'} · {k.titel}</span>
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
                    <button className="btn" onClick={() => setRet(k.id)} title="Ret kildens navn, som bruges i henvisninger">Ret navn</button>
                    {k.status !== 'klar' && <button className="btn" disabled={arbejder} onClick={() => start(async () => { const r = await indekser(k.id); setStatus('fejl' in r && r.fejl ? r.fejl : 'Indekseret.'); })}>Prøv igen</button>}
                    <button className="btn" onClick={() => setBekraeft(k.id)} title="Sletter filen og dens tekst fra vidensbasen">Slet</button>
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
