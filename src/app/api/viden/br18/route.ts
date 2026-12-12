// Planlagt opdatering af BR18 (Vercel Cron, se vercel.json). Kræver CRON_SECRET som miljøvariabel.
import { opdaterBr18 } from '@/lib/viden/indeks';

export const runtime = 'nodejs';
export const maxDuration = 300;

export async function GET(req: Request) {
  const hemmelig = process.env.CRON_SECRET;
  if (!hemmelig || req.headers.get('authorization') !== `Bearer ${hemmelig}`) return Response.json({ error: 'Ingen adgang' }, { status: 401 });
  return Response.json(await opdaterBr18(270));
}
