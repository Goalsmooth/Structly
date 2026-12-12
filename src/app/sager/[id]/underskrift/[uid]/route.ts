import { NextResponse } from 'next/server';
import { adgang, db } from '@/lib/kontrol';
import { maaUnderskrive, pdfNavn } from '@/lib/underskrift';

// Henter en underskrevet PDF. Alle med adgang til sagen kan hente den; kontrollanten kun kontrolskemaet.
export async function GET(_: Request, { params }: { params: Promise<{ id: string; uid: string }> }) {
  const { id, uid } = await params;
  const a = await adgang(id);
  if (!a || !/^[0-9a-f-]{36}$/i.test(uid)) return new NextResponse('Ikke fundet', { status: 404 });
  const { data: u } = await db().from('underskrifter').select('kode, revision, pdf_sti').eq('id', uid).eq('sag_id', id)
    .maybeSingle<{ kode: string; revision: string; pdf_sti: string }>();
  if (!u || !maaUnderskrive(a, u.kode)) return new NextResponse('Ikke fundet', { status: 404 });
  const { data, error } = await db().storage.from('dokumenter')
    .createSignedUrl(u.pdf_sti, 60, { download: pdfNavn(a.sag.sagsnummer, u.kode, u.revision) });
  if (error || !data) return new NextResponse('PDF’en kunne ikke hentes', { status: 500 });
  return NextResponse.redirect(data.signedUrl);
}
