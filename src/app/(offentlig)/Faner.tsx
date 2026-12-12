'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

const FANER = [
  { href: '/', tekst: 'Forside' },
  { href: '/eksempler', tekst: 'Eksempler' },
  { href: '/pris', tekst: 'Pris og kontakt' },
];

// Fanerne er almindelige links, så hver fane har sin egen adresse og kan deles.
export function Faner() {
  const sti = usePathname();
  return (
    <nav aria-label="Hovedmenu" className="off-faner">
      {FANER.map((f) => (
        <Link key={f.href} href={f.href} aria-current={sti === f.href ? 'page' : undefined}>{f.tekst}</Link>
      ))}
    </nav>
  );
}
