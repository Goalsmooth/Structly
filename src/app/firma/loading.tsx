import { Topbar } from '@/components/Topbar';
import { Skel } from '@/components/Skelet';

export default function Indlaeser() {
  return (
    <>
      <Topbar><span className="muted">/</span><span>Firma</span></Topbar>
      <main className="page" style={{ display: 'grid', gap: 16, maxWidth: 980 }} aria-busy="true">
        <h1>Firma</h1>
        <Skel w="70%" />
        <div className="card" style={{ display: 'grid', gap: 12 }}><Skel w={180} h={16} /><Skel h={36} /><Skel h={36} /><Skel h={36} /></div>
      </main>
    </>
  );
}
