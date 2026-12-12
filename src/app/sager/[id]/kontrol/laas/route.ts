// Låser ét dokument til kontrol (PDF af seneste version eller den uploadede fil).
// Ét dokument pr. kald, så browseren kan vise fremdrift, og ingen enkelt forespørgsel løber tør for tid.
import { adgang, db, erUdfoerende, laasDokument } from '@/lib/kontrol';
import type { Kontrol } from '@/lib/kontrol-felles';

export const runtime = 'nodejs';
export const maxDuration = 60;

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const a = await adgang(id);
  if (!erUdfoerende(a)) return Response.json({ fejl: 'Kun de udførende kan udgive til kontrol.' }, { status: 403 });
  const emne = (await req.json().catch(() => ({}))) as { kode?: string; fil?: string };
  const { data: k } = await db().from('kontroller').select('*').eq('sag_id', id).order('nr', { ascending: false }).limit(1).maybeSingle<Kontrol>();
  if (!k || k.status === 'godkendt') return Response.json({ fejl: 'Der er ingen åben kontrol på sagen.' }, { status: 409 });
  try {
    const r = await laasDokument(a!, k, emne.kode ? { kode: emne.kode } : { fil: String(emne.fil ?? '') });
    return Response.json({ fejl: null, ...r });
  } catch (e) {
    return Response.json({ fejl: e instanceof Error ? e.message : 'Dokumentet kunne ikke låses.' }, { status: 500 });
  }
}
