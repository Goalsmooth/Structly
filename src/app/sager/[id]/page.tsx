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
  const [{ data: sag }, { data: versioner }] = await Promise.all([
    sb.from('sager').select('*').eq('id', id).single<Sag>(),
    sb.from('dokumentversioner').select('kode, version, oprettet, revision, kilde').eq('sag_id', id).order('version', { ascending: false }),
  ]);
  if (!sag) notFound();
  const seneste = new Map<string, { version: number; oprettet: string; kilde: string }>();
  const rev = new Map<string, string>();
  for (const v of versioner ?? []) {
    if (!seneste.has(v.kode)) seneste.set(v.kode, v);
    if (v.revision && !rev.has(v.kode)) rev.set(v.kode, v.revision);
  }
  const dato = new Intl.DateTimeFormat('da-DK', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

  return (
    <>
      <Topbar><span className="muted">/</span><span>{sag.navn}</span></Topbar>
      <main className="page" style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) 380px', gap: 24, alignItems: 'start' }}>
        <section>
          <h1 style={{ marginBottom: 4 }}>{sag.navn}</h1>
          <p className="muted" style={{ margin: '0 0 12px' }}>{[sag.sagsnummer, sag.adresse].filter(Boolean).join(' · ') || 'Udfyld stamdata til højre'}</p>
          <a className="btn" href={`/sager/${id}/dokumentfortegnelse`} style={{ marginBottom: 16, marginLeft: -12 }}
            title="Henter A0 Dokumentfortegnelse udfyldt med dokumenternes revisioner">Hent A0 Dokumentfortegnelse (Excel)</a>
          <Link className="btn" href={`/sager/${id}/filer`} style={{ marginBottom: 16 }}
            title="Viser sagens mappestruktur, uploadede filer og download af hele strukturen">Mapper og filer</Link>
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
                        <span className="muted num">
                          {v?.kilde === 'ai' && <span style={{ color: '#8a5a00', marginRight: 8 }}>AI-udkast</span>}
                          {rev.has(d.kode) && <span style={{ marginRight: 8 }}>Rev. {rev.get(d.kode)}</span>}
                          {v ? `Version ${v.version} · ${dato.format(new Date(v.oprettet))}` : 'Ikke startet'}
                        </span>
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
