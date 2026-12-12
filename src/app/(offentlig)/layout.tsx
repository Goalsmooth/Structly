import type { Metadata } from 'next';
import Link from 'next/link';
import { Faner } from './Faner';
import './offentlig.css';

export const metadata: Metadata = {
  title: 'Structly – statisk dokumentation efter BR18 og SBi 271',
  description:
    'Structly skriver udkast til den statiske dokumentation i jeres egne skabeloner og rapportstil. Ingeniøren gennemlæser, retter og godkender.',
};

// Offentlig side før login: forside, eksempler, pris og kontakt. Ingen opslag, så siderne kan bygges statisk.
export default function OffentligLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="off">
      <a className="off-spring" href="#indhold">Gå til indhold</a>
      <header className="off-top">
        <div className="off-bredde off-top-indre">
          <Link href="/" className="off-logo">Structly</Link>
          <Faner />
          <Link href="/login" className="off-login">Log ind</Link>
        </div>
      </header>
      <main id="indhold">{children}</main>
      <footer className="off-fod">
        <div className="off-bredde off-fod-indre">
          <span>Structly</span>
          <span>Statisk dokumentation efter BR18 og SBi-anvisning 271</span>
        </div>
      </footer>
    </div>
  );
}
