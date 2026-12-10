// Henter den eksporterede DOCX fra Document Server (downloadAs) og sender den videre til browseren.
// Kun adresser på vores egen Document Server tillades.
import { NextResponse, type NextRequest } from 'next/server';
import { ONLYOFFICE_URL } from '@/lib/onlyoffice';

export const runtime = 'nodejs';

export async function POST(req: NextRequest) {
  const { url } = (await req.json()) as { url?: string };
  if (!ONLYOFFICE_URL || !url || new URL(url).origin !== new URL(ONLYOFFICE_URL).origin) {
    return NextResponse.json({ fejl: 'Ugyldig adresse' }, { status: 400 });
  }
  const r = await fetch(url);
  if (!r.ok) return NextResponse.json({ fejl: `Document Server svarede ${r.status}` }, { status: 502 });
  return new Response(r.body, { headers: { 'Content-Type': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' } });
}
