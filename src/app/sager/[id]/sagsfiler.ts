// Fælles hjælpere til sagens filer i browseren: Word-dokumenter med stamdata og ZIP af hele mappestrukturen.
import JSZip from 'jszip';
import type { SupabaseClient } from '@supabase/supabase-js';
import { findDokument } from '@/lib/dokumenter';
import { MAPPER, filnavn, uploadSti } from '@/lib/mappestruktur';
import { feltvaerdier, type Sag } from '@/lib/sag';
import { udfyldFelter } from '@/lib/felter';

export type Version = {
  kode: string; version: number; sti: string; kilde: string; oprettet: string;
  revision: string | null; revisionsdato: string | null;
};
export type Upload = { mappe: string; navn: string; stoerrelse: number; aendret: string | null };

const helt = new Intl.NumberFormat('da-DK', { maximumFractionDigits: 0 });
const decimal = new Intl.NumberFormat('da-DK', { maximumFractionDigits: 1 });
export const stoerrelse = (b: number) =>
  b >= 1e6 ? `${decimal.format(b / 1e6)} MB` : `${helt.format(Math.max(1, b / 1e3))} kB`;

const datoFmt = new Intl.DateTimeFormat('da-DK', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
export const aendretDato = (iso: string | null | undefined) => (iso ? datoFmt.format(new Date(iso)) : '');

export const seneste = (versioner: Version[], kode: string) => versioner.find((v) => v.kode === kode);
export const udgivet = (versioner: Version[], kode: string) => versioner.find((v) => v.kode === kode && v.revision);

/** Filnavn efter firmaets konvention, med endelse. */
export const dokumentNavn = (sag: Sag, kode: string) => (kode === 'A0'
  ? filnavn(sag.sagsnummer, 'A0', 'Dokumentfortegnelse') + '.xlsx'
  : filnavn(sag.sagsnummer, kode, findDokument(kode)!.titel) + '.docx');

/** Word-filen med opdaterede stamdata. Ikke startede dokumenter tages fra skabelonen. */
export async function dokumentFil(sb: SupabaseClient, sag: Sag, versioner: Version[], kode: string, v?: Version) {
  let buf: ArrayBuffer;
  if (v) {
    const { data, error } = await sb.storage.from('dokumenter').download(v.sti);
    if (error || !data) throw new Error(kode);
    buf = await data.arrayBuffer();
  } else {
    // Skabelonen flettes på serveren, så firmaets logo og brevpapir kommer med.
    const res = await fetch(`/sager/${sag.id}/skabelon/${encodeURIComponent(kode)}`);
    if (!res.ok) throw new Error(kode);
    return new Uint8Array(await res.arrayBuffer());
  }
  const rev = udgivet(versioner, kode);
  return udfyldFelter(buf, feltvaerdier(sag, v?.revision ? v : rev ?? undefined));
}

export function gemFil(data: Blob | Uint8Array, navn: string) {
  const blob = data instanceof Blob ? data : new Blob([data as BlobPart]);
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = navn; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}

/** Hele sagens mappestruktur som ZIP: dokumenter, dokumentliste, uploadede filer og X1 - Aflevering med udgivne revisioner. */
export async function hentZip(sb: SupabaseClient, sag: Sag, versioner: Version[], uploads: Upload[], status: (s: string) => void) {
  const zip = new JSZip();
  const rod = zip.folder(`${sag.sagsnummer || 'Sag'} - ${sag.navn}`.replace(/[\\/:*?"<>|]/g, '-'))!;
  const afl = rod.folder('X1 - Aflevering')!;
  const a0 = await (await fetch(`/sager/${sag.id}/dokumentfortegnelse`)).arrayBuffer();
  for (const m of MAPPER) {
    const mappe = rod.folder(m.navn)!;
    for (const u of m.undermapper ?? []) mappe.folder(u);
    for (const kode of m.dokumenter) {
      status(`Samler ${m.navn}…`);
      if (kode === 'A0') { mappe.file(dokumentNavn(sag, 'A0'), a0); afl.folder(m.navn)!.file(dokumentNavn(sag, 'A0'), a0); continue; }
      mappe.file(dokumentNavn(sag, kode), await dokumentFil(sb, sag, versioner, kode, seneste(versioner, kode)));
      const u = udgivet(versioner, kode);
      if (u) afl.folder(m.navn)!.file(dokumentNavn(sag, kode), await dokumentFil(sb, sag, versioner, kode, u));
    }
  }
  for (const u of uploads) {
    status(`Henter ${u.navn}…`);
    const { data } = await sb.storage.from('dokumenter').download(uploadSti(sag.id, u.mappe, u.navn));
    if (!data) continue;
    rod.file(`${u.mappe}/${u.navn}`, data);
    if (!u.mappe.startsWith('X1')) afl.file(`${u.mappe}/${u.navn}`, data);
  }
  status('Pakker ZIP…');
  gemFil(await zip.generateAsync({ type: 'blob', compression: 'DEFLATE' }), `${sag.sagsnummer || 'Sag'} - ${sag.navn}.zip`);
}

const BILLEDE = /\.(png|jpe?g|gif|webp|svg)$/i;
export const forhaandsvisning = (navn: string): 'pdf' | 'billede' | null =>
  /\.pdf$/i.test(navn) ? 'pdf' : BILLEDE.test(navn) ? 'billede' : null;
