import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Topbar } from '@/components/Topbar';
import { supabaseServer } from '@/lib/supabase/server';
import { DOKUMENTER } from '@/lib/dokumenter';
import type { Sag } from '@/lib/sag';
import { Stamdata } from './Stamdata';

export default async function SagSide({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const sb = await supabaseServer();
  const { data: sag } = await sb.from('sager').select('*').eq('id', id).single<Sag>();
  if (!sag) notFound();
  const { data: versioner } = await sb.from('dokumentversioner').select('kode, version, oprettet').eq('sag_id', id).order('version', { ascending: false });
  const seneste = new Map<string, { version: number; oprettet: string }>();
  for (const v of versioner ?? []) if (!seneste.has(v.kode)) seneste.set(v.kode, v);
  const dato = new Intl.DateTimeFormat('da-DK', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

  return (
    <>
      <Topbar><span className="muted">/</span><span>{sag.navn}</span></Topbar>
      <main className="page" style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) 380px', gap: 24, alignItems: 'start' }}>
        <section>
          <h1 style={{ marginBottom: 4 }}>{sag.navn}</h1>
          <p className="muted" style={{ margin: '0 0 20px' }}>{[sag.sagsnummer, sag.adresse].filter(Boolean).join(' · ') || 'Udfyld stamdata til højre'}</p>
          {(['A', 'B'] as const).map((serie) => (
            <div key={serie} style={{ marginBottom: 24 }}>
              <h2>{serie === 'A' ? 'A-serie — konstruktionsdokumentation' : 'B-serie — kontroldokumentation'}</h2>
              <ul style={{ listStyle: 'none', margin: 0, padding: 0, borderTop: '1px solid var(--line)' }}>
                {DOKUMENTER.filter((d) => d.serie === serie).map((d) => {
                  const v = seneste.get(d.kode);
                  return (
                    <li key={d.kode} style={{ borderBottom: '1px solid var(--line)' }}>
                      <Link href={`/sager/${id}/${encodeURIComponent(d.kode)}`} title={`Åbner ${d.kode} i editoren`}
                        style={{ display: 'grid', gridTemplateColumns: '64px 1fr auto', gap: 12, padding: '11px 4px', textDecoration: 'none' }}>
                        <span className="num" style={{ fontWeight: 600 }}>{d.kode}</span>
                        <span>{d.titel}</span>
                        <span className="muted num">{v ? `Version ${v.version} · ${dato.format(new Date(v.oprettet))}` : 'Ikke startet'}</span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </section>
        <Stamdata sag={sag} />
      </main>
    </>
  );
}
