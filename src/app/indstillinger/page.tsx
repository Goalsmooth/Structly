import { headers } from 'next/headers';
import { Topbar } from '@/components/Topbar';
import { supabaseServer } from '@/lib/supabase/server';
import { Noegler } from './Noegler';

export default async function Indstillinger() {
  const sb = await supabaseServer();
  const { data } = await sb.from('agentnoegler').select('id, navn, oprettet, sidst_brugt').order('oprettet', { ascending: false });
  const h = await headers();
  const origin = `${h.get('x-forwarded-proto') ?? 'https'}://${h.get('host')}`;
  return (
    <>
      <Topbar><span className="muted">/</span><span>Indstillinger</span></Topbar>
      <main className="page" style={{ display: 'grid', gap: 16, maxWidth: 760 }}>
        <h1>AI-agent</h1>
        <p className="muted" style={{ margin: 0 }}>
          Forbind Claude til Structly, så agenten kan læse dine sager og skrive udkast i dokumenternes afsnit. Alt agenten skriver,
          gemmes som AI-udkast, som du gennemlæser.
        </p>
        <Noegler noegler={data ?? []} mcpUrl={`${origin}/api/mcp`} />
      </main>
    </>
  );
}
