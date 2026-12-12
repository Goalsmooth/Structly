// Eksempel på firmaets dokumenter: A1.1 med firmaets logo, farve og brevpapir og en tænkt sag.
// Standard er et billede af forsiden og side 2 (til siden "Firma"); ?format=docx giver Word-filen.
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { supabaseServer } from '@/lib/supabase/server';
import { firmaLayout } from '@/lib/firma';
import { udfyldFelter } from '@/lib/felter';
import { tilPdf } from '@/lib/pdf-konvertering';
import { pdfSomPng } from '@/lib/pdf-billede';

export const runtime = 'nodejs';
export const maxDuration = 60;

const EKSEMPEL: Record<string, string> = {
  Sagsnavn: 'Eksempelsag – Tagboligudvidelse', Sagsnummer: '26-001', Adresse: 'Eksempelvej 12, 8000 Aarhus C', Matrikel: '123a',
  Dato: '12-12-2026', Revision: '-', Revisionsdato: '-', CC: 'CC2', KK: 'KK2', EXC: 'EXC2', AA: 'CC2',
};

export async function GET(req: Request) {
  const { data } = await (await supabaseServer()).auth.getUser();
  if (!data.user) return new Response('Ikke logget ind', { status: 401 });
  const docx = await udfyldFelter(await readFile(path.join(process.cwd(), 'public/templates/A1.1.docx')), EKSEMPEL, await firmaLayout(data.user.id));
  if (new URL(req.url).searchParams.get('format') === 'docx') {
    return new Response(new Uint8Array(docx), {
      headers: {
        'content-type': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        'content-disposition': `attachment; filename*=UTF-8''${encodeURIComponent('Eksempel A1.1 Konstruktionsgrundlag.docx')}`,
        'cache-control': 'private, no-store',
      },
    });
  }
  try {
    const pdf = new Uint8Array(await tilPdf(docx, 'docx', 'Eksempel'));
    const sider = await Promise.all([1, 2].map((s) => pdfSomPng(pdf, s, null, 700)));
    const { createCanvas, loadImage } = await import('@napi-rs/canvas');
    const billeder = await Promise.all(sider.map((s) => loadImage(Buffer.from(s.png))));
    const luft = 24;
    const c = createCanvas(billeder.reduce((w, b) => w + b.width, 0) + luft * 3, Math.max(...billeder.map((b) => b.height)) + luft * 2);
    const g = c.getContext('2d');
    g.fillStyle = '#e9ecef'; g.fillRect(0, 0, c.width, c.height);
    let x = luft;
    for (const b of billeder) { g.drawImage(b, x, luft); x += b.width + luft; }
    return new Response(new Uint8Array(await c.encode('png')), { headers: { 'content-type': 'image/png', 'cache-control': 'private, no-store' } });
  } catch (e) {
    return new Response(e instanceof Error ? e.message : 'Eksemplet kunne ikke vises', { status: 500 });
  }
}
