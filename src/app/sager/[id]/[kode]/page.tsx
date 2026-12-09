import { notFound } from 'next/navigation';
import { supabaseServer } from '@/lib/supabase/server';
import { findDokument } from '@/lib/dokumenter';
import type { Sag } from '@/lib/sag';
import { EditorSide } from './EditorSide';

export default async function Dokument({ params }: { params: Promise<{ id: string; kode: string }> }) {
  const { id, kode: raw } = await params;
  const dok = findDokument(decodeURIComponent(raw));
  if (!dok) notFound();
  const sb = await supabaseServer();
  const { data: sag } = await sb.from('sager').select('*').eq('id', id).single<Sag>();
  if (!sag) notFound();
  const { data: { user } } = await sb.auth.getUser();
  const { data: seneste } = await sb.from('dokumentversioner').select('version, sti, kilde, note')
    .eq('sag_id', id).eq('kode', dok.kode).order('version', { ascending: false }).limit(1).maybeSingle();
  const { data: udgivet } = await sb.from('dokumentversioner').select('revision, revisionsdato')
    .eq('sag_id', id).eq('kode', dok.kode).not('revision', 'is', null).order('version', { ascending: false }).limit(1).maybeSingle();

  return <EditorSide sag={sag} kode={dok.kode} titel={dok.titel} seneste={seneste} udgivet={udgivet} bruger={user?.email ?? 'Bruger'} />;
}
