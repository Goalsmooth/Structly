import { Topbar } from '@/components/Topbar';
import { supabaseServer } from '@/lib/supabase/server';
import { Vidensbase } from './Vidensbase';

export const maxDuration = 300;

export default async function Viden() {
  const sb = await supabaseServer();
  const { data: u } = await sb.auth.getUser();
  const [{ data: kilder }, { data: br18 }, { count }] = await Promise.all([
    sb.from('viden_kilder').select('id, norm, titel, sti, sider, status, fejl, indekseret').eq('type', 'eurocode').eq('ejer', u.user!.id).order('norm'),
    sb.from('viden_status').select('vaerdi, opdateret').eq('noegle', 'br18').maybeSingle(),
    sb.from('viden_kilder').select('id', { count: 'exact', head: true }).eq('type', 'br18'),
  ]);
  return (
    <>
      <Topbar><span className="muted">/</span><span>Vidensbase</span></Topbar>
      <main className="page" style={{ display: 'grid', gap: 16, maxWidth: 900 }}>
        <h1>Vidensbase</h1>
        <p className="muted" style={{ margin: 0 }}>
          AI-agenten søger her og henviser til norm, afsnit og side. Dine Eurocode-PDF&apos;er er private og kun til din egen brug.
          BR18 hentes automatisk fra bygningsreglementet.dk hver nat.
        </p>
        <Vidensbase kilder={kilder ?? []} br18={{ opdateret: br18?.opdateret ?? null, status: br18?.vaerdi ?? null, kilder: count ?? 0 }} />
      </main>
    </>
  );
}
