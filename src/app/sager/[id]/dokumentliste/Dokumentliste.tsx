'use client';

import Link from 'next/link';
import { Fragment, useRef, useState, useTransition } from 'react';
import { datoDK, type Sag } from '@/lib/sag';
import { naesteRevision } from '@/lib/revision';
import type { AutoFelt, Firma, Raekke, Tjek } from '@/lib/dokumentliste';
import { Toast } from '@/components/Toast';
import { UdgivKnap } from '@/components/UdgivKnap';
import { flytPost, gemFirmaer, nyRevision, opdaterPost, sletPost, tilfoejPost } from './actions';

type Props = { sag: Sag; raekker: Raekke[]; firmaer: Firma[]; tjek: Tjek[] | null; manglende: { kode: string; titel: string }[]; idag: string };

const KOLONNER: { felt: AutoFelt; navn: string; titel: string; w: number }[] = [
  { felt: 'dato', navn: 'Dato', titel: 'Dato for første udgivelse', w: 92 },
  { felt: 'revision', navn: 'Rev.', titel: 'Seneste revision', w: 44 },
  { felt: 'revisionsdato', navn: 'Rev. dato', titel: 'Dato for seneste revision', w: 92 },
  { felt: 'firma', navn: 'Firma', titel: 'Firma (forkortelse, se firmaer til højre)', w: 70 },
  { felt: 'udarbejdet_af', navn: 'Udarb.', titel: 'Udarbejdet af', w: 52 },
  { felt: 'kontrolleret_af', navn: 'Kontr.', titel: 'Kontrolleret af', w: 52 },
  { felt: 'godkendt_af', navn: 'Godk.', titel: 'Godkendt af', w: 52 },
];
const STATUS_TEKST: Record<Raekke['status'], string> = {
  udgivet: 'Udgivet', 'under udarbejdelse': 'Under udarbejdelse', 'ikke startet': 'Ikke startet', manuel: 'Manuel',
};
const TJEK_FARVE: Record<Tjek['status'], string> = { ok: 'var(--acc)', 'ikke udsendt': '#8a5a00', mangler: 'var(--err)', 'ikke relevant': 'var(--muted)', valgfri: 'var(--muted)' };
const TJEK_TEKST: Record<Tjek['status'], string> = { ok: 'Udsendt', 'ikke udsendt': 'Ikke udsendt endnu', mangler: 'Mangler i listen', 'ikke relevant': 'Markeret ikke relevant', valgfri: 'Kun hvis der er ændringer' };

const celle: React.CSSProperties = { padding: '3px 4px', borderBottom: '1px solid var(--line)', verticalAlign: 'top' };
const input: React.CSSProperties = { width: '100%', minHeight: 30, padding: '4px 6px', border: '1px solid transparent', borderRadius: 6, background: 'transparent', font: 'inherit', fontSize: 13, color: 'inherit' };
/** "rev. A" eller "første udgave" (revision "-"). */
const revTekst = (r: string) => (r === '-' ? 'første udgave' : `rev. ${r}`);
const lille: React.CSSProperties = { minHeight: 28, padding: '0 8px', fontSize: 13 };

export function Dokumentliste({ sag, raekker: alle, firmaer, tjek, manglende, idag }: Props) {
  // Sletning sker først, når beskeden med Fortryd er væk, så et fejlklik kan fortrydes uden "Er du sikker?".
  const [sletter, setSletter] = useState<Raekke | null>(null);
  const fortrudt = useRef(false);
  const raekker = sletter ? alle.filter((r) => r.id !== sletter.id) : alle;
  const [status, setStatus] = useState<{ tekst: string; fejl?: boolean }>({ tekst: '' });
  const [aaben, setAaben] = useState<string | null>(null);
  const [venter, start] = useTransition();
  const a0 = raekker.find((r) => r.kode === 'A0');

  const koer = (besked: string, f: () => Promise<{ fejl?: string }>) => start(async () => {
    const s = await f();
    setStatus(s.fejl ? { tekst: s.fejl, fejl: true } : { tekst: besked });
  });
  const gemFelt = (r: Raekke, felt: string, vaerdi: string | boolean | null) => koer('Gemt', () => opdaterPost(sag.id, r.id, { [felt]: vaerdi }));

  function slet(r: Raekke) {
    if (sletter) koer('Række slettet', () => sletPost(sag.id, sletter.id));
    fortrudt.current = false;
    setAaben(null); setSletter(r);
  }
  function sletFaerdig() {
    if (sletter && !fortrudt.current) koer('Række slettet', () => sletPost(sag.id, sletter.id));
    setSletter(null);
  }

  return (
    <main className="page" style={{ maxWidth: 1360, display: 'grid', gridTemplateColumns: 'minmax(0,1fr) 300px', gap: 24, alignItems: 'start' }}>
      <section>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 4 }}>
          <h1 style={{ marginRight: 'auto' }}>A0 Dokumentfortegnelse</h1>
          <a className="btn" href={`/sager/${sag.id}/dokumentfortegnelse`} title="Henter listen som Excel i firmaets A0-skabelon">Excel</a>
          <a className="btn" href={`/sager/${sag.id}/dokumentfortegnelse?format=docx`} title="Henter listen som Word-dokument">Word</a>
          <a className="btn" href={`/sager/${sag.id}/dokumentfortegnelse?format=pdf`} title="Henter listen som PDF, klar til myndigheden">PDF</a>
          {a0 && <UdgivKnap primary disabled={venter} title="Udgiver A0 som ny revision med dagens dato"
            label={`Udgiv A0 ${revTekst(naesteRevision(a0.historik.at(-1)?.revision))}`}
            overskrift={`Udgiv A0 ${revTekst(naesteRevision(a0.historik.at(-1)?.revision))}`}
            onUdgiv={(note) => koer('A0 udgivet', () => nyRevision(sag.id, a0.id, note, idag))} />}
        </div>
        <p className="muted" style={{ margin: '0 0 14px', maxWidth: 760 }}>
          Sagens dokumenter oplistes automatisk med dato, revision og ansvarlige. Grå tekst er automatisk; skriv i et felt for at
          overstyre det, og tøm feltet for at gå tilbage til det automatiske. Rækker uden Structly-dokument (fx beregninger eller
          tegninger fra andre) udfyldes manuelt og får revisioner under <em>Detaljer</em>.
        </p>
        <p aria-live="polite" className={status.fejl ? 'err' : 'muted'}
          style={{ minHeight: 21, margin: '0 0 6px', fontSize: 13 }}>{venter ? 'Gemmer…' : status.tekst}</p>

        <div style={{ overflowX: 'auto', background: 'var(--panel)', border: '1px solid var(--line)', borderRadius: 10 }}>
          <table style={{ width: '100%', minWidth: 1000, borderCollapse: 'collapse', fontSize: 13 }}>
            <thead>
              <tr style={{ textAlign: 'left', color: 'var(--muted)', fontSize: 12 }}>
                <th style={{ ...celle, width: 120, padding: '8px 10px' }}>Afsnitsnr.</th>
                <th style={{ ...celle, padding: '8px 10px' }}>Titel</th>
                {KOLONNER.map((k) => <th key={k.felt} title={k.titel} style={{ ...celle, width: k.w, padding: '8px 10px' }}>{k.navn}</th>)}
                <th style={{ ...celle, width: 104, padding: '8px 10px' }}>Udsendt</th>
                <th style={{ ...celle, width: 112 }}><span className="visually-hidden">Handlinger</span></th>
              </tr>
            </thead>
            <tbody>
              {raekker.map((r, i) => (
                <Fragment key={r.id}>
                  {r.type === 'overskrift' ? (
                    <tr style={{ background: 'var(--bg)' }}>
                      <td colSpan={10} style={{ ...celle, paddingTop: 10 }}>
                        <input aria-label="Overskrift" defaultValue={r.afsnitsnr} key={r.afsnitsnr} style={{ ...input, fontWeight: 600 }} className="dl-felt"
                          onBlur={(e) => e.target.value !== r.afsnitsnr && gemFelt(r, 'afsnitsnr', e.target.value)} />
                      </td>
                      <Handlinger r={r} forste={i === 0} sidste={i === raekker.length - 1} aaben={aaben === r.id}
                        onFlyt={(d) => koer('Flyttet', () => flytPost(sag.id, r.id, d))} onDetaljer={() => setAaben(aaben === r.id ? null : r.id)} />
                    </tr>
                  ) : (
                    <tr style={{ opacity: r.paakraevet ? 1 : 0.55 }}>
                      <td style={celle}>
                        <input aria-label="Afsnitsnr." defaultValue={r.afsnitsnr} key={r.afsnitsnr} style={{ ...input, fontWeight: 600 }} className="dl-felt num"
                          onBlur={(e) => e.target.value !== r.afsnitsnr && gemFelt(r, 'afsnitsnr', e.target.value)} />
                      </td>
                      <td style={celle}>
                        <input aria-label={`Titel for ${r.afsnitsnr}`} defaultValue={r.titel} key={r.titel} style={input} className="dl-felt"
                          onBlur={(e) => e.target.value !== r.titel && gemFelt(r, 'titel', e.target.value)} />
                        <div style={{ fontSize: 12, padding: '0 6px 4px', display: 'flex', gap: 8, alignItems: 'center' }}>
                          <span style={{ color: r.status === 'udgivet' ? 'var(--acc)' : r.status === 'under udarbejdelse' ? '#8a5a00' : 'var(--muted)' }}>
                            {r.kode === 'A0' ? 'Denne liste' : STATUS_TEKST[r.status]}
                          </span>
                          {r.kode && r.kode !== 'A0' && <Link href={`/sager/${sag.id}/${encodeURIComponent(r.kode)}`} className="muted"
                            title={`Åbner ${r.kode} i editoren`}>Åbn {r.kode}</Link>}
                          {!r.paakraevet && <span className="muted">Ikke relevant</span>}
                        </div>
                      </td>
                      {KOLONNER.map((k) => {
                        const raa = r[k.felt];
                        const vaerdi = raa == null ? '' : k.felt === 'dato' || k.felt === 'revisionsdato' ? datoDK(raa) : raa;
                        return (
                          <td key={k.felt} style={celle}>
                            <input aria-label={`${k.titel} for ${r.afsnitsnr}`} defaultValue={vaerdi} key={vaerdi} placeholder={r.auto[k.felt]}
                              className="dl-felt num" style={input} title={vaerdi ? `Overstyret. Automatisk: ${r.auto[k.felt]}` : 'Automatisk'}
                              onBlur={(e) => e.target.value.trim() !== vaerdi && gemFelt(r, k.felt, e.target.value)} />
                          </td>
                        );
                      })}
                      <td style={celle}>
                        <select aria-label={`Udsendt for ${r.afsnitsnr}`} className="dl-felt" style={{ ...input, paddingRight: 0 }}
                          value={r.udsendt == null ? '' : r.udsendt ? 'ja' : 'nej'}
                          onChange={(e) => gemFelt(r, 'udsendt', e.target.value === '' ? null : e.target.value === 'ja')}>
                          <option value="">{r.auto.udsendt ? 'Ja' : 'Nej'} (auto)</option>
                          <option value="ja">Ja</option>
                          <option value="nej">Nej</option>
                        </select>
                      </td>
                      <Handlinger r={r} forste={i === 0} sidste={i === raekker.length - 1} aaben={aaben === r.id}
                        onFlyt={(d) => koer('Flyttet', () => flytPost(sag.id, r.id, d))} onDetaljer={() => setAaben(aaben === r.id ? null : r.id)} />
                    </tr>
                  )}
                  {aaben === r.id && (
                    <tr><td colSpan={11} style={{ ...celle, background: '#fafaf8', padding: '12px 14px' }}>
                      <Detaljer r={r} idag={idag} venter={venter}
                        onNyRevision={(note) => koer('Revision udgivet', () => nyRevision(sag.id, r.id, note, idag))}
                        onFelt={(f, v) => gemFelt(r, f, v)}
                        onTilfoej={(type) => koer('Række tilføjet', () => tilfoejPost(sag.id, r.nr, type))}
                        onSlet={() => slet(r)} />
                    </td></tr>
                  )}
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 12 }}>
          <button className="btn" disabled={venter} onClick={() => koer('Række tilføjet', () => tilfoejPost(sag.id, null, 'dokument'))}
            title="Tilføjer et manuelt dokument nederst, fx en beregning eller tegning fra andre">+ Eksternt dokument</button>
          <button className="btn" disabled={venter} onClick={() => koer('Række tilføjet', () => tilfoejPost(sag.id, null, 'overskrift'))}
            title="Tilføjer en overskrift nederst">+ Overskrift</button>
          {manglende.length > 0 && (
            <select className="btn" aria-label="Tilføj Structly-dokument" value="" disabled={venter}
              onChange={(e) => e.target.value && koer('Række tilføjet', () => tilfoejPost(sag.id, null, 'dokument', e.target.value))}>
              <option value="">+ Structly-dokument…</option>
              {manglende.map((d) => <option key={d.kode} value={d.kode}>{d.kode} {d.titel}</option>)}
            </select>
          )}
        </div>
      </section>

      <aside style={{ display: 'grid', gap: 16, position: 'sticky', top: 16 }}>
        <TjekPanel tjek={tjek} kk={sag.kk} sagId={sag.id} />
        <FirmaPanel firmaer={firmaer} onGem={(f) => koer('Firmaer gemt', () => gemFirmaer(sag.id, f))} venter={venter} />
      </aside>
      {sletter && <Toast tekst={`${sletter.afsnitsnr} ${sletter.titel} slettet fra listen`.trim()}
        fortryd={() => { fortrudt.current = true; }} onLuk={sletFaerdig} />}
      <style>{`.dl-felt:hover{border-color:var(--line)!important}.dl-felt:focus{border-color:var(--acc)!important;background:#fff!important;outline:none}
.dl-felt::placeholder{color:#8b908d}.visually-hidden{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)}`}</style>
    </main>
  );
}

function Handlinger({ r, forste, sidste, aaben, onFlyt, onDetaljer }:
  { r: Raekke; forste: boolean; sidste: boolean; aaben: boolean; onFlyt: (d: -1 | 1) => void; onDetaljer: () => void }) {
  return (
    <td style={{ ...celle, whiteSpace: 'nowrap', textAlign: 'right' }}>
      <button className="btn" style={{ ...lille, padding: '0 6px' }} disabled={forste} onClick={() => onFlyt(-1)} aria-label={`Flyt ${r.afsnitsnr} op`} title="Flyt op">↑</button>
      <button className="btn" style={{ ...lille, padding: '0 6px' }} disabled={sidste} onClick={() => onFlyt(1)} aria-label={`Flyt ${r.afsnitsnr} ned`} title="Flyt ned">↓</button>
      <button className="btn" style={lille} onClick={onDetaljer} aria-expanded={aaben}
        title="Revisionshistorik, ny revision, note og sletning">{aaben ? 'Luk' : 'Detaljer'}</button>
    </td>
  );
}

function Detaljer({ r, idag, venter, onNyRevision, onFelt, onTilfoej, onSlet }: {
  r: Raekke; idag: string; venter: boolean; onNyRevision: (note: string) => void;
  onFelt: (f: string, v: string | boolean | null) => void; onTilfoej: (type: 'dokument' | 'overskrift') => void; onSlet: () => void;
}) {
  const [note, setNote] = useState('');
  const manuel = r.type === 'dokument' && r.status === 'manuel';
  const auto = r.type === 'dokument' && !manuel;
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) minmax(0,1fr)', gap: 20 }}>
      <div>
        {r.type === 'dokument' && <>
          <h2>Revisionshistorik</h2>
          {r.historik.length ? (
            <ol style={{ margin: 0, padding: 0, listStyle: 'none', fontSize: 13 }}>
              {[...r.historik].reverse().map((h, i) => (
                <li key={i} style={{ display: 'grid', gridTemplateColumns: '48px 92px 1fr', gap: 8, padding: '3px 0', borderBottom: '1px solid var(--line)' }}>
                  <strong className="num">Rev. {h.revision}</strong><span className="num">{datoDK(h.dato)}</span><span className="muted">{h.note ?? '–'}</span>
                </li>
              ))}
            </ol>
          ) : <p className="muted" style={{ margin: 0, fontSize: 13 }}>Ingen udgivne revisioner endnu.</p>}
          {auto && r.kode !== 'A0' && <p className="hint">Revisionerne kommer automatisk, når dokumentet udgives i editoren med &quot;Udgiv rev.&quot;.</p>}
          {(manuel || r.kode === 'A0') && (
            <form style={{ display: 'flex', gap: 8, marginTop: 10 }} onSubmit={(e) => { e.preventDefault(); onNyRevision(note); setNote(''); }}>
              <label className="f" style={{ flex: 1 }}>
                <span>Revisionsnote (valgfri)</span>
                <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Fx Opdateret laster" />
              </label>
              <button className="btn" type="submit" disabled={venter} style={{ alignSelf: 'end' }}
                title={`Registrerer revision ${naesteRevision(r.historik.at(-1)?.revision)} med datoen ${datoDK(idag)}`}>
                Udgiv {revTekst(naesteRevision(r.historik.at(-1)?.revision))}
              </button>
            </form>
          )}
        </>}
      </div>
      <div style={{ display: 'grid', gap: 10, alignContent: 'start' }}>
        {r.type === 'dokument' && <>
          <label className="f">
            <span>Note (vises ikke i A0)</span>
            <input defaultValue={r.note ?? ''} key={r.note ?? ''} onBlur={(e) => e.target.value !== (r.note ?? '') && onFelt('note', e.target.value)} />
          </label>
          <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 13 }}>
            <input type="checkbox" checked={!r.paakraevet} onChange={(e) => onFelt('paakraevet', !e.target.checked)} />
            Ikke relevant for sagen (springes over i tjek for mangler)
          </label>
        </>}
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button className="btn" style={lille} disabled={venter} onClick={() => onTilfoej('dokument')} title="Indsætter et manuelt dokument lige under denne række">+ Dokument herunder</button>
          <button className="btn" style={lille} disabled={venter} onClick={() => onTilfoej('overskrift')} title="Indsætter en overskrift lige under denne række">+ Overskrift herunder</button>
          <button className="btn" style={{ ...lille, color: 'var(--err)' }} disabled={venter} onClick={onSlet} title="Fjerner rækken fra listen. Selve dokumentet slettes ikke.">Slet række</button>
        </div>
      </div>
    </div>
  );
}

function TjekPanel({ tjek, kk, sagId }: { tjek: Tjek[] | null; kk: string | null; sagId: string }) {
  const aabne = tjek?.filter((t) => t.status === 'mangler' || t.status === 'ikke udsendt').length ?? 0;
  return (
    <section className="card">
      <h2>Tjek for mangler{kk ? ` (${kk})` : ''}</h2>
      {!tjek ? (
        <p className="muted" style={{ margin: 0, fontSize: 13 }}>
          Vælg konstruktionsklasse (KK) i <Link href={`/sager/${sagId}/stamdata`}>sagens stamdata</Link> for at se, hvilke dokumenter BR18 kræver.
        </p>
      ) : <>
        <p className="muted" style={{ margin: '0 0 8px', fontSize: 13 }}>
          {aabne ? `${aabne} dokumenter er ikke udsendt endnu.` : 'Alle krævede dokumenter er udsendt.'} Krav efter BR18 kap. 28.
        </p>
        <ul style={{ listStyle: 'none', margin: 0, padding: 0, fontSize: 13 }}>
          {tjek.map((t) => (
            <li key={t.noegle} style={{ padding: '5px 0', borderTop: '1px solid var(--line)' }}>
              <div style={{ display: 'flex', gap: 8 }}>
                <span aria-hidden style={{ color: TJEK_FARVE[t.status] }}>{t.status === 'ok' ? '✓' : t.status === 'ikke relevant' || t.status === 'valgfri' ? '–' : '!'}</span>
                <span style={{ flex: 1 }}>{t.titel}</span>
              </div>
              <div style={{ paddingLeft: 18, fontSize: 12 }}>
                <span style={{ color: TJEK_FARVE[t.status] }}>{TJEK_TEKST[t.status]}</span>
                <span className="muted"> · {t.fase}</span>
              </div>
            </li>
          ))}
        </ul>
      </>}
    </section>
  );
}

function FirmaPanel({ firmaer, onGem, venter }: { firmaer: Firma[]; onGem: (f: Firma[]) => void; venter: boolean }) {
  const [liste, setListe] = useState(firmaer);
  const ret = (i: number, f: Partial<Firma>) => setListe(liste.map((x, j) => (j === i ? { ...x, ...f } : x)));
  const aendret = JSON.stringify(liste) !== JSON.stringify(firmaer);
  return (
    <section className="card">
      <h2>Firmaer</h2>
      <p className="muted" style={{ margin: '0 0 8px', fontSize: 13 }}>Forkortelserne bruges i kolonnen Firma og som note nederst i A0. Det første er standard.</p>
      <div style={{ display: 'grid', gap: 6 }}>
        {liste.map((f, i) => (
          <div key={i} style={{ display: 'grid', gridTemplateColumns: '72px 1fr auto', gap: 6 }} className="f">
            <input aria-label="Forkortelse" value={f.kort} onChange={(e) => ret(i, { kort: e.target.value })} />
            <input aria-label="Firmanavn" value={f.navn} onChange={(e) => ret(i, { navn: e.target.value })} />
            <button className="btn" style={{ padding: '0 8px' }} aria-label={`Fjern ${f.kort}`} title="Fjern firmaet"
              onClick={() => setListe(liste.filter((_, j) => j !== i))}>✕</button>
          </div>
        ))}
      </div>
      <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
        <button className="btn" style={lille} onClick={() => setListe([...liste, { kort: '', navn: '' }])} title="Tilføjer et firma, fx en underrådgiver">+ Firma</button>
        <button className="btn" style={lille} disabled={!aendret || venter} onClick={() => onGem(liste)} title="Gemmer firmalisten">Gem firmaer</button>
      </div>
    </section>
  );
}
