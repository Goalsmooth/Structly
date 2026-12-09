import Link from 'next/link';
import { logUd } from '@/app/sager/actions';

export function Topbar({ children }: { children?: React.ReactNode }) {
  return (
    <header className="top">
      <Link href="/sager" className="logo">Structly</Link>
      {children}
      <span className="grow" />
      <form action={logUd}><button className="btn" type="submit" title="Logger dig ud af Structly">Log ud</button></form>
    </header>
  );
}
