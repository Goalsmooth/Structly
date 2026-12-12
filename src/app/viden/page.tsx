import { Topbar } from '@/components/Topbar';
import { supabaseServer } from '@/lib/supabase/server';
import { Vidensbase } from './Vidensbase';
import { KATEGORIER } from '@/lib/viden/indeks';
import { harEmbeddings } from '@/lib/viden/embeddings';

export const maxDuration = 300;

export default async function Viden() {
  const sb = await supabaseServer();
  // getClaims læser login-tokenet lokalt; getUser var et ekstra kald til Supabase, før listen kunne hentes.
  const { data: c } = await sb.auth.getClaims();
  const [{ data: kilder }, { data: br18 }, { count }] = await Promise.all([
    sb.from('viden_kilder').select('id, norm, kategori, titel, sti, sider, status, fejl, indekseret').eq('type', 'eget').eq('ejer', c!.claims.sub).order('kategori').order('norm'),
    sb.from('viden_status').select('vaerdi, opdateret').eq('noegle', 'br18').maybeSingle(),
    sb.from('viden_kilder').select('id', { count: 'exact', head: true }).eq('type', 'br18'),
  ]);
  return (
    <>
      <Topbar><span className="muted">/</span><span>Vidensbase</span></Topbar>
      <main className="page" style={{ display: 'grid', gap: 16, maxWidth: 900 }}>
        <h1>Vidensbase</h1>
        <p className="muted" style={{ margin: 0 }}>
          Baggrundsviden til AI-agenten: normer, anvisninger, tidligere sager og egne notater. Agenten søger både på ord og på
          betydning og henviser til kilde, afsnit og side. Dit materiale er privat. BR18 hentes automatisk fra bygningsreglementet.dk hver nat.
        </p>
        <Vidensbase kategorier={[...KATEGORIER]} semantisk={harEmbeddings()} kilder={kilder ?? []} br18={{ opdateret: br18?.opdateret ?? null, status: br18?.vaerdi ?? null, kilder: count ?? 0 }} />
      </main>
    </>
  );
}
