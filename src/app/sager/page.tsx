import Link from 'next/link';
import { Topbar } from '@/components/Topbar';
import { ArrowRight, ChatCircleText, SealCheck } from '@phosphor-icons/react/ssr';
import { supabaseServer } from '@/lib/supabase/server';
import { bruger, db, kobleInvitationer } from '@/lib/kontrol';
import type { Kontrol } from '@/lib/kontrol-felles';
import { opretSag } from './actions';

type Opgave = { href: string; titel: string; tekst: string; kontrol: boolean };

/** "Til mig": det, brugeren skal handle på nu i kontrolforløbene. */
async function tilMig(uid: string, sager: { id: string; navn: string; ejer: string }[], roller: Map<string, string>): Promise<Opgave[]> {
  if (!sager.length) return [];
  const { data } = await db().from('kontroller').select('*').in('sag_id', sager.map((s) => s.id)).neq('status', 'godkendt')
    .order('nr', { ascending: false });
  const seneste = new Map<string, Kontrol>();
  for (const k of (data ?? []) as Kontrol[]) if (!seneste.has(k.sag_id)) seneste.set(k.sag_id, k);
  if (!seneste.size) return [];
  const { data: kom } = await db().from('kontrol_kommentarer').select('kontrol_id, status').in('kontrol_id', [...seneste.values()].map((k) => k.id)).neq('status', 'lukket');
  const ud: Opgave[] = [];
  for (const s of sager) {
    const k = seneste.get(s.id);
    if (!k) continue;
    const rolle = s.ejer === uid ? 'udfoerende' : roller.get(s.id);
    const cs = (kom ?? []).filter((c) => c.kontrol_id === k.id);
    if (rolle === 'kontrollant' && k.status === 'til_kontrol') {
      const b = cs.filter((c) => c.status === 'besvaret').length;
      ud.push({ href: `/sager/${s.id}/kontrol`, kontrol: true, titel: `Kontrollér ${s.navn}`,
        tekst: k.runde > 1 ? `Runde ${k.runde}: ${b} ${b === 1 ? 'svar venter' : 'svar venter'} på din vurdering` : 'Nye dokumenter er udgivet til kontrol' });
    } else if (rolle === 'udfoerende' && k.status === 'rettelser') {
      const a = cs.filter((c) => c.status === 'aaben').length;
      ud.push({ href: `/sager/${s.id}/kontrol`, kontrol: false, titel: `Besvar kontrollen på ${s.navn}`,
        tekst: a ? `${a} ${a === 1 ? 'kommentar venter' : 'kommentarer venter'} på svar` : 'Alle kommentarer er besvaret. Send tilbage til kontrol.' });
    }
  }
  return ud;
}

export default async function Sager() {
  const sb = await supabaseServer();
  const u = await bruger();
  if (u) await kobleInvitationer(u).catch(() => {});
  const [{ data: sager }, { data: medlem }] = await Promise.all([
    sb.from('sager').select('id, navn, sagsnummer, adresse, opdateret, ejer').order('opdateret', { ascending: false }),
    u ? db().from('sag_medlemmer').select('sag_id, rolle').eq('bruger', u.id) : Promise.resolve({ data: [] }),
  ]);
  const roller = new Map((medlem ?? []).map((m: { sag_id: string; rolle: string }) => [m.sag_id, m.rolle]));
  const opgaver = u ? await tilMig(u.id, sager ?? [], roller).catch(() => []) : [];
  const dato = new Intl.DateTimeFormat('da-DK', { day: 'numeric', month: 'short', year: 'numeric' });

  return (
    <>
      <Topbar />
      <main className="page" style={{ display: 'grid', gap: 24 }}>
        {opgaver.length > 0 && (
          <section className="tilmig" aria-labelledby="tilmig">
            <h2 id="tilmig" style={{ margin: 0 }}>Til mig</h2>
            <ul>
              {opgaver.map((o) => (
                <li key={o.href}>
                  <Link href={o.href}>
                    <span className="ikon" aria-hidden>{o.kontrol ? <SealCheck size={20} /> : <ChatCircleText size={20} />}</span>
                    <span className="tekst"><strong>{o.titel}</strong><span className="muted">{o.tekst}</span></span>
                    <ArrowRight size={18} aria-hidden className="muted" />
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}
        <h1>Sager</h1>
        <form action={opretSag} className="card" style={{ display: 'grid', gridTemplateColumns: '2fr 1fr 2fr auto', gap: 10, alignItems: 'end' }}>
          <label className="f"><span>Sagsnavn</span><input name="navn" required placeholder="fx Tagbolig – Østerbrogade 25…" /></label>
          <label className="f"><span>Sagsnummer</span><input name="sagsnummer" /></label>
          <label className="f"><span>Adresse</span><input name="adresse" /></label>
          <button className="btn primary" type="submit" title="Opretter sagen og åbner den">Opret sag</button>
        </form>
        {!sager?.length ? (
          <p className="muted">Ingen sager endnu. Opret den første ovenfor.</p>
        ) : (
          <ul style={{ listStyle: 'none', margin: 0, padding: 0, borderTop: '1px solid var(--line)' }}>
            {sager.map((s) => (
              <li key={s.id} style={{ borderBottom: '1px solid var(--line)' }}>
                <Link href={roller.get(s.id) === 'kontrollant' ? `/sager/${s.id}/kontrol` : `/sager/${s.id}`} style={{ display: 'grid', gridTemplateColumns: '2fr 1fr 2fr 120px', gap: 12, padding: '12px 4px', textDecoration: 'none' }}>
                  <strong style={{ fontWeight: 500 }}>{s.navn}{roller.has(s.id) && <span className="rolle-chip">{roller.get(s.id) === 'kontrollant' ? 'Kontrollant' : 'Udførende'}</span>}</strong>
                  <span className="muted num">{s.sagsnummer ?? '–'}</span>
                  <span className="muted">{s.adresse ?? '–'}</span>
                  <span className="muted num" style={{ textAlign: 'right' }}>{dato.format(new Date(s.opdateret))}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </main>
    </>
  );
}
