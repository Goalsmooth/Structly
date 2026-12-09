// A0 Dokumentfortegnelse: udfyldes automatisk ud fra sagens stamdata og dokumenternes udgivne revisioner.
import ExcelJS from 'exceljs';
import { supabaseServer } from '@/lib/supabase/server';
import { datoDK, type Sag } from '@/lib/sag';

const initialer = (navn: string | null) => (navn ? navn.trim().split(/\s+/).map((d) => d[0]?.toUpperCase()).join('') : '-');
const RAEKKE_KODE: Record<string, string> = { 'Bilag B3.1.1': 'B3.1.1.1' };

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const sb = await supabaseServer();
  const { data: sag } = await sb.from('sager').select('*').eq('id', id).single<Sag>();
  if (!sag) return new Response('Sagen findes ikke', { status: 404 });
  const { data: udgivne } = await sb.from('dokumentversioner').select('kode, revision, revisionsdato, version')
    .eq('sag_id', id).not('revision', 'is', null).order('version', { ascending: true });

  const status = new Map<string, { foerste: string; seneste: string; revision: string }>();
  for (const v of udgivne ?? []) {
    const s = status.get(v.kode);
    status.set(v.kode, { foerste: s?.foerste ?? v.revisionsdato, seneste: v.revisionsdato, revision: v.revision });
  }

  const tpl = await fetch(new URL('/templates/A0.xlsx', req.url), { headers: { cookie: req.headers.get('cookie') ?? '' } });
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(await tpl.arrayBuffer());
  const idag = new Date().toISOString().slice(0, 10);
  const nr = sag.sagsnummer ?? 'XXXX';

  const f = wb.getWorksheet('Forside')!;
  f.getCell('A1').value = sag.navn;
  f.getCell('C4').value = sag.adresse ?? '-';
  f.getCell('C5').value = sag.matrikel ?? '-';
  f.getCell('C6').value = nr;
  f.getCell('C7').value = datoDK(idag);
  f.getCell('C10').value = sag.udfoert_af ?? '-';
  f.getCell('C11').value = `I${nr}_C05_A0 Dokumentfortegnelse_N01`;
  f.getCell('A15').value = `konstruktionsdokumentationen vedr. ${sag.adresse ?? 'sagen'}.`;

  const l = wb.getWorksheet('Dokumentliste')!;
  l.eachRow((row) => {
    const a = String(row.getCell('A').value ?? '').trim();
    const kode = a === 'A0' ? null : RAEKKE_KODE[a] ?? a;
    if (a === 'A0') {
      row.getCell('C').value = datoDK(idag);
      row.getCell('D').value = '-';
    }
    if (!kode || !/^[AB]\d/.test(kode)) return;
    const s = status.get(kode);
    row.getCell('C').value = s ? datoDK(s.foerste) : '-';
    row.getCell('D').value = s ? `${datoDK(s.seneste)} (rev. ${s.revision})` : '-';
    row.getCell('F').value = initialer(sag.udfoert_af);
    row.getCell('G').value = initialer(sag.kontrolleret_af);
    row.getCell('H').value = initialer(sag.godkendt_af);
    row.getCell('I').value = Boolean(s);
  });

  const buf = await wb.xlsx.writeBuffer();
  return new Response(buf, {
    headers: {
      'content-type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'content-disposition': `attachment; filename*=UTF-8''${encodeURIComponent(`I${nr}_C05_A0 Dokumentfortegnelse_N01.xlsx`)}`,
    },
  });
}
