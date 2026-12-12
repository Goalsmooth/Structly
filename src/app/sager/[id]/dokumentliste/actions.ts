'use server';

import { revalidatePath } from 'next/cache';
import { supabaseServer } from '@/lib/supabase/server';
import { naesteRevision } from '@/lib/revision';
import { AUTO_FELTER, standardPost, type Firma, type Post } from '@/lib/dokumentliste';

type Svar = { fejl?: string };
const sti = (sagId: string) => `/sager/${sagId}/dokumentliste`;
const RET = [...AUTO_FELTER, 'afsnitsnr', 'titel', 'udsendt', 'paakraevet', 'note'] as const;
type Ret = Partial<Pick<Post, (typeof RET)[number]>>;

/** dd-mm-åååå (eller åååå-mm-dd) → ISO-dato. Tom = automatisk. */
function isoDato(v: string): string | null | undefined {
  const s = v.trim();
  if (!s) return null;
  const dk = s.match(/^(\d{1,2})[-./](\d{1,2})[-./](\d{4})$/);
  const iso = dk ? `${dk[3]}-${dk[2].padStart(2, '0')}-${dk[1].padStart(2, '0')}` : s;
  return /^\d{4}-\d{2}-\d{2}$/.test(iso) && !Number.isNaN(Date.parse(iso)) ? iso : undefined;
}

export async function opdaterPost(sagId: string, id: string, ret: Ret): Promise<Svar> {
  const rens: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(ret)) {
    if (!(RET as readonly string[]).includes(k)) continue;
    if (k === 'dato' || k === 'revisionsdato') {
      const d = isoDato(String(v ?? ''));
      if (d === undefined) return { fejl: 'Skriv datoen som dd-mm-åååå' };
      rens[k] = d;
    } else rens[k] = typeof v === 'string' ? (v.trim() || (k === 'afsnitsnr' || k === 'titel' ? '' : null)) : v;
  }
  const { error } = await (await supabaseServer()).from('dokumentliste_poster').update(rens).eq('id', id).eq('sag_id', sagId);
  if (error) return { fejl: 'Ændringen kunne ikke gemmes. Prøv igen.' };
  revalidatePath(sti(sagId));
  return {};
}

/** Ny række efter en given række (eller sidst). kode = Structly-dokument, der udfyldes automatisk. */
export async function tilfoejPost(sagId: string, efterNr: number | null, type: 'dokument' | 'overskrift', kode?: string): Promise<Svar> {
  const sb = await supabaseServer();
  const { data: alle } = await sb.from('dokumentliste_poster').select('nr').eq('sag_id', sagId).order('nr');
  const nrs = (alle ?? []).map((r) => r.nr as number);
  const efter = efterNr ?? nrs.at(-1) ?? 0;
  const naeste = nrs.find((n) => n > efter);
  const nr = naeste == null ? efter + 10 : (efter + naeste) / 2;
  const felter = kode ? standardPost(kode) : type === 'overskrift' ? { afsnitsnr: 'Ny overskrift', titel: '' } : { afsnitsnr: '', titel: '' };
  const { error } = await sb.from('dokumentliste_poster').insert({ sag_id: sagId, nr, type, ...felter });
  if (error) return { fejl: 'Rækken kunne ikke tilføjes. Prøv igen.' };
  revalidatePath(sti(sagId));
  return {};
}

export async function sletPost(sagId: string, id: string): Promise<Svar> {
  const { error } = await (await supabaseServer()).from('dokumentliste_poster').delete().eq('id', id).eq('sag_id', sagId);
  if (error) return { fejl: 'Rækken kunne ikke slettes. Prøv igen.' };
  revalidatePath(sti(sagId));
  return {};
}

/** Bytter plads med rækken over eller under. */
export async function flytPost(sagId: string, id: string, retning: -1 | 1): Promise<Svar> {
  const sb = await supabaseServer();
  const { data } = await sb.from('dokumentliste_poster').select('id, nr').eq('sag_id', sagId).order('nr');
  const l = data ?? [];
  const i = l.findIndex((r) => r.id === id), j = i + retning;
  if (i < 0 || j < 0 || j >= l.length) return {};
  const [a, b] = [l[i], l[j]];
  const r1 = await sb.from('dokumentliste_poster').update({ nr: b.nr }).eq('id', a.id);
  const r2 = await sb.from('dokumentliste_poster').update({ nr: a.nr }).eq('id', b.id);
  if (r1.error || r2.error) return { fejl: 'Rækken kunne ikke flyttes. Prøv igen.' };
  revalidatePath(sti(sagId));
  return {};
}

/** Ny revision af en manuel række (A0 eller et eksternt dokument): næste bogstav, dagens dato og en note. */
export async function nyRevision(sagId: string, postId: string, note: string, idag: string): Promise<Svar & { revision?: string }> {
  const sb = await supabaseServer();
  const { data: h } = await sb.from('dokumentliste_historik').select('revision').eq('post_id', postId).order('oprettet', { ascending: false }).limit(1);
  const revision = naesteRevision(h?.[0]?.revision);
  const dato = isoDato(idag) ?? new Date().toISOString().slice(0, 10);
  const ins = await sb.from('dokumentliste_historik').insert({ post_id: postId, sag_id: sagId, revision, dato, note: note.trim() || null });
  if (ins.error) return { fejl: 'Revisionen kunne ikke gemmes. Prøv igen.' };
  // Den nye revision skal vises, så manuelle overstyringer af revision og revisionsdato ryddes.
  await sb.from('dokumentliste_poster').update({ revision: null, revisionsdato: null }).eq('id', postId);
  revalidatePath(sti(sagId));
  return { revision };
}

export async function gemFirmaer(sagId: string, firmaer: Firma[]): Promise<Svar> {
  const rens = firmaer.map((f) => ({ kort: f.kort.trim(), navn: f.navn.trim() })).filter((f) => f.kort);
  const { error } = await (await supabaseServer()).from('dokumentliste')
    .upsert({ sag_id: sagId, firmaer: rens, opdateret: new Date().toISOString() });
  if (error) return { fejl: 'Firmaerne kunne ikke gemmes. Prøv igen.' };
  revalidatePath(sti(sagId));
  return {};
}
