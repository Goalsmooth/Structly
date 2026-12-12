import Link from 'next/link';
import { Topbar } from '@/components/Topbar';
import { supabaseServer } from '@/lib/supabase/server';
import { NySag } from './NySag';

export default async function Sager() {
  const sb = await supabaseServer();
  const { data: sager } = await sb.from('sager').select('id, navn, sagsnummer, adresse, opdateret').order('opdateret', { ascending: false });
  const dato = new Intl.DateTimeFormat('da-DK', { day: 'numeric', month: 'short', year: 'numeric' });

  return (
    <>
      <Topbar />
      <main className="page" style={{ display: 'grid', gap: 24 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <h1 style={{ flex: 1 }}>Sager</h1>
          <NySag />
        </div>
        {!sager?.length ? (
          <p className="muted">Ingen sager endnu. Opret den første med Ny sag.</p>
        ) : (
          <ul style={{ listStyle: 'none', margin: 0, padding: 0, borderTop: '1px solid var(--line)' }}>
            {sager.map((s) => (
              <li key={s.id} style={{ borderBottom: '1px solid var(--line)' }}>
                <Link href={`/sager/${s.id}`} style={{ display: 'grid', gridTemplateColumns: '2fr 1fr 2fr 120px', gap: 12, padding: '12px 4px', textDecoration: 'none' }}>
                  <strong style={{ fontWeight: 500 }}>{s.navn}</strong>
                  <span className="muted num">{s.sagsnummer ?? '–'}</span>
                  <span className="muted">{s.adresse ?? '–'}</span>
                  <span className="muted num" style={{ textAlign: 'right' }}>{dato.format(new Date(s.opdateret))}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </main>
    </>
  );
}
