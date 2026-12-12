import 'server-only';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { supabaseServer } from '@/lib/supabase/server';
import { udfyldFelter } from '@/lib/felter';
import { firmaLayoutForSag } from '@/lib/firma';
import { feltvaerdier, type Sag } from '@/lib/sag';
import { ONLYOFFICE_URL, signer } from '@/lib/onlyoffice';

const DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

export type EditorOpsaetning = { serverUrl: string; config: Record<string, unknown> };

type Input = {
  sag: Sag;
  kode: string;
  sti: string | null; // seneste gemte version, ellers skabelonen
  rev: { revision: string | null; revisionsdato: string | null } | null;
  filnavn: string;
  bruger: { id: string; email: string };
  origin: string;
};

/**
 * Gør et dokument klar til ONLYOFFICE på serveren: henter seneste version (eller skabelonen),
 * fletter stamdata ind, lægger filen hvor Document Server kan hente den og signerer konfigurationen.
 * Før skete det i browseren: dokumentet blev hentet ned, flettet og sendt op igen, før editoren kunne starte.
 * Nu flyttes filen kun mellem Vercel og Supabase i samme region, og browseren får blot konfigurationen.
 */
export async function forberedEditor({ sag, kode, sti, rev, filnavn, bruger, origin }: Input): Promise<EditorOpsaetning> {
  if (!ONLYOFFICE_URL) throw new Error('ONLYOFFICE_URL mangler');
  const firma = firmaLayoutForSag(sag.id); // hentes samtidig med dokumentet
  let kilde: ArrayBuffer | Buffer;
  if (sti) {
    const { data, error } = await (await supabaseServer()).storage.from('dokumenter').download(sti);
    if (error || !data) throw new Error('Dokumentet kunne ikke hentes. Genindlæs siden.');
    kilde = await data.arrayBuffer();
  } else {
    kilde = await readFile(path.join(process.cwd(), 'public', 'templates', `${kode}.docx`));
  }
  const fil = await udfyldFelter(kilde, feltvaerdier(sag, rev ?? undefined), await firma);

  const key = randomUUID();
  const editorSti = `_editor/${key}.docx`;
  const sb = supabaseAdmin();
  const up = await sb.storage.from('dokumenter').upload(editorSti, fil, { contentType: DOCX });
  if (up.error) throw new Error('Dokumentet kunne ikke gøres klar til editoren.');
  const signed = await sb.storage.from('dokumenter').createSignedUrl(editorSti, 60 * 60 * 12);
  if (signed.error) throw new Error('Dokumentet kunne ikke gøres klar til editoren.');

  const bypass = process.env.VERCEL_AUTOMATION_BYPASS_SECRET;
  const config = {
    documentType: 'word',
    document: {
      fileType: 'docx',
      key,
      title: `${filnavn}.docx`,
      url: signed.data.signedUrl,
      permissions: { edit: true, download: true, print: true, comment: true, review: true },
    },
    editorConfig: {
      // Structly gemmer selv via "Gem version"; callback skal bare svare.
      // På beskyttede preview-udgaver skal serveren forbi Vercels login med bypass-nøglen.
      callbackUrl: `${origin}/api/onlyoffice/callback${bypass ? `?x-vercel-protection-bypass=${bypass}` : ''}`,
      lang: 'da',
      region: 'da-DK',
      user: { id: bruger.id, name: bruger.email },
      customization: { compactHeader: true, uiTheme: 'theme-light', unit: 'cm', zoom: 100, help: false, feedback: false },
    },
  };
  return { serverUrl: ONLYOFFICE_URL, config: { ...config, token: signer(config) } };
}
