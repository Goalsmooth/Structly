'use client';

// Sagens forside: faner med dokumentlisten (standard) og filerne (stifinderen).
// Fanen skiftes i browseren uden serverkald; #filer eller ?mappe= i adressen åbner filerne.
import Link from 'next/link';
import { startTransition, useEffect, useMemo, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { SealCheck } from '@phosphor-icons/react';
import { DOKUMENTER } from '@/lib/dokumenter';
import { kandidater } from '@/lib/kontrol-kandidater';
import { UdgivDialog } from '@/components/UdgivDialog';
import { Underskrift } from '@/components/Underskrift';
import { underskrifterFor, type UnderskriftKort } from '@/lib/underskrift-felles';
import type { Sag } from '@/lib/sag';
import { aendretDato, seneste, udgivet, type Upload, type Version } from './sagsfiler';
import { Stifinder, type KontrolInfo } from './Stifinder';
import { SagFaner } from './SagFaner';

type Props = { sag: Sag; versioner: Version[]; uploads: Upload[]; kontrol: KontrolInfo; aabne: number; underskrifter: UnderskriftKort[]; mig: string };

export function SagVisning({ sag, versioner, uploads, kontrol, aabne, underskrifter, mig }: Props) {
  const mappe = useSearchParams().get('mappe');
  const [vis, setVis] = useState<'dokumenter' | 'filer'>(mappe ? 'filer' : 'dokumenter');
  useEffect(() => { if (location.hash === '#filer') setVis('filer'); }, []);
  const skift = (v: 'dokumenter' | 'filer') => {
    setVis(v);
    window.history.replaceState(null, '', v === 'filer' ? `/sager/${sag.id}#filer` : `/sager/${sag.id}`);
  };
  return (
    <>
      <SagFaner sagId={sag.id} aktiv={vis} aabne={aabne} onSkift={skift} />
      {vis === 'filer'
        ? <Stifinder sag={sag} versioner={versioner} uploads={uploads} kontrol={kontrol} />
        : <Dokumenter sag={sag} versioner={versioner} uploads={uploads} kontrol={kontrol} underskrifter={underskrifter} mig={mig} />}
    </>
  );
}

/** Alle sagens dokumenter i én liste med status. Ét klik åbner dokumentet. */
function Dokumenter({ sag, versioner, uploads, kontrol, underskrifter, mig }: Omit<Props, 'aabne'>) {
  const router = useRouter();
  const [udgiv, setUdgiv] = useState(false);
  const kand = useMemo(() => (udgiv ? kandidater(versioner, uploads, kontrol.dokumenter) : []), [udgiv, versioner, uploads, kontrol.dokumenter]);
  const aabenKontrol = kontrol.status === 'til_kontrol' || kontrol.status === 'rettelser';
  const startet = DOKUMENTER.filter((d) => seneste(versioner, d.kode)).length;

  function status(kode: string): { tekst: string; klasse: string; handling: string } {
    const v = seneste(versioner, kode);
    if (!v) return { tekst: 'Ikke startet', klasse: '', handling: 'Generér' };
    if (aabenKontrol && kontrol.dokumenter.some((d) => d.kode === kode)) return { tekst: 'I kontrol', klasse: 'afventer', handling: 'Åbn' };
    if (v.kilde === 'ai') return { tekst: 'AI-udkast', klasse: 'afventer', handling: 'Gennemlæs' };
    const u = udgivet(versioner, kode);
    if (u) return { tekst: `Rev. ${u.revision} udgivet`, klasse: 'ok', handling: 'Åbn' };
    return { tekst: 'Under udarbejdelse', klasse: '', handling: 'Åbn' };
  }

  return (
    <div className="card dl" style={{ padding: 0 }}>
      <div className="dl-bar">
        <span className="muted">{startet} af {DOKUMENTER.length} dokumenter er startet</span>
        <span style={{ flex: 1 }} />
        <button className={kontrol.status === null && startet > 0 ? 'btn primary' : 'btn'} onClick={() => setUdgiv(true)}
          title="Lås dokumenter som en fast udgave, som den uafhængige kontrollant kan kommentere">
          <SealCheck size={18} aria-hidden />Udgiv til kontrol
        </button>
      </div>
      <div className="dl-raekke dl-hoved" aria-hidden>
        <span>Nr.</span><span>Dokument</span><span>Status</span><span className="dl-bred">Senest gemt</span><span />
      </div>
      <ul className="sf-liste" aria-label="Sagens dokumenter">
        <li className="dl-raekke">
          <strong className="num">A0</strong>
          <Link className="dl-aabn" href={`/sager/${sag.id}/dokumentliste`}>Dokumentfortegnelse</Link>
          <span><span className="maerke">Opdateres automatisk</span></span>
          <span className="dl-bred muted num" />
          <Link className="dl-handling" href={`/sager/${sag.id}/dokumentliste`}>Åbn</Link>
        </li>
        {DOKUMENTER.map((d) => {
          const s = status(d.kode);
          const u = udgivet(versioner, d.kode);
          const href = `/sager/${sag.id}/${encodeURIComponent(d.kode)}`;
          return (
            <li key={d.kode} className="dl-raekke">
              <strong className="num">{d.kode}</strong>
              <Link className="dl-aabn" href={href}>{d.titel}</Link>
              <span className="dl-status">
                <span className={`maerke ${s.klasse}`}>{s.tekst}</span>
                {u && s.klasse === 'ok' && (
                  <Underskrift sagId={sag.id} kode={d.kode} revision={u.revision!} mig={mig} kanUnderskrive
                    underskrifter={underskrifterFor(underskrifter, d.kode, u.version)} />
                )}
              </span>
              <span className="dl-bred muted num">{aendretDato(seneste(versioner, d.kode)?.oprettet)}</span>
              <Link className="dl-handling" href={href}>{s.handling}</Link>
            </li>
          );
        })}
      </ul>
      <UdgivDialog sagId={sag.id} aaben={udgiv} kandidater={kand} kontrollant={kontrol.kontrollant} status={kontrol.status}
        onLuk={() => { setUdgiv(false); startTransition(() => router.refresh()); }} />
    </div>
  );
}
