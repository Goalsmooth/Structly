'use client';

import { useEffect, useRef, useState } from 'react';

/**
 * Knap, der folder et lille panel ud med en valgfri revisionsnote, før der udgives.
 * Erstatter browserens prompt-vindue, som ser fremmed ud og blokerer siden.
 */
export function UdgivKnap({ label, overskrift, disabled, primary, title, onUdgiv }: {
  label: string; overskrift: string; disabled?: boolean; primary?: boolean; title?: string; onUdgiv: (note: string) => void;
}) {
  const [aaben, setAaben] = useState(false);
  const [note, setNote] = useState('');
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!aaben) return;
    const klik = (e: PointerEvent) => { if (!ref.current?.contains(e.target as Node)) setAaben(false); };
    const tast = (e: KeyboardEvent) => { if (e.key === 'Escape') setAaben(false); };
    window.addEventListener('pointerdown', klik);
    window.addEventListener('keydown', tast);
    return () => { window.removeEventListener('pointerdown', klik); window.removeEventListener('keydown', tast); };
  }, [aaben]);

  return (
    <div className="pop" ref={ref}>
      <button className={primary ? 'btn primary' : 'btn'} disabled={disabled} title={title} aria-expanded={aaben}
        onClick={() => setAaben(!aaben)}>{label}</button>
      {aaben && (
        <form className="pop-panel" aria-label={overskrift}
          onSubmit={(e) => { e.preventDefault(); setAaben(false); onUdgiv(note.trim()); setNote(''); }}>
          <strong>{overskrift}</strong>
          <label className="f"><span>Hvad er ændret? (valgfri, vises i A0)</span>
            <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Fx Opdaterede laster i afsnit 2.3…" autoFocus />
          </label>
          <div className="knapper">
            <button type="button" className="btn" onClick={() => setAaben(false)}>Annullér</button>
            <button type="submit" className="btn primary" disabled={disabled}>{label}</button>
          </div>
        </form>
      )}
    </div>
  );
}
