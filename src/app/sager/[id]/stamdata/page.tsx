import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Topbar } from '@/components/Topbar';
import { supabaseServer } from '@/lib/supabase/server';
import type { Sag } from '@/lib/sag';
import { Stamdata } from '../Stamdata';

export default async function StamdataSide({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const sb = await supabaseServer();
  const { data: sag } = await sb.from('sager').select('*').eq('id', id).single<Sag>();
  if (!sag) notFound();

  return (
    <>
      <Topbar>
        <span className="muted">/</span><Link href={`/sager/${id}`}>{sag.navn}</Link>
        <span className="muted">/</span><span>Stamdata</span>
      </Topbar>
      <main className="page" style={{ maxWidth: 600 }}>
        <Stamdata sag={sag} />
      </main>
    </>
  );
}
