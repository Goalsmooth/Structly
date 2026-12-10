// Gør et dokument klar til ONLYOFFICE: lægger filen i Storage, så Document Server kan hente den,
// og returnerer en signeret editor-konfiguration. Kun for indloggede brugere (middleware).
import { randomUUID } from 'node:crypto';
import { NextResponse, type NextRequest } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { supabaseServer } from '@/lib/supabase/server';
import { ONLYOFFICE_URL, signer } from '@/lib/onlyoffice';

export const runtime = 'nodejs';

export async function POST(req: NextRequest) {
  if (!ONLYOFFICE_URL) return NextResponse.json({ fejl: 'ONLYOFFICE_URL mangler' }, { status: 500 });
  const { data } = await (await supabaseServer()).auth.getClaims();
  const claims = data?.claims;
  if (!claims) return NextResponse.json({ fejl: 'Ikke logget ind' }, { status: 401 });

  const key = randomUUID();
  const sti = `_editor/${key}.docx`;
  const sb = supabaseAdmin();
  const up = await sb.storage.from('dokumenter').upload(sti, await req.arrayBuffer(), {
    contentType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  });
  if (up.error) return NextResponse.json({ fejl: up.error.message }, { status: 500 });
  const signed = await sb.storage.from('dokumenter').createSignedUrl(sti, 60 * 60 * 12);
  if (signed.error) return NextResponse.json({ fejl: signed.error.message }, { status: 500 });

  const config = {
    documentType: 'word',
    document: {
      fileType: 'docx',
      key,
      title: req.headers.get('x-filnavn') ? decodeURIComponent(req.headers.get('x-filnavn')!) : 'Dokument.docx',
      url: signed.data.signedUrl,
      permissions: { edit: true, download: true, print: true, comment: true, review: true },
    },
    editorConfig: {
      // Structly gemmer selv via "Gem version"; callback skal bare svare.
      // På beskyttede preview-udgaver skal serveren forbi Vercels login med bypass-nøglen.
      callbackUrl: `${req.nextUrl.origin}/api/onlyoffice/callback${process.env.VERCEL_AUTOMATION_BYPASS_SECRET ? `?x-vercel-protection-bypass=${process.env.VERCEL_AUTOMATION_BYPASS_SECRET}` : ''}`,
      lang: 'da',
      region: 'da-DK',
      user: { id: String(claims.sub), name: String(claims.email ?? 'Bruger') },
      customization: { compactHeader: true, uiTheme: 'theme-light', unit: 'cm', zoom: 100, help: false, feedback: false },
    },
  };
  return NextResponse.json({ serverUrl: ONLYOFFICE_URL, config: { ...config, token: signer(config) } });
}
