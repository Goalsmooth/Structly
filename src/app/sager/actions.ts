'use server';

import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { supabaseServer } from '@/lib/supabase/server';

const tekst = (f: FormData, k: string) => (String(f.get(k) ?? '').trim() || null);
const tal = (f: FormData, k: string) => {
  const s = String(f.get(k) ?? '').trim().replace(',', '.');
  return s === '' || Number.isNaN(Number(s)) ? null : Number(s);
};

export async function opretSag(f: FormData) {
  const sb = await supabaseServer();
  const { data, error } = await sb.from('sager')
    .insert({ navn: tekst(f, 'navn') ?? 'Ny sag', sagsnummer: tekst(f, 'sagsnummer'), adresse: tekst(f, 'adresse') })
    .select('id').single();
  if (error) throw new Error('Sagen kunne ikke oprettes. Prøv igen.');
  redirect(`/sager/${data.id}`);
}

export async function gemStamdata(id: string, f: FormData) {
  const sb = await supabaseServer();
  const { error } = await sb.from('sager').update({
    navn: tekst(f, 'navn') ?? 'Uden navn',
    sagsnummer: tekst(f, 'sagsnummer'),
    adresse: tekst(f, 'adresse'),
    matrikel: tekst(f, 'matrikel'),
    dato: tekst(f, 'dato') ?? undefined,
    anvendelse: tal(f, 'anvendelse'),
    spaendvidde: tal(f, 'spaendvidde'),
    hoejde_over: tal(f, 'hoejde_over'),
    hoejde_under: tal(f, 'hoejde_under'),
    etager: tal(f, 'etager'),
    kompleksitet: tekst(f, 'kompleksitet'),
    cc: tekst(f, 'cc'),
    kk: tekst(f, 'kk'),
    exc: tekst(f, 'exc'),
    udfoert_af: tekst(f, 'udfoert_af'),
    kontrolleret_af: tekst(f, 'kontrolleret_af'),
    godkendt_af: tekst(f, 'godkendt_af'),
    certificeret: tekst(f, 'certificeret'),
    certificeret_virksomhed: tekst(f, 'certificeret_virksomhed'),
  }).eq('id', id);
  if (error) return { fejl: 'Stamdata kunne ikke gemmes. Prøv igen.' };
  revalidatePath(`/sager/${id}`, 'layout');
  return { fejl: null };
}

export async function logUd() {
  const sb = await supabaseServer();
  await sb.auth.signOut();
  redirect('/login');
}
