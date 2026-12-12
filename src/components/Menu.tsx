'use client';

import { useEffect, useRef } from 'react';

/** Lille rullemenu bag en ikonknap. Lukker ved klik udenfor, ved valg og ved Escape. */
export function Menu({ label, ikon, tekst, children }: { label: string; ikon: React.ReactNode; tekst?: string; children: React.ReactNode }) {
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
      <summary className={tekst ? 'btn' : undefined} aria-label={tekst ? undefined : label} title={label}>{ikon}{tekst}</summary>
      <div className="profil-menu" onClick={(e) => { if ((e.target as HTMLElement).closest('a,button')) ref.current!.open = false; }}>{children}</div>
    </details>
  );
}
