'use client';

import { useState, useTransition } from 'react';
import type { Sag } from '@/lib/sag';
import { ANVENDELSER, foreslaaEXC, foreslaaKK } from '@/lib/klassifikation';
import { gemStamdata } from '../actions';

export function Stamdata({ sag }: { sag: Sag }) {
  const [status, setStatus] = useState('');
  const [arbejder, start] = useTransition();
  const [cc, setCC] = useState(sag.cc ?? '');
  const [komp, setKomp] = useState(sag.kompleksitet ?? '');
  const [kk, setKK] = useState(sag.kk ?? '');
  const [exc, setEXC] = useState(sag.exc ?? '');
  const forslagKK = foreslaaKK(cc, komp);
  const forslagEXC = foreslaaEXC(kk || forslagKK);

  const submit = (f: FormData) => start(async () => {
    setStatus('Gemmer…');
    const r = await gemStamdata(sag.id, f);
    setStatus(r.fejl ?? 'Gemt');
  });

  const felt = (navn: keyof Sag, label: string, props: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <label className="f"><span>{label}</span><input name={navn} defaultValue={(sag[navn] as string | number | null) ?? ''} {...props} /></label>
  );
  const vaelg = (navn: string, label: string, valg: string[], value: string, set: (v: string) => void) => (
    <label className="f"><span>{label}</span>
      <select name={navn} value={value} onChange={(e) => set(e.target.value)}>
        <option value="">–</option>{valg.map((v) => <option key={v}>{v}</option>)}
      </select>
    </label>
  );

  return (
    <form action={submit} className="card" style={{ display: 'grid', gap: 12, position: 'sticky', top: 20 }}>
      <h2 style={{ margin: 0 }}>Stamdata</h2>
      <p className="hint" style={{ marginTop: -8 }}>Flettes ind i alle dokumenter, når de åbnes.</p>
      {felt('navn', 'Sagsnavn', { required: true })}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
        {felt('sagsnummer', 'Sagsnummer')}
        {felt('dato', 'Dato', { type: 'date' })}
      </div>
      {felt('adresse', 'Adresse')}
      {felt('matrikel', 'Matrikel')}

      <h2 style={{ margin: '8px 0 0' }}>Konstruktion</h2>
      <label className="f"><span>Bygningsanvendelse</span>
        <select name="anvendelse" defaultValue={sag.anvendelse ?? ''}>
          <option value="">–</option>{ANVENDELSER.map((a, i) => <option key={a} value={i + 1}>{a}</option>)}
        </select>
      </label>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
        {felt('spaendvidde', 'Største spændvidde (m)', { inputMode: 'decimal' })}
        {felt('etager', 'Etager over terræn', { inputMode: 'numeric' })}
        {felt('hoejde_over', 'Højde over terræn (m)', { inputMode: 'decimal' })}
        {felt('hoejde_under', 'Dybde under terræn (m)', { inputMode: 'decimal' })}
      </div>
      <label className="f"><span>Kompleksitet og erfaring</span>
        <select name="kompleksitet" value={komp} onChange={(e) => setKomp(e.target.value as Sag['kompleksitet'] & string)}>
          <option value="">–</option><option value="simpel">Simpel og traditionel</option><option value="kompleks">Kompleks eller utraditionel</option>
        </select>
      </label>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0,1fr))', gap: 8 }}>
        {vaelg('cc', 'CC', ['CC1', 'CC2', 'CC3', 'CC3+'], cc, setCC)}
        {vaelg('kk', 'KK', ['KK1', 'KK2', 'KK3', 'KK4'], kk, setKK)}
        {vaelg('exc', 'EXC', ['EXC1', 'EXC2', 'EXC3'], exc, setEXC)}
      </div>
      {(forslagKK && forslagKK !== kk) || (forslagEXC && forslagEXC !== exc) ? (
        <p className="hint" style={{ margin: 0 }}>
          Forslag: {forslagKK && <>{forslagKK} </>}{forslagEXC && <>{forslagEXC}</>}{' '}
          <button type="button" className="btn primary" style={{ minHeight: 28, padding: '0 8px' }}
            onClick={() => { if (forslagKK) setKK(forslagKK); if (forslagEXC) setEXC(forslagEXC); }}>Brug forslag</button>
        </p>
      ) : null}
      <p className="hint" style={{ margin: 0 }}>CC vælges manuelt, indtil grænseværdierne fra DS/INF 1990, tabel 2 er lagt ind.</p>

      <h2 style={{ margin: '8px 0 0' }}>Ansvarlige</h2>
      {felt('udfoert_af', 'Udført af')}
      {felt('kontrolleret_af', 'Kontrolleret af')}
      {felt('godkendt_af', 'Godkendt af')}
      {felt('certificeret', 'Certificeret statiker')}
      {felt('certificeret_virksomhed', 'Certificeret virksomhed')}

      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <button className="btn primary" type="submit" disabled={arbejder} style={{ borderColor: 'var(--line)' }}>Gem stamdata</button>
        <span aria-live="polite" className={status.startsWith('Stamdata kunne') ? 'err' : 'muted'}>{status}</span>
      </div>
    </form>
  );
}
