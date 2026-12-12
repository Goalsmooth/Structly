'use client';

// Tjek af en PDF i browseren: filen beregnes til et SHA-256-fingeraftryk lokalt og sendes ikke nogen steder hen.
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { kodeForFil } from './actions';
import { renKode, visKode } from '@/lib/underskrift-felles';

export async function fingeraftryk(fil: File) {
  const h = await crypto.subtle.digest('SHA-256', await fil.arrayBuffer());
  return [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** Forsiden af /verificer: skriv kontrolkoden, eller vælg PDF'en. */
export function Opslag() {
  const router = useRouter();
  const [kode, setKode] = useState('');
  const [besked, setBesked] = useState<string | null>(null);
  const [arbejder, setArbejder] = useState(false);

  async function fil(f: File | undefined) {
    if (!f) return;
    setArbejder(true); setBesked(null);
    const k = await kodeForFil(await fingeraftryk(f)).catch(() => null);
    setArbejder(false);
    if (k) router.push(`/verificer/${visKode(k)}?fil=ok`);
    else setBesked('Filen passer ikke med nogen underskrift i Structly. Den er enten ændret efter underskriften, eller den er ikke underskrevet i Structly.');
  }

  return (
    <div className="off-boks vf-opslag">
      <form onSubmit={(e) => { e.preventDefault(); if (renKode(kode)) router.push(`/verificer/${visKode(renKode(kode))}`); }}>
        <label className="off-felt">
          <span>Kontrolkode (står nederst på underskriftssiden)</span>
          <span className="vf-raekke">
            <input value={kode} onChange={(e) => setKode(e.target.value)} placeholder="Fx 7KQ4-M2XD-9P" autoComplete="off" spellCheck={false} />
            <button className="off-knap primaer" type="submit" disabled={!renKode(kode)}>Vis underskrifter</button>
          </span>
        </label>
      </form>
      <p className="vf-eller">eller</p>
      <label className="off-knap vf-fil">
        {arbejder ? 'Tjekker filen…' : 'Vælg den underskrevne PDF'}
        <input type="file" accept="application/pdf,.pdf" onChange={(e) => fil(e.target.files?.[0])} hidden />
      </label>
      {besked && <p className="off-fejl" role="alert">{besked}</p>}
    </div>
  );
}

/** På siden for en kontrolkode: passer filen med en af underskrifterne? */
export function FilTjek({ aftryk, start }: { aftryk: { sha256: string; navn: string }[]; start: 'ok' | null }) {
  const [svar, setSvar] = useState<{ ok: boolean; tekst: string } | null>(
    start === 'ok' ? { ok: true, tekst: 'Filen er uændret, siden den blev underskrevet.' } : null,
  );
  async function fil(f: File | undefined) {
    if (!f) return;
    const h = await fingeraftryk(f);
    const i = aftryk.findIndex((a) => a.sha256 === h);
    setSvar(i < 0
      ? { ok: false, tekst: 'Filen passer ikke. Den er ændret efter underskriften, eller det er en anden fil.' }
      : { ok: true, tekst: i === aftryk.length - 1
        ? 'Filen er uændret og bærer alle underskrifterne herover.'
        : `Filen er uændret, men den er fra før de seneste underskrifter. Den bærer underskrifterne til og med ${aftryk[i].navn}.` });
  }
  return (
    <div className="vf-tjek">
      <label className="off-knap">
        Tjek en PDF mod underskrifterne
        <input type="file" accept="application/pdf,.pdf" onChange={(e) => fil(e.target.files?.[0])} hidden />
      </label>
      <span className="vf-note">Filen bliver i din browser og sendes ikke til Structly.</span>
      {svar && <p className={svar.ok ? 'vf-ok' : 'off-fejl'} role="status">{svar.tekst}</p>}
    </div>
  );
}
