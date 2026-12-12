'use server';

import { randomUUID } from 'node:crypto';
import { revalidatePath } from 'next/cache';
import JSZip from 'jszip';
import { supabaseServer } from '@/lib/supabase/server';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { brugerensFirma } from '@/lib/firma';
import { gyldigFarve } from '@/lib/firma-felter';
import { logoFraBrevpapir } from '@/lib/brevpapir';

type Svar = { fejl?: string; ok?: string };
const besked = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** Brugerens firma. Kun administratorer må ændre det. */
async function admin() {
  const { data } = await (await supabaseServer()).auth.getUser();
  if (!data.user) throw new Error('Du er ikke logget ind.');
  const { profil, rolle } = await brugerensFirma(data.user.id);
  if (rolle !== 'admin') throw new Error('Kun firmaets administrator kan ændre firmaprofilen.');
  return profil;
}

const FELTER = ['navn', 'kort', 'adresse', 'postby', 'telefon', 'email', 'web'] as const;

export async function gemProfil(f: FormData): Promise<Svar> {
  try {
    const p = await admin();
    const v: Record<string, string | null> = {};
    for (const k of FELTER) v[k] = String(f.get(k) ?? '').trim().slice(0, 200);
    const farve = String(f.get('farve') ?? '').replace('#', '');
    v.farve = gyldigFarve(farve);
    const { error } = await supabaseAdmin().from('firmaer').update({ ...v, opdateret: new Date().toISOString() }).eq('id', p.id);
    if (error) throw new Error('Firmaprofilen kunne ikke gemmes.');
    revalidatePath('/firma');
    return { ok: 'Gemt. Dokumenterne får de nye oplysninger, næste gang de åbnes.' };
  } catch (e) { return { fejl: besked(e) }; }
}

/** Adresse, som browseren kan lægge filen op til direkte (filer over 1 MB kan ikke sendes gennem en server action). */
export async function uploadAdresse(type: 'logo' | 'brevpapir'): Promise<{ sti?: string; token?: string; fejl?: string }> {
  try {
    const p = await admin();
    const sti = `${p.id}/upload-${type}-${randomUUID()}`;
    const { data, error } = await supabaseAdmin().storage.from('firma').createSignedUploadUrl(sti);
    if (error || !data) throw new Error('Upload kunne ikke startes.');
    return { sti, token: data.token };
  } catch (e) { return { fejl: besked(e) }; }
}

async function hentUpload(firmaId: string, sti: string) {
  if (!sti.startsWith(`${firmaId}/upload-`)) throw new Error('Ugyldig fil.');
  const { data } = await supabaseAdmin().storage.from('firma').download(sti);
  if (!data) throw new Error('Filen blev ikke modtaget. Prøv igen.');
  return new Uint8Array(await data.arrayBuffer());
}

/** Logoet gemmes altid som PNG på højst 1200 px, så det virker i Word og Excel (også når det uploades som SVG eller JPG). */
async function somPng(b: Uint8Array): Promise<Uint8Array> {
  const { createCanvas, loadImage } = await import('@napi-rs/canvas');
  const img = await loadImage(Buffer.from(b));
  if (!img.width || !img.height) throw new Error('Billedet kunne ikke læses. Brug PNG, JPG eller SVG.');
  const s = Math.min(1, 1200 / Math.max(img.width, img.height));
  const c = createCanvas(Math.max(1, Math.round(img.width * s)), Math.max(1, Math.round(img.height * s)));
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  return new Uint8Array(await c.encode('png'));
}

export async function gemLogo(sti: string): Promise<Svar> {
  const sb = supabaseAdmin();
  try {
    const p = await admin();
    const png = await somPng(await hentUpload(p.id, sti));
    const ny = `${p.id}/logo-${Date.now()}.png`;
    const up = await sb.storage.from('firma').upload(ny, png, { contentType: 'image/png' });
    if (up.error) throw new Error('Logoet kunne ikke gemmes.');
    await sb.from('firmaer').update({ logo_sti: ny, opdateret: new Date().toISOString() }).eq('id', p.id);
    if (p.logo_sti) await sb.storage.from('firma').remove([p.logo_sti]);
    revalidatePath('/firma');
    return { ok: 'Logoet er gemt.' };
  } catch (e) { return { fejl: besked(e) }; } finally { await sb.storage.from('firma').remove([sti]); }
}

export async function gemBrevpapir(sti: string, navn: string): Promise<Svar> {
  const sb = supabaseAdmin();
  try {
    const p = await admin();
    const fil = await hentUpload(p.id, sti);
    let zip: JSZip;
    try { zip = await JSZip.loadAsync(fil); } catch { throw new Error('Filen er ikke et Word-dokument (.docx).'); }
    const dele = Object.keys(zip.files).filter((n) => /^word\/(header|footer)\d*\.xml$/.test(n));
    if (!zip.file('word/document.xml')) throw new Error('Filen er ikke et Word-dokument (.docx).');
    if (!dele.length) throw new Error('Word-filen har hverken sidehoved eller sidefod. Brug jeres brevpapir eller rapportskabelon.');
    const ny = `${p.id}/brevpapir-${Date.now()}.docx`;
    const up = await sb.storage.from('firma').upload(ny, fil, { contentType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' });
    if (up.error) throw new Error('Brevpapiret kunne ikke gemmes.');
    await sb.from('firmaer').update({ brevpapir_sti: ny, brevpapir_navn: navn.slice(0, 200), opdateret: new Date().toISOString() }).eq('id', p.id);
    if (p.brevpapir_sti) await sb.storage.from('firma').remove([p.brevpapir_sti]);
    revalidatePath('/firma');
    const logo = p.logo_sti ? null : await logoFraBrevpapir(fil);
    return { ok: p.logo_sti || logo ? 'Brevpapiret er gemt.' : 'Brevpapiret er gemt. Der blev ikke fundet et logo i sidehovedet, så upload gerne logoet for sig.' };
  } catch (e) { return { fejl: besked(e) }; } finally { await sb.storage.from('firma').remove([sti]); }
}

export async function fjern(type: 'logo' | 'brevpapir'): Promise<Svar> {
  try {
    const p = await admin();
    const sti = type === 'logo' ? p.logo_sti : p.brevpapir_sti;
    const felter = type === 'logo' ? { logo_sti: null } : { brevpapir_sti: null, brevpapir_navn: null };
    await supabaseAdmin().from('firmaer').update({ ...felter, opdateret: new Date().toISOString() }).eq('id', p.id);
    if (sti) await supabaseAdmin().storage.from('firma').remove([sti]);
    revalidatePath('/firma');
    return { ok: type === 'logo' ? 'Logoet er fjernet.' : 'Brevpapiret er fjernet.' };
  } catch (e) { return { fejl: besked(e) }; }
}
