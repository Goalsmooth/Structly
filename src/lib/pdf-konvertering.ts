import 'server-only';
// Konvertering til PDF med ONLYOFFICE Document Server (/converter). Bruges til A0 og til kontroludgaver.
// Uden ONLYOFFICE_URL (kun lokal udvikling) bruges LibreOffice, hvis det er installeret.
import { randomUUID } from 'node:crypto';
import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { supabaseAdmin } from './supabase/admin';
import { ONLYOFFICE_URL, signer } from './onlyoffice';

/** filtype er filens endelse uden punktum, fx "docx" eller "xlsx". */
export async function tilPdf(fil: Uint8Array | Buffer, filtype: string, titel: string): Promise<Buffer> {
  if (!ONLYOFFICE_URL) {
    if (process.env.NODE_ENV !== 'production') return libreOffice(fil, filtype);
    throw new Error('PDF kræver ONLYOFFICE_URL (Document Server).');
  }
  const sb = supabaseAdmin();
  const key = randomUUID();
  const sti = `_editor/${key}.${filtype}`;
  const up = await sb.storage.from('dokumenter').upload(sti, fil, { contentType: 'application/octet-stream' });
  if (up.error) throw new Error(up.error.message);
  try {
    const signed = await sb.storage.from('dokumenter').createSignedUrl(sti, 600);
    if (signed.error) throw new Error(signed.error.message);
    const payload = { async: false, filetype: filtype, outputtype: 'pdf', key, title: `${titel}.${filtype}`, url: signed.data.signedUrl };
    const res = await fetch(`${ONLYOFFICE_URL}/converter`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json', authorization: `Bearer ${signer({ payload })}` },
      body: JSON.stringify({ ...payload, token: signer(payload) }),
    });
    const svar = (await res.json().catch(() => ({}))) as { fileUrl?: string; error?: number };
    if (!res.ok || svar.error || !svar.fileUrl) throw new Error(`Konvertering til PDF fejlede (${svar.error ?? res.status}).`);
    const pdf = await fetch(svar.fileUrl);
    if (!pdf.ok) throw new Error(`PDF kunne ikke hentes (${pdf.status}).`);
    return Buffer.from(await pdf.arrayBuffer());
  } finally {
    await sb.storage.from('dokumenter').remove([sti]);
  }
}

async function libreOffice(fil: Uint8Array | Buffer, filtype: string): Promise<Buffer> {
  const dir = await mkdtemp(path.join(tmpdir(), 'pdf-'));
  try {
    await writeFile(path.join(dir, `fil.${filtype}`), fil);
    await promisify(execFile)('soffice', ['--headless', '--convert-to', 'pdf', '--outdir', dir, path.join(dir, `fil.${filtype}`)], { timeout: 120000 });
    return await readFile(path.join(dir, 'fil.pdf'));
  } catch {
    throw new Error('PDF kræver ONLYOFFICE_URL (Document Server) eller LibreOffice lokalt.');
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
