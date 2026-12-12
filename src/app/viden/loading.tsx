import { Topbar } from '@/components/Topbar';
import { Skel, SkelListe } from '@/components/Skelet';

export default function Indlaeser() {
  return (
    <>
      <Topbar><span className="muted">/</span><span>Vidensbase</span></Topbar>
      <main className="page" style={{ display: 'grid', gap: 16, maxWidth: 900 }} aria-busy="true">
        <h1>Vidensbase</h1>
        <Skel w="90%" /><Skel w="70%" />
        <div className="card" style={{ display: 'grid', gap: 10 }}><Skel w={200} h={16} /><Skel h={36} /></div>
        <SkelListe raekker={5} kolonner={['1fr', '2fr', '100px']} />
      </main>
    </>
  );
}
