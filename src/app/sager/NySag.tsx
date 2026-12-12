'use client';

import { useRef } from 'react';
import { useFormStatus } from 'react-dom';
import { Plus } from '@phosphor-icons/react';
import { opretSag } from './actions';

/** "Ny sag" åbner et lille vindue med de få felter, der skal til. Resten udfyldes i sagens stamdata. */
export function NySag() {
  const ref = useRef<HTMLDialogElement>(null);
  return (
    <>
      <button className="btn primary" onClick={() => ref.current?.showModal()}><Plus size={16} weight="bold" aria-hidden />Ny sag</button>
      <dialog ref={ref} className="sf-dialog" aria-label="Opret ny sag" onClick={(e) => { if (e.target === e.currentTarget) ref.current?.close(); }}>
        <form action={opretSag}>
          <h2>Ny sag</h2>
          <label className="f"><span>Sagsnavn</span><input name="navn" required autoFocus placeholder="Fx Tagbolig, Østerbrogade 25…" /></label>
          <label className="f"><span>Sagsnummer</span><input name="sagsnummer" spellCheck={false} placeholder="Fx 6914…" /></label>
          <label className="f"><span>Adresse</span><input name="adresse" autoComplete="street-address" placeholder="Fx Østerbrogade 25, 2100 København Ø…" /></label>
          <p className="hint" style={{ margin: 0 }}>Resten af stamdata udfyldes i sagen.</p>
          <div className="sf-knapper">
            <button type="button" className="btn" onClick={() => ref.current?.close()}>Annullér</button>
            <Opret />
          </div>
        </form>
      </dialog>
    </>
  );
}

function Opret() {
  const { pending } = useFormStatus();
  return <button type="submit" className="btn primary" disabled={pending}>{pending ? 'Opretter…' : 'Opret sag'}</button>;
}
