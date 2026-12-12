'use server';

import { revalidatePath } from 'next/cache';
import { supabaseServer } from '@/lib/supabase/server';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { indekserMateriale, KATEGORIER, opdaterBr18 } from '@/lib/viden/indeks';

async function bruger() {
  const sb = await supabaseServer();
  const { data } = await sb.auth.getUser();
  if (!data.user) throw new Error('Du er ikke logget ind.');
  return { sb, id: data.user.id };
}

const besked = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** Opretter kilden før upload, så filen kan lægges under <ejer>/<kilde_id>.<endelse>. */
export async function opretKilde(filnavn: string, kategori: string) {
  const { sb, id } = await bruger();
  const kat = (KATEGORIER as readonly string[]).includes(kategori) ? kategori : 'Andet';
  const { data, error } = await sb.from('viden_kilder')
    .insert({ type: 'eget', kategori: kat, norm: 'ukendt', titel: filnavn, status: 'venter' }).select('id').single();
  if (error) return { fejl: 'Kilden kunne ikke oprettes.' };
  const endelse = /\.([a-z0-9]+)$/i.exec(filnavn)?.[1]?.toLowerCase() ?? 'bin';
  const sti = `${id}/${data.id}.${endelse}`;
  await sb.from('viden_kilder').update({ sti }).eq('id', data.id);
  return { id: data.id, sti };
}

export async function indekser(kildeId: string) {
  const { id } = await bruger();
  try { const r = await indekserMateriale(kildeId, id); revalidatePath('/viden'); return r; }
  catch (e) { revalidatePath('/viden'); return { fejl: besked(e) }; }
}

/** Ret kildens navn, fx "DS/EN 1991-1-4 DK NA". Ændrer også de indekserede afsnit, så søgning og henvisninger følger med. */
export async function omdoeb(kildeId: string, norm: string) {
  const { sb, id } = await bruger();
  const n = norm.trim();
  if (!n) return { fejl: 'Skriv kildens navn.' };
  const { error } = await sb.from('viden_kilder').update({ norm: n }).eq('id', kildeId).eq('ejer', id);
  if (error) return { fejl: 'Navnet kunne ikke gemmes.' };
  await supabaseAdmin().from('viden_afsnit').update({ norm: n }).eq('kilde_id', kildeId).eq('ejer', id);
  revalidatePath('/viden');
  return {};
}

export async function slet(kildeId: string) {
  const { sb, id } = await bruger();
  const { data } = await sb.from('viden_kilder').select('sti').eq('id', kildeId).eq('ejer', id).maybeSingle();
  if (data?.sti) await sb.storage.from('viden').remove([data.sti]);
  await sb.from('viden_kilder').delete().eq('id', kildeId).eq('ejer', id);
  revalidatePath('/viden');
}

export async function hentBr18Nu() {
  await bruger();
  try { const r = await opdaterBr18(240); revalidatePath('/viden'); return r; }
  catch (e) { return { fejl: besked(e) }; }
}
