'use server';

import { z } from 'zod';
import { supabaseAdmin } from '@/lib/supabase/admin';

// vaerdier sendes tilbage ved fejl, så formularen ikke tømmes (React nulstiller formularen efter en action).
export type Svar = { ok: boolean; besked: string; felt?: string; vaerdier?: Record<string, string> };

const Henvendelse = z.object({
  navn: z.string().trim().min(1, 'Skriv dit navn.').max(200),
  email: z.string().trim().email('Skriv en gyldig email, fx navn@firma.dk.').max(200),
  firma: z.string().trim().max(200).optional(),
  telefon: z.string().trim().max(50).optional(),
  emne: z.enum(['proeve', 'firmaaftale', 'spoergsmaal']),
  besked: z.string().trim().max(5000).optional(),
});

// Gemmer en henvendelse fra kontaktformularen. Tabellen har RLS uden regler, så der skrives med service role.
export async function sendHenvendelse(_forrige: Svar | null, data: FormData): Promise<Svar> {
  // Felt, som mennesker ikke ser: er det udfyldt, er det en robot. Svar pænt, men gem intet.
  if (String(data.get('hjemmeside') ?? '')) return { ok: true, besked: 'Tak. Vi vender tilbage hurtigst muligt.' };

  const tom = (v: FormDataEntryValue | null) => (v ? String(v) : undefined) || undefined;
  const r = Henvendelse.safeParse({
    navn: tom(data.get('navn')) ?? '', email: tom(data.get('email')) ?? '', firma: tom(data.get('firma')),
    telefon: tom(data.get('telefon')), emne: tom(data.get('emne')) ?? 'proeve', besked: tom(data.get('besked')),
  });
  const vaerdier = Object.fromEntries(['navn', 'email', 'firma', 'telefon', 'emne', 'besked'].map((k) => [k, String(data.get(k) ?? '')]));
  if (!r.success) {
    const fejl = r.error.issues[0];
    return { ok: false, besked: fejl.message, felt: String(fejl.path[0] ?? ''), vaerdier };
  }

  const { error } = await supabaseAdmin().from('henvendelser').insert(r.data);
  if (error) {
    console.error('Henvendelse kunne ikke gemmes', error.message);
    return { ok: false, besked: 'Beskeden kunne ikke sendes lige nu. Prøv igen om lidt.', vaerdier };
  }
  return { ok: true, besked: 'Tak. Vi vender tilbage hurtigst muligt.' };
}
