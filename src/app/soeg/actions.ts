'use server';

// Søgning fra topbaren: sager, dokumenter (i den sag, man står i) og kommentarer fra kontrollen.
// Sager hentes med brugerens egen klient (RLS). Kommentarerne har kun service role-adgang,
// så de filtreres her på de sager, brugeren kan se.
import { supabaseServer } from '@/lib/supabase/server';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { DOKUMENTER } from '@/lib/dokumenter';

export type Fund = { type: 'sag' | 'dokument' | 'kommentar'; titel: string; under: string; href: string };

export async function soeg(raa: string, sagId?: string): Promise<Fund[]> {
  // Tegn, der har betydning i PostgREST-filtre, fjernes.
  const q = raa.replace(/[%_,()*\\]/g, ' ').trim();
  if (q.length < 2) return [];
  const sb = await supabaseServer();
  const { data: c } = await sb.auth.getClaims();
  if (!c?.claims?.sub) return [];
  const m = `%${q}%`;

  const [{ data: sager }, { data: alle }] = await Promise.all([
    sb.from('sager').select('id, navn, sagsnummer, adresse').or(`navn.ilike.${m},sagsnummer.ilike.${m},adresse.ilike.${m}`)
      .order('opdateret', { ascending: false }).limit(6),
    sb.from('sager').select('id, navn').limit(1000),
  ]);
  const navn = new Map((alle ?? []).map((s) => [s.id as string, s.navn as string]));
  const fund: Fund[] = (sager ?? []).map((s) => ({
    type: 'sag', titel: s.navn, under: [s.sagsnummer, s.adresse].filter(Boolean).join(' · '), href: `/sager/${s.id}`,
  }));

  if (sagId && navn.has(sagId)) {
    const ql = q.toLowerCase();
    const doks = [{ kode: 'A0', titel: 'Dokumentfortegnelse' }, ...DOKUMENTER]
      .filter((d) => d.kode.toLowerCase().includes(ql) || d.titel.toLowerCase().includes(ql)).slice(0, 6);
    for (const d of doks) fund.push({
      type: 'dokument', titel: `${d.kode} ${d.titel}`, under: navn.get(sagId)!,
      href: d.kode === 'A0' ? `/sager/${sagId}/dokumentliste` : `/sager/${sagId}/${encodeURIComponent(d.kode)}`,
    });
  }

  if (navn.size) {
    const { data: k } = await supabaseAdmin().from('kontrol_kommentarer').select('sag_id, nr, tekst')
      .in('sag_id', [...navn.keys()]).or(`tekst.ilike.${m},nr.ilike.${m}`).order('opdateret', { ascending: false }).limit(6);
    for (const x of k ?? []) fund.push({
      type: 'kommentar', titel: `${x.nr} ${x.tekst}`.slice(0, 120), under: navn.get(x.sag_id) ?? '', href: `/sager/${x.sag_id}/kontrol`,
    });
  }
  return fund;
}
