'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { supabaseBrowser } from '@/lib/supabase/client';

// Linket fra "Glemt adgangskode?" lander her. Supabase-klienten logger ind med koden i adressen,
// hvorefter den nye adgangskode gemmes.
export default function NyAdgangskode() {
  const router = useRouter();
  const [fejl, setFejl] = useState('');
  const [arbejder, setArbejder] = useState(false);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setFejl(''); setArbejder(true);
    const password = String(new FormData(e.currentTarget).get('password'));
    const { error } = await supabaseBrowser().auth.updateUser({ password });
    setArbejder(false);
    if (error) return setFejl('Adgangskoden kunne ikke gemmes. Linket kan være udløbet; bed om et nyt under Glemt adgangskode.');
    router.replace('/sager');
    router.refresh();
  }

  return (
    <main style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', padding: 20 }}>
      <form onSubmit={submit} className="card" style={{ width: '100%', maxWidth: 360, display: 'grid', gap: 14 }}>
        <div>
          <h1>Ny adgangskode</h1>
          <p className="muted" style={{ margin: '2px 0 0' }}>Vælg en adgangskode på mindst 8 tegn.</p>
        </div>
        <label className="f"><span>Ny adgangskode</span>
          <input name="password" type="password" minLength={8} required autoComplete="new-password" autoFocus />
        </label>
        <p aria-live="polite" style={{ margin: 0, minHeight: 20 }} className="err">{fejl}</p>
        <button className="btn primary" type="submit" disabled={arbejder} style={{ justifyContent: 'center' }}>
          {arbejder ? 'Gemmer…' : 'Gem og log ind'}
        </button>
      </form>
    </main>
  );
}
