'use client';

// Søgefeltet i topbaren. Resultaterne vises i en liste under feltet; et klik går direkte til stedet.
import Link from 'next/link';
import { useEffect, useRef, useState, useTransition } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { MagnifyingGlass } from '@phosphor-icons/react';
import { soeg, type Fund } from '@/app/soeg/actions';

const OVERSKRIFT: Record<Fund['type'], string> = { sag: 'Sager', dokument: 'Dokumenter i sagen', kommentar: 'Kommentarer' };

export function Soeg() {
  const router = useRouter();
  const sagId = usePathname().match(/^\/sager\/([0-9a-f-]{36})/i)?.[1];
  const [q, setQ] = useState('');
  const [fund, setFund] = useState<Fund[] | null>(null);
  const [aaben, setAaben] = useState(false);
  const [soeger, start] = useTransition();
  const boks = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (q.trim().length < 2) { setFund(null); return; }
    const t = setTimeout(() => start(async () => { try { setFund(await soeg(q, sagId)); } catch { setFund([]); } }), 200);
    return () => clearTimeout(t);
  }, [q, sagId]);

  useEffect(() => {
    if (!aaben) return;
    const luk = (e: PointerEvent) => { if (!boks.current?.contains(e.target as Node)) setAaben(false); };
    window.addEventListener('pointerdown', luk);
    return () => window.removeEventListener('pointerdown', luk);
  }, [aaben]);

  const gaa = () => { setAaben(false); setQ(''); };
  const grupper = (['sag', 'dokument', 'kommentar'] as const).map((t) => ({ t, liste: (fund ?? []).filter((f) => f.type === t) })).filter((g) => g.liste.length);

  return (
    <div className="soeg" ref={boks}>
      <label>
        <MagnifyingGlass size={16} aria-hidden />
        <input type="search" value={q} placeholder="Søg i sager, dokumenter og kommentarer…" aria-label="Søg" autoComplete="off" spellCheck={false}
          onChange={(e) => { setQ(e.target.value); setAaben(true); }} onFocus={() => setAaben(true)}
          onKeyDown={(e) => {
            if (e.key === 'Escape') setAaben(false);
            if (e.key === 'Enter' && fund?.[0]) { router.push(fund[0].href); gaa(); }
          }} />
      </label>
      {aaben && q.trim().length >= 2 && (
        <div className="soeg-panel" role="region" aria-label="Søgeresultater" aria-live="polite">
          {grupper.map((g) => (
            <section key={g.t}>
              <h2>{OVERSKRIFT[g.t]}</h2>
              <ul>{g.liste.map((f, i) => (
                <li key={i}><Link href={f.href} onClick={gaa}><span>{f.titel}</span>{f.under && <span className="muted">{f.under}</span>}</Link></li>
              ))}</ul>
            </section>
          ))}
          {!grupper.length && <p className="muted">{soeger || fund === null ? 'Søger…' : `Intet fundet for "${q.trim()}".`}</p>}
        </div>
      )}
    </div>
  );
}
