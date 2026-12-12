// Firmaprofilens felter i skabelonerne. Bruges både på serveren og i browseren (ingen serverkode her).

export type FirmaProfil = {
  id: string; navn: string; kort: string; adresse: string; postby: string; telefon: string; email: string; web: string;
  farve: string | null; logo_sti: string | null; brevpapir_sti: string | null; brevpapir_navn: string | null;
};
export type FirmaLayout = { profil: FirmaProfil; logo: Uint8Array | null; brevpapir: Uint8Array | null };

/** Skabelonernes neutrale farve (overskrifter, sidehoved). Byttes med firmaets farve. Samme som FARVE i tools/neutraliser_skabeloner.py. */
export const STANDARD_FARVE = '1F3A5F';

export const gyldigFarve = (f: string | null | undefined) => (f && /^[0-9A-Fa-f]{6}$/.test(f) ? f.toUpperCase() : null);

/** Værdier til skabelonernes firmafelter. Tomme felter bliver tomme; mangler navnet, står der en pladsholder. */
export function firmaFelter(p: FirmaProfil | null | undefined): Record<string, string> {
  const navn = p?.navn.trim() || '[Firmanavn]';
  const kort = p?.kort.trim() || p?.navn.trim() || '[Firma]';
  const t = (s: string | undefined) => s?.trim() ?? '';
  return {
    Firmanavn: navn,
    Firma_kort: kort,
    Firmaadresse: t(p?.adresse),
    Firmapostby: t(p?.postby),
    Firmatelefon: t(p?.telefon) ? `Telefon ${t(p?.telefon)}` : '',
    Firmaemail: t(p?.email),
    Firmaweb: t(p?.web),
    Firmasidefod: [navn, t(p?.adresse), t(p?.postby), t(p?.telefon) && `Tlf. ${t(p?.telefon)}`, t(p?.web)].filter(Boolean).join(' · '),
  };
}
