'use client';

import Link from 'next/link';
import { UserCircle } from '@phosphor-icons/react';
import { logUd } from '@/app/sager/actions';
import { Menu } from './Menu';

/** Profilmenu: opsætning og log ud, som man sjældent skal bruge. */
export function ProfilMenu() {
  return (
    <Menu label="Profil og indstillinger" ikon={<UserCircle size={24} aria-hidden />}>
      <Link href="/firma" title="Firmanavn, logo og brevpapir på jeres dokumenter">Firma</Link>
      <Link href="/viden" title="Eurocodes og BR18, som AI-agenten søger i">Vidensbase</Link>
      <Link href="/indstillinger" title="Agentnøgler og forbindelse til Claude">AI-agent</Link>
      <form action={logUd}><button type="submit">Log ud</button></form>
    </Menu>
  );
}
