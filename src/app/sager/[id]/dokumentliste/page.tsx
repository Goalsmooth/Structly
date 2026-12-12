import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { Topbar } from '@/components/Topbar';
import { supabaseServer } from '@/lib/supabase/server';
import { beregnRaekker, hentDokumentliste, manglendeStructly, tjekMangler } from '@/lib/dokumentliste';
import type { Sag } from '@/lib/sag';
import { Dokumentliste } from './Dokumentliste';
import { SagFaner } from '../SagFaner';

export default async function DokumentlisteSide({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const sb = await supabaseServer();
  const [{ data: sag }, { data: kontrollant }] = await Promise.all([
    sb.from('sager').select('*').eq('id', id).single<Sag>(),
    sb.rpc('har_rolle', { p_sag: id, p_rolle: 'kontrollant' }),
  ]);
  if (kontrollant === true) redirect(`/sager/${id}/kontrol`);
  if (!sag) notFound();
  const data = await hentDokumentliste(sb, id);
  const idag = new Date().toISOString().slice(0, 10);
  const raekker = beregnRaekker(sag, data, idag);

  return (
    <>
      <Topbar>
        <span className="muted">/</span><Link href={`/sager/${id}`}>{sag.navn}</Link>
        <span className="muted">/</span><span>A0 Dokumentfortegnelse</span>
      </Topbar>
      <div className="page" style={{ maxWidth: 1360, paddingBottom: 0, marginBottom: -12 }}><SagFaner sagId={id} aktiv="a0" /></div>
      <Dokumentliste sag={sag} raekker={raekker} firmaer={data.firmaer} tjek={tjekMangler(sag.kk, raekker)}
        manglende={manglendeStructly(data.poster).map((d) => ({ kode: d.kode, titel: d.titel }))} idag={idag} />
    </>
  );
}
