import { notFound } from 'next/navigation';
import { Topbar } from '@/components/Topbar';
import { supabaseServer } from '@/lib/supabase/server';
import { ALLE_MAPPER, afkodNavn, uploadMappe } from '@/lib/mappestruktur';
import type { Sag } from '@/lib/sag';
import Link from 'next/link';
import { MappeVisning, type Upload, type Version } from './MappeVisning';

export default async function Filer({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const sb = await supabaseServer();
  const uploads: Upload[] = [];
  const [{ data: sag }, { data: versioner }] = await Promise.all([
    sb.from('sager').select('*').eq('id', id).single<Sag>(),
    sb.from('dokumentversioner')
      .select('kode, version, sti, kilde, revision, revisionsdato').eq('sag_id', id).order('version', { ascending: false }),
    ...ALLE_MAPPER.map(async (mappe) => {
      const { data } = await sb.storage.from('dokumenter').list(uploadMappe(id, mappe), { limit: 1000 });
      for (const f of data ?? []) if (f.id) uploads.push({ mappe, navn: afkodNavn(f.name), stoerrelse: f.metadata?.size ?? 0 });
    }),
  ]);
  if (!sag) notFound();

  return (
    <>
      <Topbar>
        <span className="muted">/</span><Link href={`/sager/${id}`}>{sag.navn}</Link>
        <span className="muted">/</span><span>Mapper og filer</span>
      </Topbar>
      <main className="page">
        <MappeVisning sag={sag} versioner={(versioner ?? []) as Version[]} uploads={uploads} />
      </main>
    </>
  );
}
