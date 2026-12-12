import { notFound, redirect } from 'next/navigation';
import { headers } from 'next/headers';
import { preconnect, preload } from 'react-dom';
import { supabaseServer } from '@/lib/supabase/server';
import { findDokument } from '@/lib/dokumenter';
import { forberedEditor } from '@/lib/editor-forbered';
import { ONLYOFFICE_URL } from '@/lib/onlyoffice';
import type { Sag } from '@/lib/sag';
import { EditorSide } from './EditorSide';

export default async function Dokument({ params }: { params: Promise<{ id: string; kode: string }> }) {
  const { id, kode: raw } = await params;
  const dok = findDokument(decodeURIComponent(raw));
  if (!dok) notFound();
  // Browseren begynder at hente editoren med det samme, mens serveren gør dokumentet klar.
  if (ONLYOFFICE_URL) {
    preconnect(ONLYOFFICE_URL);
    preload(`${ONLYOFFICE_URL}/web-apps/apps/api/documents/api.js`, { as: 'script' });
  }
  const sb = await supabaseServer();
  // Alle opslag samtidig i stedet for efter hinanden.
  const [{ data: sag }, { data: claims }, { data: seneste }, { data: udgivet }, h, { data: kontrollant }] = await Promise.all([
    sb.from('sager').select('*').eq('id', id).single<Sag>(),
    sb.auth.getClaims(),
    sb.from('dokumentversioner').select('version, sti, kilde, note')
      .eq('sag_id', id).eq('kode', dok.kode).order('version', { ascending: false }).limit(1).maybeSingle(),
    sb.from('dokumentversioner').select('revision, revisionsdato')
      .eq('sag_id', id).eq('kode', dok.kode).not('revision', 'is', null).order('version', { ascending: false }).limit(1).maybeSingle(),
    headers(),
    sb.rpc('har_rolle', { p_sag: id, p_rolle: 'kontrollant' }),
  ]);
  // Kontrollanten ser kun de låste kontroludgaver.
  if (kontrollant === true) redirect(`/sager/${id}/kontrol`);
  if (!sag) notFound();
  const email = (claims?.claims?.email as string | undefined) ?? 'Bruger';
  const filnavn = `${sag.sagsnummer || 'sag'}_C05_${dok.kode} ${dok.titel}_N01`;

  // Ikke awaited: siden vises straks, og editorens opsætning streames til browseren, når den er klar.
  const opsaetning = forberedEditor({
    sag, kode: dok.kode, sti: seneste?.sti ?? null, rev: udgivet, filnavn,
    bruger: { id: String(claims?.claims?.sub ?? ''), email },
    origin: `${h.get('x-forwarded-proto') ?? 'https'}://${h.get('host')}`,
  });

  return <EditorSide sag={sag} kode={dok.kode} titel={dok.titel} filnavn={filnavn} seneste={seneste} udgivet={udgivet}
    opsaetning={opsaetning} serverUrl={ONLYOFFICE_URL} />;
}
