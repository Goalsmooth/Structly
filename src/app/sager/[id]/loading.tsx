import { Topbar } from '@/components/Topbar';
import { Skel, SkelListe } from '@/components/Skelet';

export default function Indlaeser() {
  return (
    <>
      <Topbar><span className="muted">/</span><Skel w={160} /></Topbar>
      <main className="page" style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) 380px', gap: 24, alignItems: 'start' }} aria-busy="true">
        <section style={{ display: 'grid', gap: 12 }}>
          <Skel w="55%" h={24} />
          <Skel w="35%" />
          <div style={{ display: 'flex', gap: 12, margin: '4px 0 12px' }}><Skel w={220} h={36} /><Skel w={130} h={36} /></div>
          <Skel w={260} />
          <SkelListe raekker={6} kolonner={['64px', '1fr', '160px']} />
          <Skel w={240} style={{ marginTop: 16 }} />
          <SkelListe raekker={5} kolonner={['64px', '1fr', '160px']} />
        </section>
        <div className="card" style={{ display: 'grid', gap: 14 }}>
          <Skel w={90} h={16} />
          {Array.from({ length: 8 }, (_, i) => <div key={i} style={{ display: 'grid', gap: 6 }}><Skel w={90} h={10} /><Skel h={36} /></div>)}
        </div>
      </main>
    </>
  );
}
