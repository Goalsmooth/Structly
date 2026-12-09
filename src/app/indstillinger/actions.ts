'use server';

import { randomBytes, createHash } from 'node:crypto';
import { revalidatePath } from 'next/cache';
import { supabaseServer } from '@/lib/supabase/server';

export async function opretNoegle(navn: string) {
  const noegle = `stly_${randomBytes(24).toString('base64url')}`;
  const sb = await supabaseServer();
  const { error } = await sb.from('agentnoegler').insert({ navn: navn.trim() || 'AI-agent', hash: createHash('sha256').update(noegle).digest('hex') });
  if (error) return { fejl: 'Nøglen kunne ikke oprettes. Prøv igen.' };
  revalidatePath('/indstillinger');
  return { noegle };
}

export async function sletNoegle(id: string) {
  const sb = await supabaseServer();
  await sb.from('agentnoegler').delete().eq('id', id);
  revalidatePath('/indstillinger');
}
