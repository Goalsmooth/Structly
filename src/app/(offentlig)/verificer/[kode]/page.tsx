import type { Metadata } from 'next';
import Link from 'next/link';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { ROLLE_TEKST, renKode, underskriftTid, visKode, type Underskrift } from '@/lib/underskrift-felles';
import { FilTjek } from '../FilTjek';

export const metadata: Metadata = { title: 'Underskrifter – Structly', robots: { index: false } };
export const dynamic = 'force-dynamic';

// Underskrifterne bag én kontrolkode. Viser kun det, der også står på underskriftssiden i PDF'en.
export default async function Underskrifter({ params, searchParams }: {
  params: Promise<{ kode: string }>; searchParams: Promise<{ fil?: string }>;
}) {
  const kode = renKode(decodeURIComponent((await params).kode));
  const fil = (await searchParams).fil === 'ok' ? 'ok' : null;
  const { data } = kode.length === 10
    ? await supabaseAdmin().from('underskrifter')
      .select('sag_navn, sagsnummer, dokument_navn, revision, rolle, navn, oprettet, sha256')
      .eq('verifikation', kode).order('oprettet')
    : { data: null };
  const liste = (data ?? []) as Pick<Underskrift, 'sag_navn' | 'sagsnummer' | 'dokument_navn' | 'revision' | 'rolle' | 'navn' | 'oprettet' | 'sha256'>[];

  if (!liste.length) {
    return (
      <section className="off-bredde off-sidehoved vf">
        <h1>Ukendt kontrolkode</h1>
        <p className="off-intro">Der findes ingen underskrift med koden {kode ? visKode(kode) : ''}. Tjek, at koden er skrevet rigtigt.</p>
        <p style={{ marginTop: 24 }}><Link className="off-knap" href="/verificer">Prøv igen</Link></p>
      </section>
    );
  }
  const f = liste[0];
  return (
    <>
      <section className="off-bredde off-sidehoved">
        <p className="vf-kode num">Kontrolkode {visKode(kode)}</p>
        <h1 className="vf-titel">{f.dokument_navn}</h1>
        <p className="off-intro">
          {[f.sagsnummer, f.sag_navn].filter(Boolean).join(' – ')} · {f.revision === '-' ? 'første udgivelse' : `revision ${f.revision}`}
        </p>
      </section>
      <section className="off-bredde vf">
        <ul className="vf-liste">
          {liste.map((u, i) => (
            <li key={i} className="off-boks">
              <span className="vf-rolle">{ROLLE_TEKST[u.rolle]}</span>
              <strong className="vf-navn">{u.navn}</strong>
              <span>Underskrevet {underskriftTid(u.oprettet)}</span>
              <span className="vf-note">Identitet bekræftet med adgangskode til personens Structly-konto</span>
            </li>
          ))}
        </ul>
        <FilTjek aftryk={liste.map((u) => ({ sha256: u.sha256, navn: u.navn }))} start={fil} />
      </section>
    </>
  );
}
