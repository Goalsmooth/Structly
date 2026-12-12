import { Topbar } from '@/components/Topbar';
import { Skel, SkelListe } from '@/components/Skelet';

export default function Indlaeser() {
  return (
    <>
      <Topbar />
      <main className="page" style={{ display: 'grid', gap: 24 }} aria-busy="true">
        <h1>Sager</h1>
        <div className="card" style={{ display: 'grid', gridTemplateColumns: '2fr 1fr 2fr auto', gap: 10, alignItems: 'end' }}>
          {[0, 1, 2].map((i) => <div key={i} style={{ display: 'grid', gap: 6 }}><Skel w={70} h={10} /><Skel h={36} /></div>)}
          <Skel w={90} h={36} />
        </div>
        <SkelListe />
      </main>
    </>
  );
}
