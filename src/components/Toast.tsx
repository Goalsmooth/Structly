'use client';

import { useEffect, useRef } from 'react';

/** Kort besked nederst på skærmen, evt. med Fortryd. Lukker af sig selv efter `ms`. */
export function Toast({ tekst, fortryd, onLuk, ms = 6000 }: { tekst: string; fortryd?: () => void; onLuk: () => void; ms?: number }) {
  const luk = useRef(onLuk);
  luk.current = onLuk;
  useEffect(() => { const t = setTimeout(() => luk.current(), ms); return () => clearTimeout(t); }, [tekst, ms]);
  return (
    <div className="toast" role="status" aria-live="polite">
      <span>{tekst}</span>
      {fortryd && <button onClick={() => { fortryd(); luk.current(); }}>Fortryd</button>}
    </div>
  );
}
