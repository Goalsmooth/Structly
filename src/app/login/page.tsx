'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { supabaseBrowser } from '@/lib/supabase/client';

export default function Login() {
  const router = useRouter();
  const [mode, setMode] = useState<'login' | 'opret'>('login');
  const [fejl, setFejl] = useState('');
  const [besked, setBesked] = useState('');
  const [arbejder, setArbejder] = useState(false);
  const [email, setEmail] = useState('');
  // Invitationslink: /login?opret=1&email=… åbner "Opret konto" med emailen udfyldt.
  useEffect(() => {
    const q = new URLSearchParams(location.search);
    if (q.get('email')) setEmail(q.get('email')!);
    if (q.get('opret')) setMode('opret');
  }, []);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setFejl(''); setBesked(''); setArbejder(true);
    const f = new FormData(e.currentTarget);
    const email = String(f.get('email')), password = String(f.get('password'));
    const sb = supabaseBrowser();
    const { data, error } = mode === 'login'
      ? await sb.auth.signInWithPassword({ email, password })
      : await sb.auth.signUp({ email, password });
    setArbejder(false);
    if (error) return setFejl(mode === 'login' ? 'Forkert email eller adgangskode. Prøv igen.' : `Kontoen kunne ikke oprettes: ${error.message}`);
    if (!data.session) return setBesked('Tjek din indbakke og bekræft din email. Log derefter ind her.');
    router.replace('/sager');
    router.refresh();
  }

  return (
    <main style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', padding: 20 }}>
      <form onSubmit={submit} className="card" style={{ width: '100%', maxWidth: 360, display: 'grid', gap: 14 }}>
        <div>
          <h1>Structly</h1>
          <p className="muted" style={{ margin: '2px 0 0' }}>{mode === 'login' ? 'Log ind på din konto' : 'Opret en konto'}</p>
        </div>
        <label className="f"><span>Email</span><input name="email" type="email" autoComplete="email" spellCheck={false} required value={email} onChange={(e) => setEmail(e.target.value)} /></label>
        <label className="f"><span>Adgangskode</span>
          <input name="password" type="password" minLength={8} required autoComplete={mode === 'login' ? 'current-password' : 'new-password'} />
        </label>
        <p aria-live="polite" style={{ margin: 0, minHeight: 20 }} className={fejl ? 'err' : 'muted'}>{fejl || besked}</p>
        <button className="btn primary" type="submit" disabled={arbejder} style={{ justifyContent: 'center', borderColor: 'var(--line)' }}>
          {arbejder ? 'Et øjeblik…' : mode === 'login' ? 'Log ind' : 'Opret konto'}
        </button>
        <button className="btn" type="button" onClick={() => { setMode(mode === 'login' ? 'opret' : 'login'); setFejl(''); setBesked(''); }}>
          {mode === 'login' ? 'Ny bruger? Opret konto' : 'Har du en konto? Log ind'}
        </button>
      </form>
    </main>
  );
}
