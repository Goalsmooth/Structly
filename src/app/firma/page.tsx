import { Topbar } from '@/components/Topbar';
import { supabaseServer } from '@/lib/supabase/server';
import { brugerensFirma } from '@/lib/firma';
import { FirmaSide } from './FirmaSide';

export const maxDuration = 60;

export default async function Firma() {
  const { data } = await (await supabaseServer()).auth.getClaims();
  let firma: Awaited<ReturnType<typeof brugerensFirma>> | null = null;
  try { firma = await brugerensFirma(data!.claims.sub); } catch { /* migration 0012 ikke kørt */ }
  return (
    <>
      <Topbar><span className="muted">/</span><span>Firma</span></Topbar>
      <main className="page" style={{ display: 'grid', gap: 16, maxWidth: 980 }}>
        <h1>Firma</h1>
        <p className="muted" style={{ margin: 0 }}>
          Jeres navn, logo og brevpapir kommer på alle dokumenter i Structly. Udgivne revisioner ændres ikke.
        </p>
        {firma ? <FirmaSide profil={firma.profil} admin={firma.rolle === 'admin'} />
          : <p className="card">Firmaprofilen er ikke slået til endnu (databasen mangler migration 0012).</p>}
      </main>
    </>
  );
}
