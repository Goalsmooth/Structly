import { notFound } from 'next/navigation';
import { adgang, db, ejerEmail, erUdfoerende, hentKontrol, medlemmer, SKEMA } from '@/lib/kontrol';
import { DOKUMENTER } from '@/lib/dokumenter';
import { afkodNavn, ALLE_MAPPER, uploadMappe } from '@/lib/mappestruktur';
import { supabaseServer } from '@/lib/supabase/server';
import { KontrolSide } from './KontrolSide';
import { underskrifterFor } from '@/lib/underskrift-felles';
import { underskrifterPaaSag } from '@/lib/underskrift';
import type { Upload, Version } from '../sagsfiler';

export const metadata = { title: 'Kontrol – Structly' };

// Kontrolforløbet: samme skærm for kontrollant og udførende. Rollen afgør, hvad man kan.
export default async function Kontrol({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const a = await adgang(id);
  if (!a) notFound();
  const udf = erUdfoerende(a);
  const sb = await supabaseServer();
  const [data, folk, ejer, versioner, uploads, skemaRev, underskrifter] = await Promise.all([
    hentKontrol(id),
    medlemmer(id),
    ejerEmail(a.sag.ejer),
    udf ? sb.from('dokumentversioner').select('kode, version').eq('sag_id', id).order('version', { ascending: false }).then((r) => (r.data ?? []) as Pick<Version, 'kode' | 'version'>[]) : [],
    udf ? sb.rpc('sagsfiler', { p_sag: id }).then((r) => (r.data ?? []) as { name: string; aendret: string | null }[]) : [],
    db().from('dokumentversioner').select('version, revision').eq('sag_id', id).eq('kode', SKEMA).not('revision', 'is', null)
      .order('version', { ascending: false }).limit(1).maybeSingle<{ version: number; revision: string }>().then((r) => r.data),
    underskrifterPaaSag(id),
  ]);

  // Signerede adresser til de låste PDF-udgaver (gyldige i 4 timer).
  const stier = data.dokumenter.flatMap((d) => [d.pdf_sti, d.forrige_pdf_sti]).filter((s): s is string => !!s);
  const urls: Record<string, string> = {};
  if (stier.length) {
    const { data: s } = await db().storage.from('dokumenter').createSignedUrls(stier, 60 * 60 * 4);
    for (const x of s ?? []) if (x.path && x.signedUrl) urls[x.path] = x.signedUrl;
  }
  // Notifikationer om sagen er set, når siden åbnes.
  void db().from('notifikationer').update({ laest: new Date().toISOString() }).eq('modtager', a.bruger.id).eq('sag_id', id).is('laest', null).then(() => {});

  const afsnit = Object.fromEntries(DOKUMENTER.map((d) => [d.kode, d.afsnit.map((x) => ({ nr: x.nr, titel: x.titel }))]));
  const ups: Upload[] = [];
  const mapper = new Map(ALLE_MAPPER.map((m) => [uploadMappe(id, m), m]));
  for (const f of uploads) {
    const i = f.name.lastIndexOf('/');
    const m = mapper.get(f.name.slice(0, i));
    if (m) ups.push({ mappe: m, navn: afkodNavn(f.name.slice(i + 1)), stoerrelse: 0, aendret: f.aendret });
  }

  return (
    <KontrolSide
      sag={{ id: a.sag.id, navn: a.sag.navn }}
      rolle={a.rolle}
      mig={a.bruger.id}
      kontrol={data.kontrol}
      dokumenter={data.dokumenter.map((d) => ({ ...d, url: urls[d.pdf_sti] ?? '', forrigeUrl: d.forrige_pdf_sti ? urls[d.forrige_pdf_sti] ?? null : null }))}
      kommentarer={data.kommentarer}
      medlemmer={folk}
      ejer={{ email: ejer, navn: a.sag.udfoert_af }}
      afsnit={afsnit}
      versioner={versioner}
      uploads={ups}
      skema={skemaRev ? { revision: skemaRev.revision, underskrifter: underskrifterFor(underskrifter, SKEMA, skemaRev.version) } : null}
    />
  );
}
