'use client';

// "Udgiv til kontrol": vælg dokumenter (forvalgt: dem, der er nye eller ændret), angiv kontrollant første gang, og lås dem.
// Hvert dokument låses for sig, så fremdriften kan ses, og en fejl i ét dokument ikke stopper resten.
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { CheckCircle, SealCheck, WarningCircle } from '@phosphor-icons/react';
import { startKontrol, udgivelseFaerdig } from '@/app/sager/[id]/kontrol/actions';

export type Kandidat = { noegle: string; navn: string; sted: string; emne: { kode: string } | { fil: string }; valgt: boolean; note?: string };

type Props = {
  sagId: string;
  aaben: boolean;
  kandidater: Kandidat[];
  kontrollant: string | null;   // navn, hvis sagen har en kontrollant
  status: 'til_kontrol' | 'rettelser' | 'godkendt' | null;
  onLuk: () => void;
};

export function UdgivDialog({ sagId, aaben, kandidater, kontrollant, status, onLuk }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const [valgt, setValgt] = useState<Set<string>>(new Set());
  const [email, setEmail] = useState('');
  const [arbejder, setArbejder] = useState(false);
  const [status_, setStatus] = useState('');
  const [fejl, setFejl] = useState<string[]>([]);
  const [faerdig, setFaerdig] = useState<number | null>(null);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (aaben && !d.open) {
      setValgt(new Set(kandidater.filter((k) => k.valgt).map((k) => k.noegle)));
      setFejl([]); setFaerdig(null); setStatus(''); d.showModal();
    }
    if (!aaben && d.open) d.close();
  }, [aaben, kandidater]);

  const skift = (n: string) => setValgt((s) => { const x = new Set(s); if (x.has(n)) x.delete(n); else x.add(n); return x; });

  async function udgiv(e: React.FormEvent) {
    e.preventDefault();
    const liste = kandidater.filter((k) => valgt.has(k.noegle));
    if (!liste.length) return;
    setArbejder(true); setFejl([]); setStatus('Starter kontrollen…');
    const s = await startKontrol(sagId, kontrollant ? undefined : email);
    if (s.fejl) { setFejl([s.fejl]); setArbejder(false); setStatus(''); return; }
    const fejlListe: string[] = [];
    let nye = 0;
    for (const [i, k] of liste.entries()) {
      setStatus(`Låser ${k.navn} (${i + 1} af ${liste.length})…`);
      try {
        const r = await fetch(`/sager/${sagId}/kontrol/laas`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(k.emne) });
        const svar = (await r.json()) as { fejl: string | null; uaendret?: boolean };
        if (svar.fejl) fejlListe.push(svar.fejl); else if (!svar.uaendret) nye++;
      } catch { fejlListe.push(`${k.navn} kunne ikke låses. Tjek forbindelsen og prøv igen.`); }
    }
    await udgivelseFaerdig(sagId, nye);
    setFejl(fejlListe); setArbejder(false); setStatus(''); setFaerdig(nye);
  }

  const n = valgt.size;
  const efterRettelser = status === 'rettelser';

  return (
    <dialog ref={ref} className="sf-dialog udgiv" onClose={onLuk} onClick={(e) => { if (e.target === e.currentTarget && !arbejder) onLuk(); }}
      aria-labelledby="udgiv-titel">
      {faerdig !== null ? (
        <div className="udgiv-faerdig" aria-live="polite">
          {fejl.length ? <WarningCircle size={32} className="err" aria-hidden /> : <CheckCircle size={32} className="ok" aria-hidden weight="fill" />}
          <h2 id="udgiv-titel">
            {faerdig ? `${faerdig} ${faerdig === 1 ? 'dokument' : 'dokumenter'} ${efterRettelser ? 'er klar til næste runde' : 'er udgivet til kontrol'}` : 'Ingen ændringer at udgive'}
          </h2>
          <p className="muted">
            {efterRettelser ? 'De sendes til kontrollanten, når du sender svarene tilbage.' : faerdig ? 'Kontrollanten har fået besked i Structly.' : 'Dokumenterne er uændrede siden sidste kontroludgave.'}
          </p>
          {fejl.map((f) => <p key={f} className="err">{f}</p>)}
          <div className="sf-knapper">
            <button className="btn" type="button" onClick={onLuk}>Luk</button>
            <Link className="btn primary" href={`/sager/${sagId}/kontrol`}>Gå til kontrollen</Link>
          </div>
        </div>
      ) : (
        <form onSubmit={udgiv}>
          <div>
            <h2 id="udgiv-titel">Udgiv til kontrol</h2>
            <p className="muted" style={{ margin: 0 }}>
              Dokumenterne låses som en fast kontroludgave (PDF). Du kan arbejde videre i dem imens.
            </p>
          </div>
          <fieldset className="udgiv-liste" disabled={arbejder}>
            <legend className="sr">Dokumenter</legend>
            {kandidater.length ? kandidater.map((k) => (
              <label key={k.noegle} className="udgiv-raekke">
                <input type="checkbox" checked={valgt.has(k.noegle)} onChange={() => skift(k.noegle)} />
                <span className="udgiv-navn"><span>{k.navn}</span><span className="muted">{k.sted}{k.note ? ` · ${k.note}` : ''}</span></span>
              </label>
            )) : <p className="muted">Der er ingen gemte dokumenter endnu. Gem et dokument i editoren eller upload en PDF først.</p>}
          </fieldset>
          {kontrollant ? (
            <p className="udgiv-kontrollant"><SealCheck size={18} aria-hidden /> Kontrolleres af <strong>{kontrollant}</strong></p>
          ) : (
            <label className="f"><span>Uafhængig kontrollant (email)</span>
              <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="navn@firma.dk…"
                autoComplete="email" spellCheck={false} disabled={arbejder} />
              <span className="hint">Kontrollanten kan kun se og kommentere de udgivne dokumenter.</span>
            </label>
          )}
          <p aria-live="polite" className={fejl.length ? 'err' : 'muted'} style={{ margin: 0, minHeight: 20 }}>{fejl[0] ?? status_}</p>
          <div className="sf-knapper" style={{ marginTop: 0 }}>
            <button type="button" className="btn" onClick={onLuk} disabled={arbejder}>Fortryd</button>
            <button type="submit" className="btn primary fyldt" disabled={arbejder || !n}>
              {arbejder ? 'Udgiver…' : `Udgiv ${n} ${n === 1 ? 'dokument' : 'dokumenter'}`}
            </button>
          </div>
        </form>
      )}
    </dialog>
  );
}
