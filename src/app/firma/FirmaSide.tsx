'use client';

import { useRef, useState, useTransition } from 'react';
import { supabaseBrowser } from '@/lib/supabase/client';
import { STANDARD_FARVE, type FirmaProfil } from '@/lib/firma-felter';
import { fjern, gemBrevpapir, gemLogo, gemProfil, uploadAdresse } from './actions';

type Props = { profil: FirmaProfil; admin: boolean };

const FELTER: { navn: keyof FirmaProfil; label: string; hint?: string; ph?: string; type?: string; auto?: string }[] = [
  { navn: 'navn', label: 'Firmanavn', ph: 'fx Jensen Rådgivende Ingeniører ApS…', auto: 'organization' },
  { navn: 'kort', label: 'Forkortelse', hint: 'Bruges i A0 Dokumentfortegnelse, fx JRI', ph: 'fx JRI…' },
  { navn: 'adresse', label: 'Adresse', ph: 'fx Havnegade 4…', auto: 'street-address' },
  { navn: 'postby', label: 'Postnr. og by', ph: 'fx 8000 Aarhus C…' },
  { navn: 'telefon', label: 'Telefon', type: 'tel', ph: 'fx 12 34 56 78…', auto: 'tel' },
  { navn: 'email', label: 'Email', type: 'email', ph: 'fx post@firma.dk…', auto: 'email' },
  { navn: 'web', label: 'Hjemmeside', ph: 'fx www.firma.dk…', auto: 'url' },
];

export function FirmaSide({ profil, admin }: Props) {
  const [status, setStatus] = useState('');
  const [fejl, setFejl] = useState(false);
  const [arbejder, start] = useTransition();
  const [eksempel, setEksempel] = useState(0); // tidsstempel; 0 = ikke vist endnu
  const [farve, setFarve] = useState(`#${profil.farve ?? STANDARD_FARVE}`);
  const logoInput = useRef<HTMLInputElement>(null);
  const brevInput = useRef<HTMLInputElement>(null);

  const svar = (r: { fejl?: string; ok?: string }) => {
    setFejl(!!r.fejl); setStatus(r.fejl ?? r.ok ?? '');
    if (!r.fejl && eksempel) setEksempel(Date.now());
  };

  async function upload(type: 'logo' | 'brevpapir', fil: File) {
    setFejl(false); setStatus(type === 'logo' ? 'Lægger logoet op…' : 'Lægger brevpapiret op…');
    const a = await uploadAdresse(type);
    if (!a.sti || !a.token) return svar({ fejl: a.fejl ?? 'Upload kunne ikke startes.' });
    const up = await supabaseBrowser().storage.from('firma').uploadToSignedUrl(a.sti, a.token, fil, { contentType: fil.type || 'application/octet-stream' });
    if (up.error) return svar({ fejl: 'Filen kunne ikke lægges op. Prøv igen.' });
    svar(type === 'logo' ? await gemLogo(a.sti) : await gemBrevpapir(a.sti, fil.name));
  }

  const laast = !admin || arbejder;

  return (
    <div style={{ display: 'grid', gap: 16 }}>
      {!admin && <p className="card" style={{ margin: 0 }}>Kun firmaets administrator kan ændre firmaprofilen.</p>}

      <section className="card" style={{ display: 'grid', gap: 12 }}>
        <h2 style={{ margin: 0 }}>Brevpapir</h2>
        <p className="muted" style={{ margin: 0 }}>
          Upload jeres brevpapir eller en af jeres rapporter som Word-fil. Structly bruger sidehovedet på forsiden og sidefoden på alle sider,
          med logo, placering, linjer og farver præcis som i jeres fil. Sidehovedet på de øvrige sider viser dokumentets titel og sagens data med jeres logo.
        </p>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          <span>{profil.brevpapir_navn ? <>Nu: <strong>{profil.brevpapir_navn}</strong></> : <span className="muted">Intet brevpapir. Dokumenterne bruger Structlys standardlayout med jeres logo og adresse.</span>}</span>
          <span className="grow" />
          <input ref={brevInput} type="file" hidden accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
            onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) start(() => upload('brevpapir', f)); }} />
          <button className="btn" type="button" disabled={laast} onClick={() => brevInput.current?.click()}
            title="Vælg en Word-fil (.docx) med jeres sidehoved og sidefod">{profil.brevpapir_navn ? 'Skift brevpapir' : 'Upload brevpapir'}</button>
          {profil.brevpapir_navn && <button className="btn" type="button" disabled={laast} onClick={() => start(async () => svar(await fjern('brevpapir')))}
            title="Dokumenterne bruger standardlayoutet igen for nye og åbnede dokumenter">Fjern</button>}
        </div>
      </section>

      <section className="card" style={{ display: 'grid', gap: 12 }}>
        <h2 style={{ margin: 0 }}>Logo</h2>
        <p className="muted" style={{ margin: 0 }}>
          PNG, JPG eller SVG. Logoet tilpasses pladsen i sidehovedet og bevarer sine proportioner. Uden logo bruges logoet fra brevpapiret, hvis det har et.
        </p>
        <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
          {profil.logo_sti ? <span>Logo er uploadet.</span> : <span className="muted">Intet logo uploadet.</span>}
          <span className="grow" />
          <input ref={logoInput} type="file" hidden accept="image/png,image/jpeg,image/svg+xml,.png,.jpg,.jpeg,.svg"
            onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) start(() => upload('logo', f)); }} />
          <button className="btn" type="button" disabled={laast} onClick={() => logoInput.current?.click()}
            title="Vælg et billede med jeres logo">{profil.logo_sti ? 'Skift logo' : 'Upload logo'}</button>
          {profil.logo_sti && <button className="btn" type="button" disabled={laast} onClick={() => start(async () => svar(await fjern('logo')))}>Fjern</button>}
        </div>
      </section>

      <form className="card" style={{ display: 'grid', gap: 12 }} action={(f) => start(async () => svar(await gemProfil(f)))}>
        <h2 style={{ margin: 0 }}>Oplysninger</h2>
        <p className="muted" style={{ margin: 0 }}>Bruges i teksten (fx “{profil.navn || 'firmaet'} udarbejder A1.1”), i A0 og i standardlayoutets sidehoved og sidefod.</p>
        <div style={{ display: 'grid', gap: 12, gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))' }}>
          {FELTER.map((f) => (
            <label key={f.navn} className="f">
              <span>{f.label}</span>
              <input name={f.navn} type={f.type ?? 'text'} defaultValue={String(profil[f.navn] ?? '')} placeholder={f.ph}
                autoComplete={f.auto ?? 'off'} spellCheck={false} disabled={!admin} />
              {f.hint && <small className="hint">{f.hint}</small>}
            </label>
          ))}
          <label className="f">
            <span>Farve på overskrifter</span>
            <input name="farve" type="color" value={farve} onChange={(e) => setFarve(e.target.value)} disabled={!admin}
              style={{ width: 64, height: 36, padding: 2 }} />
          </label>
        </div>
        <div><button className="btn primary" type="submit" disabled={laast}>Gem oplysninger</button></div>
      </form>

      <p aria-live="polite" role={fejl ? 'alert' : undefined} style={{ margin: 0, minHeight: 20, color: fejl ? 'var(--err)' : 'var(--muted)' }}>{status}</p>

      <section className="card" style={{ display: 'grid', gap: 12 }}>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          <h2 style={{ margin: 0 }}>Sådan ser det ud</h2>
          <span className="grow" />
          <button className="btn" type="button" onClick={() => setEksempel(Date.now())} title="Viser forsiden og side 2 af A1.1 med en tænkt sag">
            {eksempel ? 'Opdatér eksempel' : 'Vis eksempel'}
          </button>
          <a className="btn" href="/firma/eksempel?format=docx" title="Henter eksemplet som Word-fil">Hent som Word</a>
        </div>
        {eksempel > 0 && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={`/firma/eksempel?t=${eksempel}`} alt="Forside og side 2 af A1.1 med firmaets layout" width={1478} height={1037}
            style={{ width: '100%', height: 'auto', border: '1px solid var(--line)', borderRadius: 8, background: 'var(--desk)' }} />
        )}
      </section>
    </div>
  );
}
