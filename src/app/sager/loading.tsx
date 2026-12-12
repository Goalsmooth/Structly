import { Topbar } from '@/components/Topbar';
import { Skel, SkelListe } from '@/components/Skelet';

export default function Indlaeser() {
  return (
    <>
      <Topbar />
      <main className="page" style={{ display: 'grid', gap: 24 }} aria-busy="true">
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <h1 style={{ flex: 1 }}>Sager</h1>
          <Skel w={96} h={36} />
        </div>
        <SkelListe />
      </main>
    </>
  );
}
