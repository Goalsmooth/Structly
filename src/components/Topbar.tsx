import Link from 'next/link';
import { Klokke } from './Klokke';
import { ProfilMenu } from './ProfilMenu';
import { Soeg } from './Soeg';

// Topbar: det man bruger hver dag står fremme; det man sjældent bruger (opsætning, log ud) ligger i profilmenuen.
// Holdes uden opslag, så loading.tsx kan vise den med det samme.
export function Topbar({ children }: { children?: React.ReactNode }) {
  return (
    <header className="top hoved">
      <Link href="/sager" className="logo">Structly</Link>
      {children}
      <span className="grow" />
      <Soeg />
      <Klokke />
      <ProfilMenu />
    </header>
  );
}
