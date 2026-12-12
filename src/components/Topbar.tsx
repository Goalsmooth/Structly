import Link from 'next/link';
import { logUd } from '@/app/sager/actions';
import { Klokke } from './Klokke';

export function Topbar({ children }: { children?: React.ReactNode }) {
  return (
    <header className="top">
      <Link href="/sager" className="logo">Structly</Link>
      {children}
      <span className="grow" />
      <Klokke />
      <Link href="/viden" className="btn" title="Eurocodes og BR18, som AI-agenten søger i">Vidensbase</Link>
      <Link href="/indstillinger" className="btn" title="Agentnøgler og forbindelse til Claude">AI-agent</Link>
      <form action={logUd}><button className="btn" type="submit" title="Logger dig ud af Structly">Log ud</button></form>
    </header>
  );
}
