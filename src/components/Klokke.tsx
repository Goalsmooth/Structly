'use client';

// Notifikationer i platformen: klokken i topbjælken med antal ulæste og de seneste beskeder.
// Hentes direkte fra Supabase (RLS: kun egne). Opdateres hvert minut og når fanen får fokus igen.
import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Bell } from '@phosphor-icons/react';
import type { SupabaseClient } from '@supabase/supabase-js';

type N = { id: string; titel: string; tekst: string | null; link: string; laest: string | null; oprettet: string };

const tid = new Intl.DateTimeFormat('da-DK', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
let klient: Promise<SupabaseClient> | null = null;
const sb = () => (klient ??= import('@/lib/supabase/client').then((m) => m.supabaseBrowser()));

export function Klokke() {
  const router = useRouter();
  const [liste, setListe] = useState<N[]>([]);
  const [aaben, setAaben] = useState(false);
  const boks = useRef<HTMLDivElement>(null);
  const ulaeste = liste.filter((n) => !n.laest).length;

  async function hent() {
    const { data } = await (await sb()).from('notifikationer').select('id, titel, tekst, link, laest, oprettet')
      .order('oprettet', { ascending: false }).limit(20);
    if (data) setListe(data as N[]);
  }

  useEffect(() => {
    void hent();
    const t = setInterval(() => { if (document.visibilityState === 'visible') void hent(); }, 60000);
    const synlig = () => { if (document.visibilityState === 'visible') void hent(); };
    document.addEventListener('visibilitychange', synlig);
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', synlig); };
  }, []);

  useEffect(() => {
    if (!aaben) return;
    const luk = (e: PointerEvent) => { if (!boks.current?.contains(e.target as Node)) setAaben(false); };
    const tast = (e: KeyboardEvent) => { if (e.key === 'Escape') setAaben(false); };
    window.addEventListener('pointerdown', luk);
    window.addEventListener('keydown', tast);
    return () => { window.removeEventListener('pointerdown', luk); window.removeEventListener('keydown', tast); };
  }, [aaben]);

  async function laes(ids: string[]) {
    if (!ids.length) return;
    const nu = new Date().toISOString();
    setListe((l) => l.map((n) => (ids.includes(n.id) ? { ...n, laest: nu } : n)));
    await (await sb()).from('notifikationer').update({ laest: nu }).in('id', ids);
  }

  return (
    <div className="klokke" ref={boks}>
      <button className="btn ikon" aria-label={ulaeste ? `Notifikationer, ${ulaeste} ulæste` : 'Notifikationer'} aria-expanded={aaben}
        aria-haspopup="true" onClick={() => { setAaben(!aaben); if (!aaben) void hent(); }}>
        <Bell size={20} aria-hidden weight={ulaeste ? 'fill' : 'regular'} />
        {ulaeste > 0 && <span className="klokke-tal" aria-hidden>{ulaeste > 9 ? '9+' : ulaeste}</span>}
      </button>
      {aaben && (
        <div className="klokke-panel" role="dialog" aria-label="Notifikationer">
          <header>
            <strong>Notifikationer</strong>
            {ulaeste > 0 && <button className="btn lille" onClick={() => laes(liste.filter((n) => !n.laest).map((n) => n.id))}>Markér alle som læst</button>}
          </header>
          {liste.length ? (
            <ul>
              {liste.map((n) => (
                <li key={n.id}>
                  <a href={n.link} className={n.laest ? '' : 'ulaest'}
                    onClick={(e) => { e.preventDefault(); void laes([n.id]); setAaben(false); router.push(n.link); }}>
                    <strong>{n.titel}</strong>
                    {n.tekst && <span className="muted">{n.tekst}</span>}
                    <time className="muted num" dateTime={n.oprettet}>{tid.format(new Date(n.oprettet))}</time>
                  </a>
                </li>
              ))}
            </ul>
          ) : <p className="muted">Ingen notifikationer endnu. Du får besked her, når nogen sender dig noget til kontrol eller besvarer dine kommentarer.</p>}
        </div>
      )}
    </div>
  );
}
