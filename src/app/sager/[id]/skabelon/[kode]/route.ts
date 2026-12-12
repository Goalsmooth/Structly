// Et ikke startet dokument: skabelonen med sagens stamdata og firmaets logo, farve og brevpapir.
// Bruges, når hele sagen hentes som ZIP i browseren (sagsfiler.ts).
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { supabaseServer } from '@/lib/supabase/server';
import { findDokument } from '@/lib/dokumenter';
import { udfyldFelter } from '@/lib/felter';
import { firmaLayoutForSag } from '@/lib/firma';
import { feltvaerdier, type Sag } from '@/lib/sag';

export const runtime = 'nodejs';

export async function GET(_req: Request, { params }: { params: Promise<{ id: string; kode: string }> }) {
  const { id, kode } = await params;
  if (!findDokument(kode)) return new Response('Ukendt dokument', { status: 404 });
  const { data: sag } = await (await supabaseServer()).from('sager').select('*').eq('id', id).single<Sag>();
  if (!sag) return new Response('Sagen findes ikke', { status: 404 });
  const [skabelon, firma] = await Promise.all([
    readFile(path.join(process.cwd(), 'public', 'templates', `${kode}.docx`)),
    firmaLayoutForSag(id),
  ]);
  const fil = await udfyldFelter(skabelon, feltvaerdier(sag), firma);
  return new Response(new Uint8Array(fil), {
    headers: { 'content-type': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'cache-control': 'private, no-store' },
  });
}
