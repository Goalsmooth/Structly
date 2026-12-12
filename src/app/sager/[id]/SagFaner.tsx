'use client';

import Link from 'next/link';

type Fane = 'dokumenter' | 'filer' | 'kontrol' | 'a0';

/**
 * Sagens faner. Dokumenter og Filer skiftes i browseren på sagens forside (onSkift);
 * fra Kontrol og A0 er de almindelige links tilbage.
 */
export function SagFaner({ sagId, aktiv, aabne = 0, onSkift }: {
  sagId: string; aktiv: Fane; aabne?: number; onSkift?: (f: 'dokumenter' | 'filer') => void;
}) {
  const lokal = (f: 'dokumenter' | 'filer', navn: string, href: string) => (
    <a href={href} aria-current={aktiv === f ? 'page' : undefined} onClick={(e) => {
      if (!onSkift || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      e.preventDefault(); onSkift(f);
    }}>{navn}</a>
  );
  return (
    <nav className="faner" aria-label="Sagens faner">
      {lokal('dokumenter', 'Dokumenter', `/sager/${sagId}`)}
      {lokal('filer', 'Filer', `/sager/${sagId}#filer`)}
      <Link href={`/sager/${sagId}/kontrol`} aria-current={aktiv === 'kontrol' ? 'page' : undefined}>
        Kontrol{aabne > 0 && <span className="taeller" aria-label={`${aabne} åbne kommentarer`}>{aabne}</span>}
      </Link>
      <Link href={`/sager/${sagId}/dokumentliste`} aria-current={aktiv === 'a0' ? 'page' : undefined}>A0 Dokumentliste</Link>
    </nav>
  );
}
