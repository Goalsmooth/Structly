import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Topbar } from '@/components/Topbar';
import { supabaseServer } from '@/lib/supabase/server';
import { ALLE_MAPPER, afkodNavn, uploadMappe } from '@/lib/mappestruktur';
import type { Sag } from '@/lib/sag';
import type { Upload, Version } from './sagsfiler';
import { Stifinder } from './Stifinder';

// Sagens forside er stifinderen: den faste mappestruktur med dokumenter og egne filer.
export default async function SagSide({ params, searchParams }: {
  params: Promise<{ id: string }>; searchParams: Promise<{ mappe?: string }>;
}) {
  const [{ id }, { mappe }] = await Promise.all([params, searchParams]);
  const sb = await supabaseServer();
  const uploads: Upload[] = [];
  const [{ data: sag }, { data: versioner }] = await Promise.all([
    sb.from('sager').select('*').eq('id', id).single<Sag>(),
    sb.from('dokumentversioner').select('kode, version, sti, kilde, oprettet, revision, revisionsdato')
      .eq('sag_id', id).order('version', { ascending: false }),
    ...ALLE_MAPPER.map(async (m) => {
      const { data } = await sb.storage.from('dokumenter').list(uploadMappe(id, m), { limit: 1000 });
      for (const f of data ?? []) {
        if (f.id) uploads.push({ mappe: m, navn: afkodNavn(f.name), stoerrelse: f.metadata?.size ?? 0, aendret: f.updated_at ?? f.created_at ?? null });
      }
    }),
  ]);
  if (!sag) notFound();
  const aktuel = mappe && ALLE_MAPPER.includes(mappe) ? mappe : '';

  return (
    <>
      <Topbar><span className="muted">/</span><span>{sag.navn}</span></Topbar>
      <main className="page" style={{ maxWidth: 1120 }}>
        <div style={{ display: 'flex', alignItems: 'flex-end', gap: 12, flexWrap: 'wrap', marginBottom: 16 }}>
          <div style={{ flex: 1 }}>
            <h1>{sag.navn}</h1>
            <p className="muted" style={{ margin: '2px 0 0' }}>
              {[sag.sagsnummer, sag.adresse].filter(Boolean).join(' · ') || <>Ingen stamdata endnu. <Link href={`/sager/${id}/stamdata`}>Udfyld stamdata</Link></>}
            </p>
          </div>
          <Link className="btn" href={`/sager/${id}/stamdata`} title="Sagsoplysninger, klasser og ansvarlige, som flettes ind i alle dokumenter">Stamdata</Link>
        </div>
        <Stifinder sag={sag} versioner={(versioner ?? []) as Version[]} uploads={uploads} mappe={aktuel} />
      </main>
    </>
  );
}
