'use client';

import Link from 'next/link';
import { useEffect, useRef } from 'react';
import { UserCircle } from '@phosphor-icons/react';
import { logUd } from '@/app/sager/actions';

/** Profilmenu: opsætning og log ud, som man sjældent skal bruge. Lukker ved klik udenfor og Escape. */
export function ProfilMenu() {
  const ref = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const luk = (e: Event) => {
      const d = ref.current;
      if (d?.open && (e instanceof KeyboardEvent ? e.key === 'Escape' : !d.contains(e.target as Node))) d.open = false;
    };
    window.addEventListener('pointerdown', luk);
    window.addEventListener('keydown', luk);
    return () => { window.removeEventListener('pointerdown', luk); window.removeEventListener('keydown', luk); };
  }, []);
  return (
    <details className="profil" ref={ref}>
      <summary aria-label="Profil og indstillinger" title="Profil og indstillinger"><UserCircle size={24} aria-hidden /></summary>
      <div className="profil-menu">
        <Link href="/viden" title="Eurocodes og BR18, som AI-agenten søger i">Vidensbase</Link>
        <Link href="/indstillinger" title="Agentnøgler og forbindelse til Claude">AI-agent</Link>
        <form action={logUd}><button type="submit">Log ud</button></form>
      </div>
    </details>
  );
}
