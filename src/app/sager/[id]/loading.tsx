import { Topbar } from '@/components/Topbar';
import { Skel, SkelListe } from '@/components/Skelet';

// Pladsholder for sagens forside (stifinderen): titel, værktøjslinje og mappeliste.
export default function Indlaeser() {
  return (
    <>
      <Topbar><span className="muted">/</span><Skel w={160} /></Topbar>
      <main className="page" style={{ maxWidth: 1120 }} aria-busy="true">
        <div style={{ display: 'flex', alignItems: 'flex-end', gap: 12, marginBottom: 16 }}>
          <div style={{ flex: 1, display: 'grid', gap: 8 }}><Skel w="45%" h={22} /><Skel w="30%" /></div>
          <Skel w={100} h={36} />
        </div>
        <div className="card" style={{ padding: 0 }}>
          <div style={{ display: 'flex', gap: 12, padding: '10px 14px', borderBottom: '1px solid var(--line)' }}>
            <Skel w={36} h={36} /><Skel w={200} h={16} style={{ alignSelf: 'center' }} /><span style={{ flex: 1 }} /><Skel w={130} h={36} />
          </div>
          <div style={{ padding: '0 14px' }}><SkelListe raekker={10} kolonner={['28px', '1fr', '160px', '90px']} /></div>
        </div>
      </main>
    </>
  );
}
