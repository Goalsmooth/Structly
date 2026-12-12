'use client';

// Kontrolforløbet efter SBi 271 på én skærm:
//  venstre: dokumenterne i kontrollen med status, midten: den låste PDF-udgave, højre: kommentarerne.
// Kontrollanten markerer tekst (eller et område) og skriver kommentaren; dokument, afsnit og side registreres selv.
// De udførende svarer "Rettet" eller "Ikke enig" ved hver kommentar og sender tilbage med ét klik.
import Link from 'next/link';
import { startTransition, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  ArrowLeft, ArrowSquareOut, ChatCircleText, CheckCircle, Circle, CircleHalf, FilePdf, PaperPlaneTilt, Selection,
  SealCheck, Sparkle, TextT, UploadSimple, X,
} from '@phosphor-icons/react';
import { PdfVisning, type Markering } from '@/components/PdfVisning';
import { UdgivDialog } from '@/components/UdgivDialog';
import { Fremdrift } from '@/components/Fremdrift';
import { Klokke } from '@/components/Klokke';
import { kandidater } from '@/lib/kontrol-kandidater';
import {
  ALVORLIGHED, INDLAEG, KOMMENTAR_STATUS, sorterNr, trinFor, visNavn,
  type Alvorlighed, type Kommentar, type Kontrol, type KontrolDokument, type Medlem, type Rolle,
} from '@/lib/kontrol-felles';
import type { Upload } from '../sagsfiler';
import {
  afslutRunde, besvar, godkend, opretKommentar, retKommentar, saetGennemgaaet, sendTilbage, vurder,
} from './actions';
import { Underskrift } from '@/components/Underskrift';
import type { UnderskriftKort } from '@/lib/underskrift-felles';

const SKEMA_KODE = 'B3.1.1.1';

type Dok = KontrolDokument & { url: string; forrigeUrl: string | null };
type Props = {
  sag: { id: string; navn: string };
  rolle: Rolle;
  mig: string;
  kontrol: Kontrol | null;
  dokumenter: Dok[];
  kommentarer: Kommentar[];
  medlemmer: Medlem[];
  ejer: { email: string; navn: string | null };
  afsnit: Record<string, { nr: string; titel: string }[]>;
  versioner: { kode: string; version: number }[];
  uploads: Upload[];
  /** Det udgivne kontrolskema og dets underskrifter (vises, når kontrollen er godkendt). */
  skema: { revision: string; underskrifter: UnderskriftKort[] } | null;
};
type Kladde = Markering & { dokumentId: string | null } | { dokumentId: string | null; side: null; rects: null; citat: null; afsnit: null };

const GENERELT = 'generelt';
const dato = new Intl.DateTimeFormat('da-DK', { day: 'numeric', month: 'short' });
const kortDato = (t: string) => dato.format(new Date(t));

export function KontrolSide(p: Props) {
  const router = useRouter();
  const opdater = () => startTransition(() => router.refresh());
  const erKontrollant = p.rolle === 'kontrollant';
  const k = p.kontrol;
  const minTur = !!k && ((erKontrollant && k.status === 'til_kontrol') || (!erKontrollant && k.status === 'rettelser'));
  const [kommentarer, setKommentarer] = useState(p.kommentarer);
  useEffect(() => setKommentarer(p.kommentarer), [p.kommentarer]);

  // Første dokument med noget at gøre, ellers det første.
  const [valgtDok, setValgtDok] = useState<string>(() => {
    const todo = p.dokumenter.find((d) => (erKontrollant ? d.set_status !== 'faerdig' : p.kommentarer.some((c) => c.dokument_id === d.id && c.status === 'aaben')));
    return (todo ?? p.dokumenter[0])?.id ?? GENERELT;
  });
  const dok = p.dokumenter.find((d) => d.id === valgtDok) ?? null;
  const [valgt, setValgt] = useState<string | null>(null);
  const [hop, setHop] = useState<{ side: number; y: number; n: number } | null>(null);
  const [omraade, setOmraade] = useState(false);
  const [visAendr, setVisAendr] = useState(true);
  const [antalAendr, setAntalAendr] = useState(0);
  const [kladde, setKladde] = useState<Kladde | null>(null);
  const [filter, setFilter] = useState<'mine' | 'alle'>('mine');
  const [besked, setBesked] = useState('');
  const [arbejder, setArbejder] = useState(false);
  const [udgiv, setUdgiv] = useState(false);

  // Dokumentlink fra en notifikation (?k=<kommentar>) åbner kommentaren.
  useEffect(() => {
    const id = new URLSearchParams(location.search).get('k');
    const c = id && p.kommentarer.find((x) => x.id === id);
    if (c) { setValgtDok(c.dokument_id ?? GENERELT); setValgt(c.id); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const kontrollantM = p.medlemmer.find((m) => m.rolle === 'kontrollant');
  const kontrollantNavn = kontrollantM ? visNavn(kontrollantM.navn, kontrollantM.email) : null;
  const iDok = (id: string) => kommentarer.filter((c) => (id === GENERELT ? !c.dokument_id : c.dokument_id === id));
  const tilMig = (c: Kommentar) => (erKontrollant ? c.status === 'besvaret' : c.status === 'aaben');
  const synlige = iDok(valgtDok).filter((c) => filter === 'alle' || !minTur || tilMig(c) || c.id === valgt || (erKontrollant && c.status === 'aaben' && c.runde === k?.runde))
    .sort((a, b) => (a.side ?? 0) - (b.side ?? 0) || (a.markering?.[0]?.y ?? 0) - (b.markering?.[0]?.y ?? 0) || sorterNr(a.nr, b.nr));

  const aabne = kommentarer.filter((c) => c.status === 'aaben').length;
  const besvarede = kommentarer.filter((c) => c.status === 'besvaret').length;
  const lukkede = kommentarer.filter((c) => c.status === 'lukket').length;

  async function koer(fn: () => Promise<{ fejl: string | null }>, ok?: string) {
    setArbejder(true); setBesked('');
    const r = await fn();
    setArbejder(false);
    if (r.fejl) { setBesked(r.fejl); return false; }
    if (ok) setBesked(ok);
    opdater();
    return true;
  }

  function vaelgKommentar(c: Kommentar) {
    setValgt(c.id);
    if (c.side) setHop({ side: c.side, y: c.markering?.[0]?.y ?? 0, n: Date.now() });
  }

  // Primær handling i toppen: altid den næste ting, der skal ske.
  let primaer: { label: string; run: () => void; deaktiv?: string; ikon: React.ReactNode } | null = null;
  if (k && minTur && erKontrollant) {
    const alleLukket = kommentarer.every((c) => c.status === 'lukket');
    primaer = alleLukket
      ? { label: 'Godkend kontrol', ikon: <SealCheck size={18} aria-hidden />, run: () => koer(() => godkend(p.sag.id), 'Kontrollen er godkendt, og kontrolskemaet er udgivet.') }
      : {
        label: `Afslut runde ${k.runde}`, ikon: <PaperPlaneTilt size={18} aria-hidden />,
        deaktiv: besvarede ? `${besvarede} besvarede ${besvarede === 1 ? 'punkt mangler' : 'punkter mangler'} din vurdering` : undefined,
        run: () => koer(() => afslutRunde(p.sag.id), 'Runden er afsluttet og sendt til de udførende.'),
      };
  } else if (k && minTur) {
    primaer = {
      label: 'Send tilbage til kontrol', ikon: <PaperPlaneTilt size={18} aria-hidden />,
      deaktiv: aabne ? `${aabne} ${aabne === 1 ? 'kommentar mangler' : 'kommentarer mangler'} svar` : undefined,
      run: () => sendTilbageMedAendringer(),
    };
  }

  /** Låser ændrede dokumenter som ny udgave og sender derefter tilbage. */
  async function sendTilbageMedAendringer() {
    setArbejder(true);
    for (const [i, d] of p.dokumenter.entries()) {
      setBesked(`Tjekker ændringer i ${d.kode ?? d.navn} (${i + 1} af ${p.dokumenter.length})…`);
      const r = await fetch(`/sager/${p.sag.id}/kontrol/laas`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(d.kode ? { kode: d.kode } : { fil: d.fil }) })
        .then((x) => x.json() as Promise<{ fejl: string | null }>).catch(() => ({ fejl: `${d.navn} kunne ikke låses.` }));
      if (r.fejl) { setBesked(`${r.fejl} Ret det og prøv igen.`); setArbejder(false); return; }
    }
    setArbejder(false);
    await koer(() => sendTilbage(p.sag.id), 'Sendt tilbage til kontrol. Kontrollanten har fået besked.');
  }

  const kanKommentere = erKontrollant && k?.status === 'til_kontrol';
  const fremh = dok ? iDok(dok.id).filter((c) => c.side && c.markering?.length).map((c) => ({
    id: c.id, side: c.side!, rects: c.markering!, nr: c.nr, aktiv: c.id === valgt, lukket: c.status === 'lukket',
  })) : []
  // Markeringen til den kommentar, der skrives lige nu, bliver stående på siden.
  if (dok && kladde?.side && kladde.rects && kladde.dokumentId === dok.id) fremh.push({ id: 'ny', side: kladde.side, rects: kladde.rects, nr: 'Ny', aktiv: true, lukket: false });
  const kand = useMemo(() => kandidater(p.versioner, p.uploads, p.dokumenter), [p.versioner, p.uploads, p.dokumenter]);
  const trin = trinFor(k);

  return (
    <div className="ks">
      <header className="top ks-top">
        <Link href={erKontrollant ? '/sager' : `/sager/${p.sag.id}`} className="btn ikon" aria-label={erKontrollant ? 'Til forsiden' : `Tilbage til ${p.sag.navn}`}>
          <ArrowLeft size={18} aria-hidden />
        </Link>
        <div className="ks-titel">
          <strong>{p.sag.navn}</strong>
          <span className="muted">{k ? `Kontrol ${String(k.nr).padStart(2, '0')} · runde ${k.runde}` : 'Kontrol'}</span>
        </div>
        <Fremdrift trin={trin} />
        <span className="grow" />
        <span aria-live="polite" className={`ks-besked ${besked && /kunne ikke|mangler|skal|Kun |ikke /.test(besked) ? 'err' : 'muted'}`}>{besked || primaer?.deaktiv}</span>
        <Klokke />
        {primaer && (
          <button className="btn primary" disabled={arbejder || !!primaer.deaktiv} onClick={primaer.run} title={primaer.deaktiv}>
            {primaer.ikon}{arbejder ? 'Arbejder…' : primaer.label}
          </button>
        )}
        {k && !minTur && (
          <span className="ks-tur muted">
            {k.status === 'godkendt' ? <><SealCheck size={18} aria-hidden className="ok" /> Godkendt {k.godkendt ? kortDato(k.godkendt) : ''}</>
              : erKontrollant ? 'Hos de udførende' : `Hos ${kontrollantNavn ?? 'kontrollanten'}`}
          </span>
        )}
        {k?.status === 'godkendt' && p.skema && (
          <Underskrift sagId={p.sag.id} kode={SKEMA_KODE} revision={p.skema.revision} underskrifter={p.skema.underskrifter}
            mig={p.mig} kanUnderskrive primary={!p.skema.underskrifter.some((u) => u.bruger === p.mig)} />
        )}
      </header>

      {!k || !p.dokumenter.length ? (
        <main className="page ks-tom">
          <FilePdf size={32} className="muted" aria-hidden />
          <h1>{erKontrollant ? 'Intet til kontrol endnu' : 'Udgiv dokumenter til kontrol'}</h1>
          <p className="muted">
            {erKontrollant
              ? 'Du får en notifikation i Structly, så snart de udførende udgiver dokumenter til dig.'
              : 'Vælg de dokumenter, der skal kontrolleres. De låses som en fast udgave, og kontrollanten får besked.'}
          </p>
          {!erKontrollant && <button className="btn primary" onClick={() => setUdgiv(true)}><UploadSimple size={18} aria-hidden />Udgiv til kontrol</button>}
        </main>
      ) : (
        <div className="ks-krop">
          <nav className="ks-doks" aria-label="Dokumenter i kontrollen">
            <h2 className="ks-h">Dokumenter</h2>
            <select className="ks-doks-valg" value={valgtDok} onChange={(e) => { setValgtDok(e.target.value); setKladde(null); }} aria-label="Vælg dokument">
              {p.dokumenter.map((d) => <option key={d.id} value={d.id}>{d.kode ?? d.navn}</option>)}
              <option value={GENERELT}>Generelt</option>
            </select>
            <ul>
              {[...p.dokumenter, null].map((d) => {
                const id = d?.id ?? GENERELT;
                const cs = iDok(id);
                const todo = cs.filter(tilMig).length;
                const aendret = !!d && d.runde === k.runde && k.runde > 1;
                return (
                  <li key={id}>
                    <button className={`ks-dok${id === valgtDok ? ' valgt' : ''}`} aria-current={id === valgtDok ? 'true' : undefined}
                      onClick={() => { setValgtDok(id); setKladde(null); setValgt(null); }}>
                      <DokStatus d={d} erKontrollant={erKontrollant} />
                      <span className="ks-dok-navn">
                        <span>{d ? d.kode ?? d.navn : 'Generelt'}</span>
                        <span className="muted">{d ? (d.kode ? d.navn.slice(d.kode.length + 1) : 'Uploadet fil') : 'Kommentarer til hele materialet'}</span>
                      </span>
                      <span className="ks-dok-tal num">
                        {aendret && <span className="ks-ny">Ændret</span>}
                        {todo > 0 && minTur ? <span className="ks-antal" aria-label={`${todo} til dig`}>{todo}</span> : cs.length ? <span className="muted">{cs.length}</span> : null}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
            <div className="ks-sum muted num">
              <span>{aabne} åbne</span><span>{besvarede} besvarede</span><span>{lukkede} lukkede</span>
            </div>
            {!erKontrollant && k.status !== 'godkendt' && (
              <button className="btn" onClick={() => setUdgiv(true)}><UploadSimple size={18} aria-hidden />Udgiv flere dokumenter</button>
            )}
            <p className="ks-folk muted">
              Kontrollant: {kontrollantNavn ?? '–'}<br />Udførende: {[visNavn(p.ejer.navn, p.ejer.email), ...p.medlemmer.filter((m) => m.rolle === 'udfoerende').map((m) => visNavn(m.navn, m.email))].join(', ')}
            </p>
          </nav>

          <section className="ks-midte" aria-label="Dokument">
            {dok ? (
              <>
                <div className="ks-vaerktoej">
                  <strong className="ks-dok-titel">{dok.navn}</strong>
                  {kanKommentere && (
                    <div className="seg" role="group" aria-label="Markering">
                      <button aria-pressed={!omraade} onClick={() => setOmraade(false)} title="Markér tekst og kommentér"><TextT size={16} aria-hidden />Tekst</button>
                      <button aria-pressed={omraade} onClick={() => setOmraade(true)} title="Træk en firkant om en figur eller et område på en tegning"><Selection size={16} aria-hidden />Område</button>
                    </div>
                  )}
                  {dok.forrigeUrl && (
                    <label className="ks-skift">
                      <input type="checkbox" checked={visAendr} onChange={(e) => setVisAendr(e.target.checked)} />
                      Vis ændringer{antalAendr ? ` (${antalAendr})` : ''}
                    </label>
                  )}
                  <span className="grow" />
                  {kanKommentere && (
                    <button className="btn" onClick={() => setKladde({ dokumentId: dok.id, side: null, rects: null, citat: null, afsnit: null })}>
                      <ChatCircleText size={18} aria-hidden />Kommentar til hele dokumentet
                    </button>
                  )}
                  {kanKommentere && (
                    <label className="ks-skift">
                      <input type="checkbox" checked={dok.set_status === 'faerdig'}
                        onChange={(e) => koer(() => saetGennemgaaet(p.sag.id, dok.id, e.target.checked))} />
                      Gennemgået
                    </label>
                  )}
                  {!erKontrollant && dok.kode && (
                    <Link className="btn" href={`/sager/${p.sag.id}/${encodeURIComponent(dok.kode)}`} target="_blank" title="Ret dokumentet i editoren (ny fane). Ændringer sendes med, når du sender tilbage.">
                      <ArrowSquareOut size={18} aria-hidden />Ret i editoren
                    </Link>
                  )}
                </div>
                {omraade && kanKommentere && <p className="ks-tip muted">Træk en firkant om det, du vil kommentere.</p>}
                <PdfVisning key={dok.id} url={dok.url} forrigeUrl={k.runde > 1 && dok.runde === k.runde ? dok.forrigeUrl : null}
                  afsnit={dok.kode ? p.afsnit[dok.kode] : undefined} fremhaevninger={fremh}
                  kanMarkere={kanKommentere} omraade={omraade} visAendringer={visAendr} hopTil={hop}
                  onMarkering={(m) => { setKladde({ ...m, dokumentId: dok.id }); setOmraade(false); }}
                  onVaelg={(id) => { setValgt(id); setFilter('alle'); document.getElementById(`k-${id}`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }}
                  onAendringer={setAntalAendr} onFejl={setBesked} />
              </>
            ) : (
              <div className="ks-generelt">
                <h2>Generelle kommentarer</h2>
                <p className="muted">Kommentarer, der gælder hele materialet og ikke ét bestemt dokument.</p>
                {kanKommentere && (
                  <button className="btn primary" onClick={() => setKladde({ dokumentId: null, side: null, rects: null, citat: null, afsnit: null })}>
                    <ChatCircleText size={18} aria-hidden />Ny generel kommentar
                  </button>
                )}
              </div>
            )}
          </section>

          <aside className="ks-panel" aria-label="Kommentarer">
            <div className="ks-panel-top">
              <h2 className="ks-h">Kommentarer</h2>
              {minTur && (
                <div className="seg lille" role="group" aria-label="Filter">
                  <button aria-pressed={filter === 'mine'} onClick={() => setFilter('mine')}>Til dig</button>
                  <button aria-pressed={filter === 'alle'} onClick={() => setFilter('alle')}>Alle</button>
                </div>
              )}
            </div>
            {kladde && (
              <NyKommentar kladde={kladde} dok={dok} onLuk={() => setKladde(null)}
                onGem={async (alv, tekst) => {
                  const ok = await koer(async () => {
                    const r = await opretKommentar(p.sag.id, {
                      dokumentId: kladde.dokumentId, afsnit: kladde.afsnit, side: kladde.side, citat: kladde.citat,
                      markering: kladde.rects, alvorlighed: alv, tekst,
                    });
                    if (!r.fejl && r.id) setValgt(r.id);
                    return r;
                  });
                  if (ok) setKladde(null);
                  return ok;
                }} />
            )}
            {!synlige.length && !kladde && (
              <p className="ks-ingen muted">
                {kanKommentere
                  ? (iDok(valgtDok).length ? 'Ingen punkter venter på dig her.' : dok ? 'Markér tekst i dokumentet for at kommentere.' : 'Ingen generelle kommentarer.')
                  : iDok(valgtDok).length ? 'Alt er besvaret her.' : 'Ingen kommentarer til dette dokument.'}
              </p>
            )}
            <ol className="ks-liste">
              {synlige.map((c) => (
                <KommentarKort key={c.id} c={c} aktiv={c.id === valgt} rolle={p.rolle} mig={p.mig} kontrol={k}
                  onVaelg={() => vaelgKommentar(c)} koer={koer} sagId={p.sag.id} />
              ))}
            </ol>
          </aside>
        </div>
      )}

      {!erKontrollant && (
        <UdgivDialog sagId={p.sag.id} aaben={udgiv} kandidater={kand} kontrollant={kontrollantNavn} status={k?.status ?? null}
          onLuk={() => { setUdgiv(false); opdater(); }} />
      )}
    </div>
  );
}


function DokStatus({ d, erKontrollant }: { d: KontrolDokument | null; erKontrollant: boolean }) {
  if (!d || !erKontrollant) return <FilePdf size={18} aria-hidden className="muted" />;
  if (d.set_status === 'faerdig') return <CheckCircle size={18} weight="fill" className="ok" aria-label="Gennemgået" />;
  if (d.set_status === 'i_gang') return <CircleHalf size={18} weight="fill" className="acc" aria-label="I gang" />;
  return <Circle size={18} className="muted" aria-label="Ikke set" />;
}

function NyKommentar({ kladde, dok, onGem, onLuk }: {
  kladde: Kladde; dok: KontrolDokument | null; onGem: (a: Alvorlighed, t: string) => Promise<boolean>; onLuk: () => void;
}) {
  const [alv, setAlv] = useState<Alvorlighed>('skal');
  const [tekst, setTekst] = useState('');
  const [gemmer, setGemmer] = useState(false);
  const ref = useRef<HTMLTextAreaElement>(null);
  useEffect(() => { ref.current?.focus(); }, [kladde]);
  const sted = [dok ? dok.kode ?? dok.navn : 'Generelt', kladde.afsnit, kladde.side ? `side ${kladde.side}` : (dok ? 'hele dokumentet' : null)].filter(Boolean).join(' · ');
  return (
    <form className="ks-ny-k" onSubmit={async (e) => { e.preventDefault(); setGemmer(true); await onGem(alv, tekst); setGemmer(false); }}>
      <div className="ks-ny-hoved">
        <span className="ks-sted">{sted}</span>
        <button type="button" className="btn ikon" onClick={onLuk} aria-label="Fortryd kommentar"><X size={16} aria-hidden /></button>
      </div>
      {kladde.citat && <blockquote className="ks-citat">{kladde.citat}</blockquote>}
      <div className="seg lille" role="radiogroup" aria-label="Alvorlighed">
        {(Object.keys(ALVORLIGHED) as Alvorlighed[]).map((a) => (
          <button type="button" key={a} role="radio" aria-checked={alv === a} aria-pressed={alv === a} onClick={() => setAlv(a)} className={`alv-${a}`}>{ALVORLIGHED[a]}</button>
        ))}
      </div>
      <label className="f"><span className="sr">Kommentar</span>
        <textarea ref={ref} rows={3} value={tekst} onChange={(e) => setTekst(e.target.value)} placeholder="Skriv kommentaren…" required />
      </label>
      <div className="ks-knapper">
        <button type="submit" className="btn primary" disabled={gemmer || !tekst.trim()}>{gemmer ? 'Gemmer…' : 'Gem kommentar'}</button>
      </div>
    </form>
  );
}

function KommentarKort({ c, aktiv, rolle, mig, kontrol, onVaelg, koer, sagId }: {
  c: Kommentar; aktiv: boolean; rolle: Rolle; mig: string; kontrol: Kontrol;
  onVaelg: () => void; koer: (fn: () => Promise<{ fejl: string | null }>, ok?: string) => Promise<boolean>; sagId: string;
}) {
  const erKontrollant = rolle === 'kontrollant';
  const mitSvar = [...c.indlaeg].reverse().find((i) => i.rolle === 'udfoerende' && i.runde === kontrol.runde);
  const kanSvare = !erKontrollant && kontrol.status === 'rettelser' && c.status !== 'lukket';
  const kanVurdere = erKontrollant && kontrol.status === 'til_kontrol' && c.status !== 'lukket';
  const kanRette = erKontrollant && kontrol.status === 'til_kontrol' && c.status === 'aaben' && c.runde === kontrol.runde && !c.indlaeg.length && c.oprettet_af === mig;
  const [svar, setSvar] = useState(mitSvar?.tekst ?? '');
  const [svarAaben, setSvarAaben] = useState(kanSvare && !mitSvar);
  const [genaabn, setGenaabn] = useState<string | null>(null);
  const [retter, setRetter] = useState<string | null>(null);
  const [sletSpg, setSletSpg] = useState(false);
  useEffect(() => { setSvarAaben(kanSvare && !mitSvar); setSvar(mitSvar?.tekst ?? ''); }, [kanSvare, mitSvar]);

  return (
    <li id={`k-${c.id}`} className={`ks-k${aktiv ? ' aktiv' : ''} status-${c.status}`}>
      <button type="button" className="ks-k-hoved" onClick={onVaelg} aria-expanded={aktiv}>
        <span className="ks-nr num">{c.nr}</span>
        <span className={`chip alv-${c.alvorlighed}`}>{ALVORLIGHED[c.alvorlighed]}</span>
        <span className="grow" />
        <span className={`chip status-${c.status}`}>{KOMMENTAR_STATUS[c.status]}</span>
      </button>
      {(c.afsnit || c.side) && (
        <button type="button" className="ks-sted link" onClick={onVaelg}>{[c.afsnit, c.side ? `side ${c.side}` : null].filter(Boolean).join(' · ')}</button>
      )}
      {c.citat && <blockquote className="ks-citat">{c.citat}</blockquote>}
      {retter !== null ? (
        <form className="ks-svar" onSubmit={async (e) => { e.preventDefault(); if (await koer(() => retKommentar(sagId, c.id, { tekst: retter }))) setRetter(null); }}>
          <textarea rows={3} value={retter} onChange={(e) => setRetter(e.target.value)} aria-label={`Ret kommentar ${c.nr}`} autoFocus />
          <div className="ks-knapper">
            <button type="button" className="btn" onClick={() => setRetter(null)}>Fortryd</button>
            <button type="submit" className="btn primary" disabled={!retter.trim()}>Gem</button>
          </div>
        </form>
      ) : <p className="ks-tekst">{c.tekst}</p>}

      {c.indlaeg.length > 0 && (
        <ol className="ks-traad">
          {c.indlaeg.filter((i) => !(kanSvare && i === mitSvar && svarAaben)).map((i) => (
            <li key={i.id} className={`ind-${i.type}`}>
              <span className="ks-ind-hoved"><strong>{INDLAEG[i.type]}</strong><span className="muted"> · {i.forfatter_navn ?? ''} · {kortDato(i.oprettet)}</span></span>
              {i.tekst && <span className="ks-ind-tekst">{i.tekst}</span>}
            </li>
          ))}
        </ol>
      )}

      {kanSvare && (svarAaben ? (
        <div className="ks-svar">
          {c.ai_forslag && !svar && (
            <div className="ks-ai">
              <span><Sparkle size={14} aria-hidden /> AI-forslag</span>
              <p>{c.ai_forslag}</p>
              <button type="button" className="btn lille" onClick={() => setSvar(c.ai_forslag ?? '')}>Brug forslaget</button>
            </div>
          )}
          <label className="f"><span className="sr">Svar på {c.nr}</span>
            <textarea rows={2} value={svar} onChange={(e) => setSvar(e.target.value)} placeholder="Hvad er rettet, eller hvorfor ikke…" />
          </label>
          <div className="ks-knapper">
            <button type="button" className="btn" onClick={() => koer(() => besvar(sagId, c.id, 'uenig', svar))} title="Begrundelse kræves">Ikke enig</button>
            <button type="button" className="btn primary" onClick={() => koer(() => besvar(sagId, c.id, 'rettet', svar))}><CheckCircle size={16} aria-hidden />Rettet</button>
          </div>
        </div>
      ) : (
        <button type="button" className="btn lille" onClick={() => setSvarAaben(true)}>Ret svar</button>
      ))}

      {kanVurdere && (genaabn !== null ? (
        <form className="ks-svar" onSubmit={async (e) => { e.preventDefault(); if (await koer(() => vurder(sagId, c.id, 'genaabnet', genaabn))) setGenaabn(null); }}>
          <label className="f"><span className="sr">Hvad mangler for {c.nr}</span>
            <textarea rows={2} value={genaabn} onChange={(e) => setGenaabn(e.target.value)} placeholder="Hvad mangler stadig…" autoFocus />
          </label>
          <div className="ks-knapper">
            <button type="button" className="btn" onClick={() => setGenaabn(null)}>Fortryd</button>
            <button type="submit" className="btn primary" disabled={!genaabn.trim()}>Genåbn</button>
          </div>
        </form>
      ) : (
        <div className="ks-knapper">
          {kanRette && !sletSpg && <button type="button" className="btn lille" onClick={() => setRetter(c.tekst)}>Ret</button>}
          {kanRette && (sletSpg
            ? <><span className="muted">Slet {c.nr}?</span>
              <button type="button" className="btn lille" onClick={() => setSletSpg(false)}>Nej</button>
              <button type="button" className="btn lille err" onClick={() => koer(() => retKommentar(sagId, c.id, null))}>Slet</button></>
            : <button type="button" className="btn lille err" onClick={() => setSletSpg(true)}>Slet</button>)}
          <span className="grow" />
          {c.status === 'besvaret' && <button type="button" className="btn lille" onClick={() => setGenaabn('')}>Genåbn</button>}
          {(c.status === 'besvaret' || c.runde < kontrol.runde) && (
            <button type="button" className="btn lille primary" onClick={() => koer(() => vurder(sagId, c.id, 'lukket'))}><CheckCircle size={16} aria-hidden />Luk punkt</button>
          )}
        </div>
      ))}
    </li>
  );
}
