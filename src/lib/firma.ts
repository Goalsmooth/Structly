import 'server-only';
// Firmaprofilen: navn, adresse, logo, farve og eget brevpapir, som lægges på alle firmaets dokumenter.
// Hver bruger hører til ét firma. Findes det ikke, oprettes det første gang (brugeren bliver administrator).
// Tabellerne har RLS uden skriveregler, så alt går gennem service role her, og medlemskab tjekkes i koden.
import { supabaseAdmin } from '@/lib/supabase/admin';
import type { FirmaLayout, FirmaProfil } from '@/lib/firma-felter';

export type { FirmaLayout, FirmaProfil } from '@/lib/firma-felter';

const KOLONNER = 'id, navn, kort, adresse, postby, telefon, email, web, farve, logo_sti, brevpapir_sti, brevpapir_navn';

/** Brugerens firma. Oprettes med tomme felter, hvis brugeren ikke har et endnu. */
export async function brugerensFirma(bruger: string): Promise<{ profil: FirmaProfil; rolle: 'admin' | 'medlem' }> {
  const sb = supabaseAdmin();
  const { data: m } = await sb.from('firma_medlemmer').select('rolle, firmaer(' + KOLONNER + ')').eq('bruger', bruger)
    .order('oprettet').limit(1).maybeSingle<{ rolle: 'admin' | 'medlem'; firmaer: FirmaProfil | null }>();
  if (m?.firmaer) return { profil: m.firmaer, rolle: m.rolle };
  const { data: f, error } = await sb.from('firmaer').insert({}).select(KOLONNER).single<FirmaProfil>();
  if (error || !f) throw new Error('Firmaet kunne ikke oprettes.');
  const ind = await sb.from('firma_medlemmer').insert({ firma_id: f.id, bruger, rolle: 'admin' });
  if (ind.error) throw new Error('Firmaet kunne ikke oprettes.');
  return { profil: f, rolle: 'admin' };
}

async function fil(sti: string | null): Promise<Uint8Array | null> {
  if (!sti) return null;
  const { data } = await supabaseAdmin().storage.from('firma').download(sti);
  return data ? new Uint8Array(await data.arrayBuffer()) : null;
}

/** Profil, logo og brevpapir for en bruger, klar til fletning af dokumenter. */
export async function firmaLayout(bruger: string): Promise<FirmaLayout> {
  const { profil } = await brugerensFirma(bruger);
  const [logo, brevpapir] = await Promise.all([fil(profil.logo_sti), fil(profil.brevpapir_sti)]);
  return { profil, logo, brevpapir };
}

/** Layoutet for sagens firma (sagsejerens firma), så kontrollanter og kolleger ser samme dokumenter. */
export async function firmaLayoutForSag(sagId: string): Promise<FirmaLayout | null> {
  const { data } = await supabaseAdmin().from('sager').select('ejer').eq('id', sagId).maybeSingle<{ ejer: string }>();
  if (!data) return null;
  try {
    return await firmaLayout(data.ejer);
  } catch {
    return null; // tabellen findes ikke endnu (migration 0012 ikke kørt): dokumenterne virker uden firmaprofil
  }
}
