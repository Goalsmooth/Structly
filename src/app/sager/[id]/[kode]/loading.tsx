import { Skel, SkelPapir } from '@/components/Skelet';

export default function Indlaeser() {
  return (
    <div style={{ display: 'grid', gridTemplateRows: 'auto 1fr', height: '100vh' }} aria-busy="true">
      <header className="top">
        <Skel w={140} h={20} /><Skel w={50} /><Skel w={220} />
        <span className="grow" />
        <span className="muted">Indlæser dokument…</span>
      </header>
      <div style={{ background: 'var(--desk)', overflow: 'hidden' }}><SkelPapir /></div>
    </div>
  );
}
