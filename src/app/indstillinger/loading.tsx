import { Topbar } from '@/components/Topbar';
import { Skel } from '@/components/Skelet';

export default function Indlaeser() {
  return (
    <>
      <Topbar><span className="muted">/</span><span>Indstillinger</span></Topbar>
      <main className="page" style={{ display: 'grid', gap: 16, maxWidth: 760 }} aria-busy="true">
        <h1>AI-agent</h1>
        <Skel w="90%" /><Skel w="60%" />
        <div className="card" style={{ display: 'grid', gap: 12 }}><Skel w={180} h={16} /><Skel h={36} /><Skel h={36} /></div>
      </main>
    </>
  );
}
