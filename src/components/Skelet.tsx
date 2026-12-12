// Pladsholdere til loading.tsx: samme opbygning som de rigtige sider, så intet hopper, når indholdet kommer.
export const Skel = ({ w = '100%', h = 14, style }: { w?: number | string; h?: number; style?: React.CSSProperties }) => (
  <span className="skel" style={{ width: w, height: h, ...style }} aria-hidden />
);

/** Liste med rækker, som sagslisten og dokumentlisten. */
export function SkelListe({ raekker = 6, kolonner = ['2fr', '1fr', '2fr', '120px'] }: { raekker?: number; kolonner?: string[] }) {
  return (
    <ul style={{ listStyle: 'none', margin: 0, padding: 0, borderTop: '1px solid var(--line)' }}>
      {Array.from({ length: raekker }, (_, i) => (
        <li key={i} style={{ borderBottom: '1px solid var(--line)', display: 'grid', gridTemplateColumns: kolonner.join(' '), gap: 12, padding: '15px 4px' }}>
          {kolonner.map((_, j) => <Skel key={j} w={j === 0 ? '70%' : '50%'} />)}
        </li>
      ))}
    </ul>
  );
}

/** Et tomt A4-ark, mens dokumentet gøres klar til editoren. */
export function SkelPapir() {
  return (
    <div className="papir" aria-hidden>
      <Skel w="45%" h={22} />
      <Skel w="30%" />
      <span style={{ height: 24 }} />
      {[100, 96, 98, 72, 0, 100, 94, 97, 88, 60, 0, 99, 95, 80].map((w, i) => (w ? <Skel key={i} w={`${w}%`} h={11} /> : <span key={i} style={{ height: 10 }} />))}
    </div>
  );
}
