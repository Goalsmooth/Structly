'use client';

// Underskrift af en udgivet revision: "Underskrevet"-mærke, der henter den underskrevne PDF,
// og en "Underskriv"-knap, der folder et lille panel ud til adgangskoden.
import { startTransition, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { PenNib, SealCheck } from '@phosphor-icons/react';
import { underskriv } from '@/app/sager/[id]/underskrift/actions';
import { ROLLE_TEKST, underskriftTid, type UnderskriftKort } from '@/lib/underskrift-felles';

type Props = {
  sagId: string; kode: string; revision: string; underskrifter: UnderskriftKort[]; mig: string;
  kanUnderskrive: boolean; primary?: boolean;
};

export function Underskrift({ sagId, kode, revision, underskrifter, mig, kanUnderskrive, primary }: Props) {
  const sidste = underskrifter.at(-1);
  const harUnderskrevet = underskrifter.some((u) => u.bruger === mig);
  return (
    <span className="us">
      {sidste && (
        <a className="maerke ok us-maerke" href={`/sager/${sagId}/underskrift/${sidste.id}`}
          title={`Hent den underskrevne PDF\n${underskrifter.map((u) => `${u.navn}, ${ROLLE_TEKST[u.rolle].toLowerCase()}, ${underskriftTid(u.oprettet)}`).join('\n')}`}>
          <SealCheck size={14} aria-hidden />Underskrevet{underskrifter.length > 1 ? ` (${underskrifter.length})` : ''}
        </a>
      )}
      {kanUnderskrive && !harUnderskrevet && <UnderskrivKnap sagId={sagId} kode={kode} revision={revision} primary={primary} />}
    </span>
  );
}

function UnderskrivKnap({ sagId, kode, revision, primary }: { sagId: string; kode: string; revision: string; primary?: boolean }) {
  const router = useRouter();
  const [aaben, setAaben] = useState(false);
  const [kode2, setKode2] = useState('');
  const [fejl, setFejl] = useState<string | null>(null);
  const [arbejder, setArbejder] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!aaben) return;
    const klik = (e: PointerEvent) => { if (!arbejder && !ref.current?.contains(e.target as Node)) setAaben(false); };
    const tast = (e: KeyboardEvent) => { if (e.key === 'Escape' && !arbejder) setAaben(false); };
    window.addEventListener('pointerdown', klik);
    window.addEventListener('keydown', tast);
    return () => { window.removeEventListener('pointerdown', klik); window.removeEventListener('keydown', tast); };
  }, [aaben, arbejder]);

  async function send(e: React.FormEvent) {
    e.preventDefault();
    setArbejder(true); setFejl(null);
    const r = await underskriv(sagId, kode, kode2).catch(() => ({ fejl: 'Underskriften kunne ikke gemmes. Prøv igen.' }));
    setArbejder(false);
    if (r.fejl) { setFejl(r.fejl); return; }
    setKode2(''); setAaben(false);
    startTransition(() => router.refresh());
  }

  const rev = revision === '-' ? 'første udgivelse' : `rev. ${revision}`;
  return (
    <div className="pop" ref={ref}>
      <button className={`btn lille${primary ? ' primary' : ''}`} aria-expanded={aaben} onClick={() => { setAaben(!aaben); setFejl(null); }}>
        <PenNib size={16} aria-hidden />Underskriv
      </button>
      {aaben && (
        <form className="pop-panel" aria-label={`Underskriv ${kode}`} onSubmit={send}>
          <strong>Underskriv {kode}, {rev}</strong>
          <p className="muted" style={{ margin: 0, fontSize: 13 }}>
            Underskriften gemmes med tidspunkt og et fingeraftryk af PDF’en. Den kan ikke ændres eller slettes bagefter.
          </p>
          <label className="f"><span>Din adgangskode</span>
            <input type="password" autoComplete="current-password" value={kode2} onChange={(e) => setKode2(e.target.value)} autoFocus required />
          </label>
          {fejl && <p className="err" role="alert" style={{ margin: 0, fontSize: 13 }}>{fejl}</p>}
          <div className="knapper">
            <button type="button" className="btn" disabled={arbejder} onClick={() => setAaben(false)}>Annullér</button>
            <button type="submit" className="btn primary" disabled={arbejder || !kode2}>{arbejder ? 'Underskriver…' : 'Underskriv'}</button>
          </div>
        </form>
      )}
    </div>
  );
}
