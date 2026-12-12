import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { ArrowRight } from '@phosphor-icons/react/ssr';
import { Fremdrift } from '@/components/Fremdrift';
import { adgang, db, medlemmer } from '@/lib/kontrol';
import { trinFor, visNavn, type Kontrol, type Medlem } from '@/lib/kontrol-felles';
import { Topbar } from '@/components/Topbar';
import { supabaseServer } from '@/lib/supabase/server';
import { ALLE_MAPPER, afkodNavn, uploadMappe } from '@/lib/mappestruktur';
import type { Sag } from '@/lib/sag';
import type { Upload, Version } from './sagsfiler';
import type { KontrolInfo } from './Stifinder';
import { SagVisning } from './SagVisning';
import { underskrifterPaaSag } from '@/lib/underskrift';
import { Personer } from './Personer';

// Sagens forside: dokumentlisten med status, og under fanen Filer stifinderen med mappestrukturen.
// Den åbne mappe står i adressen (?mappe=) og styres af stifinderen i browseren.
export default async function SagSide({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const sb = await supabaseServer();
  const a = await adgang(id);
  if (!a) notFound();
  // Kontrollanten ser kun kontroludgaverne.
  if (a.rolle === 'kontrollant') redirect(`/sager/${id}/kontrol`);
  const [{ data: sag }, { data: versioner }, uploads, kontrol, folk, underskrifter] = await Promise.all([
    Promise.resolve({ data: a.sag as Sag | null }),
    sb.from('dokumentversioner').select('kode, version, sti, kilde, oprettet, revision, revisionsdato')
      .eq('sag_id', id).order('version', { ascending: false }),
    hentUploads(sb, id),
    hentKontrolInfo(id),
    medlemmer(id).catch(() => [] as Medlem[]),
    underskrifterPaaSag(id),
  ]);
  if (!sag) notFound();
  const k = kontrol.kontrol;
  const kontrollant = folk.find((m) => m.rolle === 'kontrollant');
  const info: KontrolInfo = {
    status: k?.status ?? null,
    kontrollant: kontrollant ? visNavn(kontrollant.navn, kontrollant.email) : null,
    dokumenter: kontrol.dokumenter,
  };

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
          <Personer sagId={id} medlemmer={folk} ejer={a.rolle === 'ejer' ? 'dig' : null} />
          <Link className="btn" href={`/sager/${id}/stamdata`} title="Sagsoplysninger, klasser og ansvarlige, som flettes ind i alle dokumenter">Stamdata</Link>
        </div>
        {k && (
          <div className="card sag-kontrol">
            <Fremdrift trin={trinFor(k)} />
            <span className="tekst muted">
              {k.status === 'til_kontrol' ? `Hos ${info.kontrollant ?? 'kontrollanten'} · runde ${k.runde}`
                : k.status === 'rettelser' ? `${kontrol.aabne} ${kontrol.aabne === 1 ? 'kommentar venter' : 'kommentarer venter'} på svar`
                  : 'Kontrollen er godkendt, og kontrolskemaet er udgivet'}
            </span>
            <Link className={`btn${k.status === 'rettelser' ? ' primary' : ''}`} href={`/sager/${id}/kontrol`}>
              {k.status === 'rettelser' ? 'Besvar kommentarer' : 'Åbn kontrollen'}<ArrowRight size={16} aria-hidden />
            </Link>
          </div>
        )}
        <SagVisning sag={sag} versioner={(versioner ?? []) as Version[]} uploads={uploads} kontrol={info} aabne={kontrol.aabne} underskrifter={underskrifter} mig={a.bruger.id} />
      </main>
    </>
  );
}

/** Seneste kontrol, dens låste dokumenter og antal åbne kommentarer. Tåler, at migration 0010 ikke er kørt. */
async function hentKontrolInfo(id: string) {
  const { data: k } = await db().from('kontroller').select('*').eq('sag_id', id).order('nr', { ascending: false }).limit(1).maybeSingle<Kontrol>();
  if (!k) return { kontrol: null, dokumenter: [], aabne: 0 };
  const [{ data: d }, { count }] = await Promise.all([
    db().from('kontrol_dokumenter').select('kode, fil, version, kilde_aendret').eq('kontrol_id', k.id),
    db().from('kontrol_kommentarer').select('id', { count: 'exact', head: true }).eq('kontrol_id', k.id).eq('status', 'aaben'),
  ]);
  return { kontrol: k, dokumenter: (d ?? []) as KontrolInfo['dokumenter'], aabne: count ?? 0 };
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
