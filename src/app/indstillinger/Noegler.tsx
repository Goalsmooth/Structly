'use client';

import { useState, useTransition } from 'react';
import { opretNoegle, sletNoegle } from './actions';

type N = { id: string; navn: string; oprettet: string; sidst_brugt: string | null };
const dato = new Intl.DateTimeFormat('da-DK', { day: 'numeric', month: 'short', year: 'numeric' });

export function Noegler({ noegler, mcpUrl }: { noegler: N[]; mcpUrl: string }) {
  const [ny, setNy] = useState<string | null>(null);
  const [status, setStatus] = useState('');
  const [arbejder, start] = useTransition();
  const [bekraeft, setBekraeft] = useState<string | null>(null);

  const kopier = async (t: string) => { try { await navigator.clipboard.writeText(t); setStatus('Kopieret'); } catch { setStatus('Markér og kopiér teksten manuelt'); } };

  return (
    <div style={{ display: 'grid', gap: 16 }}>
      <form className="card" style={{ display: 'flex', gap: 10, alignItems: 'end' }}
        action={(f) => start(async () => { const r = await opretNoegle(String(f.get('navn'))); if (r.noegle) setNy(r.noegle); setStatus(r.fejl ?? ''); })}>
        <label className="f" style={{ flex: 1 }}><span>Navn på nøglen</span><input name="navn" placeholder="fx Claude på min computer…" /></label>
        <button className="btn primary" type="submit" disabled={arbejder} title="Opretter en ny adgangsnøgle til AI-agenten">Opret agentnøgle</button>
      </form>

      {ny && (
        <div className="card" style={{ display: 'grid', gap: 10, borderColor: 'var(--acc)' }}>
          <h2 style={{ margin: 0 }}>Din nye nøgle – vises kun én gang</h2>
          <code style={{ overflowWrap: 'anywhere', background: 'var(--bg)', padding: 8, borderRadius: 6 }}>{ny}</code>
          <p className="hint" style={{ margin: 0 }}>Forbindelse til Claude (custom connector eller MCP-klient):</p>
          <code style={{ overflowWrap: 'anywhere', background: 'var(--bg)', padding: 8, borderRadius: 6 }}>{`${mcpUrl}?key=${ny}`}</code>
          <div style={{ display: 'flex', gap: 8 }}>
            <button className="btn" type="button" onClick={() => kopier(`${mcpUrl}?key=${ny}`)} title="Kopierer adressen med nøglen">Kopiér forbindelsesadresse</button>
            <button className="btn" type="button" onClick={() => setNy(null)}>Skjul</button>
          </div>
        </div>
      )}
      <p aria-live="polite" className="muted" style={{ margin: 0, minHeight: 20 }}>{status}</p>

      {noegler.length === 0 ? <p className="muted">Ingen nøgler endnu.</p> : (
        <ul style={{ listStyle: 'none', margin: 0, padding: 0, borderTop: '1px solid var(--line)' }}>
          {noegler.map((n) => (
            <li key={n.id} style={{ display: 'grid', gridTemplateColumns: '1fr auto auto', gap: 12, alignItems: 'center', padding: '10px 4px', borderBottom: '1px solid var(--line)' }}>
              <span>{n.navn}</span>
              <span className="muted num">Oprettet {dato.format(new Date(n.oprettet))}{n.sidst_brugt ? ` · brugt ${dato.format(new Date(n.sidst_brugt))}` : ''}</span>
              {bekraeft === n.id ? (
                <span style={{ display: 'flex', gap: 6 }}>
                  <button className="btn" style={{ color: 'var(--err)' }} onClick={() => start(async () => { await sletNoegle(n.id); setBekraeft(null); })}>Bekræft sletning</button>
                  <button className="btn" onClick={() => setBekraeft(null)}>Fortryd</button>
                </span>
              ) : (
                <button className="btn" onClick={() => setBekraeft(n.id)} title="Sletter nøglen, så agenten mister adgang">Slet nøgle</button>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
