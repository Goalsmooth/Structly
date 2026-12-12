import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Topbar } from '@/components/Topbar';
import { supabaseServer } from '@/lib/supabase/server';
import { ALLE_MAPPER, afkodNavn, uploadMappe } from '@/lib/mappestruktur';
import type { Sag } from '@/lib/sag';
import type { Upload, Version } from './sagsfiler';
import { Stifinder } from './Stifinder';

// Sagens forside er stifinderen: den faste mappestruktur med dokumenter og egne filer.
// Den åbne mappe står i adressen (?mappe=) og styres af stifinderen i browseren.
export default async function SagSide({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const sb = await supabaseServer();
  const [{ data: sag }, { data: versioner }, uploads] = await Promise.all([
    sb.from('sager').select('*').eq('id', id).single<Sag>(),
    sb.from('dokumentversioner').select('kode, version, sti, kilde, oprettet, revision, revisionsdato')
      .eq('sag_id', id).order('version', { ascending: false }),
    hentUploads(sb, id),
  ]);
  if (!sag) notFound();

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
        <Stifinder sag={sag} versioner={(versioner ?? []) as Version[]} uploads={uploads} />
      </main>
    </>
  );
}

type Sb = Awaited<ReturnType<typeof supabaseServer>>;

/**
 * Alle uploadede filer i sagens mapper. Ét kald til databasefunktionen sagsfiler (migration 0008)
 * i stedet for ét storage-kald pr. mappe. Er migrationen ikke kørt endnu, bruges de gamle kald.
 */
async function hentUploads(sb: Sb, id: string): Promise<Upload[]> {
  const mappeFraSti = new Map(ALLE_MAPPER.map((m) => [uploadMappe(id, m), m]));
  const { data, error } = await sb.rpc('sagsfiler', { p_sag: id });
  if (!error && data) {
    const uploads: Upload[] = [];
    for (const f of data as { name: string; stoerrelse: number; aendret: string | null }[]) {
      const i = f.name.lastIndexOf('/');
      const mappe = mappeFraSti.get(f.name.slice(0, i));
      if (mappe) uploads.push({ mappe, navn: afkodNavn(f.name.slice(i + 1)), stoerrelse: Number(f.stoerrelse) || 0, aendret: f.aendret });
    }
    return uploads;
  }
  const uploads: Upload[] = [];
  await Promise.all(ALLE_MAPPER.map(async (m) => {
    const { data } = await sb.storage.from('dokumenter').list(uploadMappe(id, m), { limit: 1000 });
    for (const f of data ?? []) {
      if (f.id) uploads.push({ mappe: m, navn: afkodNavn(f.name), stoerrelse: f.metadata?.size ?? 0, aendret: f.updated_at ?? f.created_at ?? null });
    }
  }));
  return uploads;
}
