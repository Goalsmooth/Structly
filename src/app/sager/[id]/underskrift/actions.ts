'use server';

// Underskriv en udgivet revision. Kræver adgangskoden igen, så det er personen selv og ikke bare en åben fane.
import { headers } from 'next/headers';
import { revalidatePath } from 'next/cache';
import { adgang, modtagere, notificer } from '@/lib/kontrol';
import { underskriv as underskrivDok } from '@/lib/underskrift';

export async function underskriv(sagId: string, kode: string, adgangskode: string): Promise<{ fejl: string | null }> {
  const a = await adgang(sagId);
  if (!a) return { fejl: 'Ingen adgang til sagen.' };
  const h = await headers();
  const vaert = h.get('x-forwarded-host') ?? h.get('host') ?? 'structly.dk';
  const proto = h.get('x-forwarded-proto') ?? (vaert.startsWith('localhost') ? 'http' : 'https');
  try {
    const u = await underskrivDok(a, kode, adgangskode, {
      url: `${proto}://${vaert}`,
      ip: h.get('x-forwarded-for')?.split(',')[0]?.trim() ?? h.get('x-real-ip'),
      browser: h.get('user-agent'),
    });
    // Den anden part får besked i klokken.
    const til = await modtagere(a.sag, a.rolle === 'kontrollant' ? 'udfoerende' : 'kontrollant', a.bruger.id);
    if (a.rolle === 'kontrollant' || kode === 'B3.1.1.1') {
      await notificer(til, {
        sag_id: sagId, link: a.rolle === 'kontrollant' ? `/sager/${sagId}` : `/sager/${sagId}/kontrol`,
        titel: `${u.kode} rev. ${u.revision} er underskrevet`, tekst: `${a.sag.navn}: ${u.navn} har underskrevet.`,
      });
    }
  } catch (e) {
    return { fejl: e instanceof Error ? e.message : 'Underskriften kunne ikke gemmes. Prøv igen.' };
  }
  revalidatePath(`/sager/${sagId}`, 'layout');
  return { fejl: null };
}
