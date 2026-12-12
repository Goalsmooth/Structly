'use client';

import { useActionState } from 'react';
import { sendHenvendelse } from './actions';

// Kontaktformular. Virker også uden JavaScript, fordi den sender til en server action.
export function Kontakt() {
  const [svar, send, sender] = useActionState(sendHenvendelse, null);

  if (svar?.ok) {
    return <p className="off-tak" role="status">{svar.besked}</p>;
  }

  const v = svar?.vaerdier ?? {};
  const fejlPaa = (felt: string) => (svar && !svar.ok && svar.felt === felt ? true : undefined);

  return (
    <form action={send} className="off-form" noValidate>
      <label className="off-felt">
        <span>Navn</span>
        <input name="navn" defaultValue={v.navn} autoComplete="name" required aria-invalid={fejlPaa('navn')} />
      </label>
      <label className="off-felt">
        <span>Email</span>
        <input name="email" defaultValue={v.email} type="email" autoComplete="email" spellCheck={false} required aria-invalid={fejlPaa('email')} />
      </label>
      <label className="off-felt">
        <span>Firma <em>(valgfrit)</em></span>
        <input name="firma" defaultValue={v.firma} autoComplete="organization" />
      </label>
      <label className="off-felt">
        <span>Telefon <em>(valgfrit)</em></span>
        <input name="telefon" defaultValue={v.telefon} type="tel" autoComplete="tel" />
      </label>
      <fieldset className="off-felt off-hel">
        <legend>Hvad drejer det sig om?</legend>
        <div className="off-valg">
          <label><input type="radio" name="emne" value="proeve" defaultChecked={(v.emne || 'proeve') === 'proeve'} /> Gratis prøveperiode</label>
          <label><input type="radio" name="emne" value="firmaaftale" defaultChecked={(v.emne || 'proeve') === 'firmaaftale'} /> Firmaaftale</label>
          <label><input type="radio" name="emne" value="spoergsmaal" defaultChecked={(v.emne || 'proeve') === 'spoergsmaal'} /> Spørgsmål</label>
        </div>
      </fieldset>
      <label className="off-felt off-hel">
        <span>Besked <em>(valgfrit)</em></span>
        <textarea name="besked" defaultValue={v.besked} rows={4} placeholder="Fx hvor mange I er, og hvilke sager I arbejder med…" />
      </label>
      <label className="off-honning" aria-hidden="true">
        Hjemmeside <input name="hjemmeside" tabIndex={-1} autoComplete="off" />
      </label>
      <div className="off-hel off-send">
        <button type="submit" className="off-knap primaer" disabled={sender}>{sender ? 'Sender…' : 'Send besked'}</button>
        <p aria-live="polite" className="off-fejl">{svar && !svar.ok ? svar.besked : ''}</p>
      </div>
    </form>
  );
}
