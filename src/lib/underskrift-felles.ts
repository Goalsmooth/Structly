// Digital underskrift: typer og tekster, som både server og browser bruger.

export type Underskrift = {
  id: string; sag_id: string | null; sag_navn: string; sagsnummer: string | null; kode: string; dokument_navn: string;
  version: number; revision: string; verifikation: string; rolle: 'udfoerende' | 'kontrollant';
  bruger: string | null; navn: string; email: string; metode: string; sha256: string; oprettet: string;
};

/** Det, browseren får at se om en underskrift (uden IP, browser og sti). */
export type UnderskriftKort = Pick<Underskrift, 'id' | 'kode' | 'version' | 'revision' | 'verifikation' | 'rolle' | 'bruger' | 'navn' | 'oprettet'>;

export const ROLLE_TEKST: Record<Underskrift['rolle'], string> = {
  udfoerende: 'Udarbejdet af (udførende)',
  kontrollant: 'Kontrolleret af (uafhængig kontrollant)',
};

const tid = new Intl.DateTimeFormat('da-DK', {
  day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Copenhagen',
});
export const underskriftTid = (iso: string) => tid.format(new Date(iso));

/** Kontrolkoden skrives i grupper, så den er let at taste: 7KQ4-M2XD-9P. */
export const visKode = (k: string) => k.match(/.{1,4}/g)!.join('-');
export const renKode = (k: string) => k.toUpperCase().replace(/[^0-9A-Z]/g, '');

/** Underskrifterne af den viste version af et dokument. */
export const underskrifterFor = (alle: UnderskriftKort[], kode: string, version: number | undefined) =>
  version == null ? [] : alle.filter((u) => u.kode === kode && u.version === version);
