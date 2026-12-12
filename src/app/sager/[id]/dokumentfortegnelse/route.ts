// A0 Dokumentfortegnelse til download, bygget ud fra sagens redigerbare dokumentliste (/sager/[id]/dokumentliste).
// Standard er Excel i firmaets skabelon; ?format=docx giver Word og ?format=pdf giver PDF.
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { supabaseServer } from '@/lib/supabase/server';
import { a0Filnavn, beregnRaekker, hentDokumentliste } from '@/lib/dokumentliste';
import { a0Pdf, a0Word } from '@/lib/dokumentliste-eksport';
import { a0Excel } from '@/lib/dokumentliste-excel';
import type { Sag } from '@/lib/sag';
import { firmaLayoutForSag } from '@/lib/firma';

export const runtime = 'nodejs';

/** A0-skabelonen læses fra disken; findes den ikke blandt serverens filer, hentes den over HTTP. */
async function skabelon(req: Request): Promise<Buffer | ArrayBuffer> {
  try {
    return await readFile(path.join(process.cwd(), 'public/templates/A0.xlsx'));
  } catch {
    const tpl = await fetch(new URL('/templates/A0.xlsx', req.url), { headers: { cookie: req.headers.get('cookie') ?? '' } });
    if (!tpl.ok) throw new Error('A0-skabelonen kunne ikke hentes');
    return tpl.arrayBuffer();
  }
}

const TYPER = {
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  pdf: 'application/pdf',
} as const;

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const format = (new URL(req.url).searchParams.get('format') ?? 'xlsx') as keyof typeof TYPER;
  if (!(format in TYPER)) return new Response('Ukendt format', { status: 400 });
  const sb = await supabaseServer();
  const [{ data: sag }, liste] = await Promise.all([sb.from('sager').select('*').eq('id', id).single<Sag>(), hentDokumentliste(sb, id).catch((e: Error) => e)]);
  if (!sag) return new Response('Sagen findes ikke', { status: 404 });
  if (liste instanceof Error) return new Response(liste.message, { status: 500 });
  const idag = new Date().toISOString().slice(0, 10);
  const data = { sag, raekker: beregnRaekker(sag, liste, idag), firmaer: liste.firmaer, idag };
  const navn = a0Filnavn(sag.sagsnummer);

  let fil: Buffer;
  try {
    if (format === 'xlsx') {
      fil = await a0Excel(await skabelon(req), data, await firmaLayoutForSag(id));
    } else {
      fil = await a0Word(data);
      if (format === 'pdf') fil = await a0Pdf(fil, navn);
    }
  } catch (e) {
    return new Response(`A0 kunne ikke dannes: ${e instanceof Error ? e.message : 'ukendt fejl'}`, { status: 500 });
  }
  return new Response(new Uint8Array(fil), {
    headers: {
      'content-type': TYPER[format],
      'content-disposition': `attachment; filename*=UTF-8''${encodeURIComponent(`${navn}.${format}`)}`,
    },
  });
}
