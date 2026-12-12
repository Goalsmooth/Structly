'use server';

// Offentligt opslag: findes en underskrift med denne kontrolkode eller dette fingeraftryk?
import { supabaseAdmin } from '@/lib/supabase/admin';

/** Kontrolkoden for en PDF ud fra dens SHA-256, eller null. */
export async function kodeForFil(sha256: string): Promise<string | null> {
  if (!/^[0-9a-f]{64}$/.test(sha256)) return null;
  const { data } = await supabaseAdmin().from('underskrifter').select('verifikation').eq('sha256', sha256).limit(1).maybeSingle<{ verifikation: string }>();
  return data?.verifikation ?? null;
}
