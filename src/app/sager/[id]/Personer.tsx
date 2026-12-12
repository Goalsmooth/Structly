'use client';

// Personer på sagen: udførende og den uafhængige kontrollant (SBi 271). Invitation med email i ét trin.
import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Copy, Trash, Users, X } from '@phosphor-icons/react';
import { visNavn, type Medlem } from '@/lib/kontrol-felles';
import { fjernMedlem, inviter } from './kontrol/actions';

const ROLLE = { udfoerende: 'Udførende', kontrollant: 'Uafhængig kontrollant' } as const;

export function Personer({ sagId, medlemmer, ejer }: { sagId: string; medlemmer: Medlem[]; ejer: string | null }) {
  const router = useRouter();
  const ref = useRef<HTMLDialogElement>(null);
  const [aaben, setAaben] = useState(false);
  const [email, setEmail] = useState('');
  const [rolle, setRolle] = useState<'udfoerende' | 'kontrollant'>(medlemmer.some((m) => m.rolle === 'kontrollant') ? 'udfoerende' : 'kontrollant');
  const [besked, setBesked] = useState<{ tekst: string; fejl?: boolean; link?: string } | null>(null);
  const [arbejder, setArbejder] = useState(false);
  const [kopieret, setKopieret] = useState(false);
  const [fjern, setFjern] = useState<string | null>(null);

  useEffect(() => {
    const d = ref.current;
    if (aaben && d && !d.open) d.showModal();
    if (!aaben && d?.open) d.close();
  }, [aaben]);

  async function send(e: React.FormEvent) {
    e.preventDefault();
    setArbejder(true); setBesked(null);
    const r = await inviter(sagId, email, rolle);
    setArbejder(false);
    if (r.fejl) { setBesked({ tekst: r.fejl, fejl: true }); return; }
    setBesked(r.harKonto
      ? { tekst: `${email} er tilføjet og har fået besked i Structly.` }
      : { tekst: `${email} har ikke en konto endnu. Send linket, så får de adgang, så snart kontoen er oprettet.`, link: `${location.origin}/login?opret=1&email=${encodeURIComponent(email)}` });
    setEmail('');
    router.refresh();
  }

  return (
    <>
      <button className="btn" onClick={() => { setAaben(true); setBesked(null); }} title="Udførende og uafhængig kontrollant på sagen">
        <Users size={18} aria-hidden />Personer{medlemmer.length ? <span className="muted num"> {medlemmer.length + 1}</span> : null}
      </button>
      <dialog ref={ref} className="sf-dialog personer" onClose={() => setAaben(false)} onClick={(e) => { if (e.target === e.currentTarget) setAaben(false); }}
        aria-labelledby="personer-titel" style={{ width: 'min(520px, calc(100vw - 32px))' }}>
        <div style={{ display: 'grid', gap: 14 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <h2 id="personer-titel" style={{ margin: 0, flex: 1 }}>Personer på sagen</h2>
            <button className="btn ikon" onClick={() => setAaben(false)} aria-label="Luk"><X size={18} aria-hidden /></button>
          </div>
          <ul>
            <li><span className="hvem"><strong>{ejer === 'dig' ? 'Dig' : 'Sagens ejer'}</strong><span className="muted">Udførende · ejer</span></span></li>
            {medlemmer.map((m) => (
              <li key={m.id}>
                <span className="hvem">
                  <strong>{visNavn(m.navn, m.email)}</strong>
                  <span className="muted">{ROLLE[m.rolle]}{m.bruger ? '' : ' · har ikke oprettet konto endnu'} · {m.email}</span>
                </span>
                {fjern === m.id ? (
                  <>
                    <button className="btn lille" onClick={() => setFjern(null)}>Fortryd</button>
                    <button className="btn lille err" onClick={async () => { setFjern(null); const r = await fjernMedlem(sagId, m.id); if (r.fejl) setBesked({ tekst: r.fejl, fejl: true }); else router.refresh(); }}>Fjern</button>
                  </>
                ) : (
                  <button className="btn ikon err" aria-label={`Fjern ${m.email} fra sagen`} title="Fjern fra sagen" onClick={() => setFjern(m.id)}>
                    <Trash size={18} aria-hidden />
                  </button>
                )}
              </li>
            ))}
          </ul>
          <form onSubmit={send}>
            <label className="f"><span>Invitér med email</span>
              <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="navn@firma.dk…" autoComplete="email" spellCheck={false} />
            </label>
            <label className="f"><span>Rolle</span>
              <select value={rolle} onChange={(e) => setRolle(e.target.value as typeof rolle)}>
                <option value="kontrollant">Kontrollant</option>
                <option value="udfoerende">Udførende</option>
              </select>
            </label>
            <p className="hint" style={{ gridColumn: '1 / -1', margin: 0 }}>
              {rolle === 'kontrollant'
                ? 'Den uafhængige kontrollant ser kun dokumenter, der er udgivet til kontrol, og kan kommentere, men ikke rette.'
                : 'Udførende kan arbejde i alle sagens dokumenter og besvare kontrollens kommentarer.'}
            </p>
            <button className="btn primary fyldt" type="submit" disabled={arbejder} style={{ gridColumn: '1 / -1', justifySelf: 'end' }}>
              {arbejder ? 'Inviterer…' : 'Invitér'}
            </button>
          </form>
          <div aria-live="polite">
            {besked && <p className={besked.fejl ? 'err' : 'muted'} style={{ margin: 0 }}>{besked.tekst}</p>}
            {besked?.link && (
              <div className="link-boks" style={{ marginTop: 8 }}>
                <code>{besked.link}</code>
                <button className="btn lille" onClick={async () => { await navigator.clipboard.writeText(besked.link!); setKopieret(true); setTimeout(() => setKopieret(false), 2000); }}>
                  <Copy size={16} aria-hidden />{kopieret ? 'Kopieret' : 'Kopiér'}
                </button>
              </div>
            )}
          </div>
        </div>
      </dialog>
    </>
  );
}
