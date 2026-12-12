import { Skel } from '@/components/Skelet';

// Pladsholder for kontrolskærmen: topbjælke, dokumentliste, dokument og kommentarer.
export default function Indlaeser() {
  return (
    <div className="ks" aria-busy="true">
      <header className="top ks-top"><Skel w={36} h={36} /><Skel w={220} h={18} /><span className="grow" /><Skel w={160} h={36} /></header>
      <div className="ks-krop">
        <nav className="ks-doks">{Array.from({ length: 6 }, (_, i) => <Skel key={i} h={40} style={{ marginBottom: 6 }} />)}</nav>
        <section className="ks-midte"><div className="pdf-rul"><div className="papir" style={{ width: 'min(794px, 100%)' }}><Skel w="45%" h={22} />{[100, 94, 97, 88, 60].map((w, i) => <Skel key={i} w={`${w}%`} h={11} />)}</div></div></section>
        <aside className="ks-panel">{Array.from({ length: 3 }, (_, i) => <Skel key={i} h={96} style={{ marginBottom: 10 }} />)}</aside>
      </div>
    </div>
  );
}
