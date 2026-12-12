// Dokumenter, der kan udgives til kontrol, med forvalg: nye og ændrede er valgt på forhånd.
import { DOKUMENTER } from '@/lib/dokumenter';
import { mappeFor } from '@/lib/mappestruktur';
import { KAN_KONTROLLERES } from '@/lib/kontrol-felles';
import type { Kandidat } from '@/components/UdgivDialog';

type V = { kode: string; version: number };
type U = { mappe: string; navn: string; aendret: string | null };
type KD = { kode: string | null; fil: string | null; version: number | null; kilde_aendret: string | null };

const SKEMA = 'B3.1.1.1';
const tid = (t: string | null) => (t ? new Date(t).getTime() : 0);
const kort = (mappe: string) => mappe.split('/').map((d) => d.split(' - ')[0]).join(' › ');

/** kun: nøglen på ét dokument, der skal være det eneste valgte (fra højreklik på en fil). */
export function kandidater(versioner: V[], uploads: U[], iKontrol: KD[], kun?: string): Kandidat[] {
  const ud: Kandidat[] = [];
  for (const d of DOKUMENTER) {
    if (d.kode === SKEMA) continue;
    const v = versioner.find((x) => x.kode === d.kode);
    if (!v) continue;
    const k = iKontrol.find((x) => x.kode === d.kode);
    const aendret = !k || k.version !== v.version;
    ud.push({
      noegle: `kode:${d.kode}`, navn: `${d.kode} ${d.titel}`, sted: kort(mappeFor(d.kode)?.navn ?? ''), emne: { kode: d.kode },
      valgt: aendret, note: !k ? `Version ${v.version}` : aendret ? `Ændret siden kontroludgaven (version ${v.version})` : 'Uændret i kontrol',
    });
  }
  for (const u of uploads) {
    if (!KAN_KONTROLLERES.test(u.navn) || u.mappe.startsWith('X1')) continue;
    const fil = `${u.mappe}/${u.navn}`;
    const k = iKontrol.find((x) => x.fil === fil);
    const aendret = !!k && tid(k.kilde_aendret) !== tid(u.aendret);
    ud.push({
      noegle: `fil:${fil}`, navn: u.navn, sted: kort(u.mappe), emne: { fil },
      valgt: aendret, note: !k ? undefined : aendret ? 'Ændret siden kontroludgaven' : 'Uændret i kontrol',
    });
  }
  return kun ? ud.map((k) => ({ ...k, valgt: k.noegle === kun })) : ud;
}
