import 'server-only';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { delIBidder, findNorm, laesSider, type Bid } from './pdf';
import { br18Oversigt, hentHtml, htmlTilTekst, pdfLinks } from './br18';

type Db = ReturnType<typeof supabaseAdmin>;

async function gemBidder(db: Db, kilde: { id: string; ejer: string | null; type: string; norm: string }, bidder: Bid[]) {
  await db.from('viden_afsnit').delete().eq('kilde_id', kilde.id);
  for (let i = 0; i < bidder.length; i += 400) {
    const { error } = await db.from('viden_afsnit').insert(bidder.slice(i, i + 400).map((b) => ({
      ...b, kilde_id: kilde.id, ejer: kilde.ejer, type: kilde.type, norm: kilde.norm,
    })));
    if (error) throw new Error(`Teksten kunne ikke gemmes: ${error.message}`);
  }
}

/** Indekserer en uploadet Eurocode-PDF. Normens navn findes på forsiden, hvis brugeren ikke har angivet det. */
export async function indekserEurocode(kildeId: string, ejer: string) {
  const db = supabaseAdmin();
  const { data: k } = await db.from('viden_kilder').select('*').eq('id', kildeId).eq('ejer', ejer).maybeSingle();
  if (!k) throw new Error('Kilden findes ikke.');
  await db.from('viden_kilder').update({ status: 'indekserer', fejl: null }).eq('id', k.id);
  try {
    const { data, error } = await db.storage.from('viden').download(k.sti);
    if (error || !data) throw new Error('PDF\'en kunne ikke hentes fra lageret.');
    const sider = await laesSider(new Uint8Array(await data.arrayBuffer()));
    const tegn = sider.reduce((n, s) => n + s.tekst.length, 0);
    if (tegn < 200) throw new Error('PDF\'en indeholder ingen tekst (skannet billede?). Kør OCR på filen først.');
    const norm = k.norm && k.norm !== 'ukendt' ? k.norm : findNorm(sider, k.titel ?? k.sti.split('/').pop());
    const bidder = delIBidder(sider, 'eurocode');
    await gemBidder(db, { id: k.id, ejer, type: 'eurocode', norm }, bidder);
    await db.from('viden_kilder').update({ status: 'klar', norm, sider: sider.length, indekseret: new Date().toISOString() }).eq('id', k.id);
    return { norm, sider: sider.length, afsnit: bidder.length };
  } catch (e) {
    await db.from('viden_kilder').update({ status: 'fejl', fejl: e instanceof Error ? e.message : String(e) }).eq('id', k.id);
    throw e;
  }
}

/**
 * Henter BR18 og indekserer de PDF'er, der er nye eller ændrede. Stopper efter `sekunder` og kan kaldes igen for at fortsætte.
 * Kilder, hvis PDF ikke længere findes på siden, slettes (de er afløst af en ny udgave).
 */
export async function opdaterBr18(sekunder = 240) {
  const db = supabaseAdmin();
  const start = Date.now();
  const { sider, version } = await br18Oversigt();
  const { data: eksisterende } = await db.from('viden_kilder').select('id, pdf_url, url, status').eq('type', 'br18').is('ejer', null);
  const kendte = new Map((eksisterende ?? []).map((k) => [k.pdf_url ?? k.url, k]));
  const fundne = new Set<string>();
  let nye = 0, uaendrede = 0, mangler = 0;
  const fejl: string[] = [];

  for (const side of sider) {
    if ((Date.now() - start) / 1000 > sekunder) { mangler++; continue; }
    try {
      const html = await hentHtml(side.url);
      const main = /<main\b[\s\S]*?<\/main>/i.exec(html)?.[0] ?? html;
      const pdfer = pdfLinks(main, side.url);
      // Sider uden PDF indekseres som HTML-tekst (én kilde pr. side).
      const kilder = pdfer.length ? pdfer.map((p) => ({ noegle: p.url, pdf: p.url, titel: p.tekst })) : [{ noegle: side.url, pdf: null, titel: side.titel }];
      for (const kd of kilder) {
        fundne.add(kd.noegle);
        const gammel = kendte.get(kd.noegle);
        if (gammel?.status === 'klar') { uaendrede++; continue; }
        if ((Date.now() - start) / 1000 > sekunder) { mangler++; continue; }
        const norm = `BR18 ${side.titel}`.slice(0, 120);
        const titel = pdfer.length > 1 && kd.titel ? `${side.titel}: ${kd.titel}` : side.titel;
        const id = gammel?.id ?? (await db.from('viden_kilder').insert({ ejer: null, type: 'br18', norm, titel, url: side.url, pdf_url: kd.pdf, status: 'indekserer' })
          .select('id').single()).data?.id;
        if (!id) throw new Error('Kilden kunne ikke oprettes.');
        let bidder: Bid[];
        let antal = 1;
        if (kd.pdf) {
          const r = await fetch(kd.pdf, { signal: AbortSignal.timeout(60000) });
          if (!r.ok) throw new Error(`${kd.pdf} svarede ${r.status}.`);
          const s = await laesSider(new Uint8Array(await r.arrayBuffer()));
          antal = s.length;
          bidder = delIBidder(s, 'br18');
        } else {
          bidder = delIBidder([{ nr: 1, label: null, tekst: htmlTilTekst(html) }], 'br18');
        }
        await gemBidder(db, { id, ejer: null, type: 'br18', norm }, bidder);
        await db.from('viden_kilder').update({ status: 'klar', fejl: null, norm, titel, sider: antal, indekseret: new Date().toISOString() }).eq('id', id);
        nye++;
      }
    } catch (e) {
      fejl.push(`${side.titel}: ${e instanceof Error ? e.message : String(e)}`);
    }
  }

  // Afløste udgaver fjernes kun, når hele gennemløbet er nået, så en afbrudt kørsel ikke sletter noget.
  let fjernet = 0;
  if (!mangler && !fejl.length) {
    const gamle = (eksisterende ?? []).filter((k) => !fundne.has(k.pdf_url ?? k.url)).map((k) => k.id);
    if (gamle.length) { await db.from('viden_kilder').delete().in('id', gamle); fjernet = gamle.length; }
  }
  const status = { version, sider: sider.length, nye, uaendrede, fjernet, mangler, fejl, faerdig: !mangler };
  await db.from('viden_status').upsert({ noegle: 'br18', vaerdi: status, opdateret: new Date().toISOString() });
  return status;
}

export type Fund = { kilde_id: string; norm: string; afsnit: string | null; afsnit_titel: string | null; side: number; side_label: string | null; url: string | null; uddrag: string };

/** Henvisning som den skal stå i dokumentet, fx "DS/EN 1993-1-1, afsnit 6.3.2 Buckling curves, s. 61". */
export function henvisning(f: { norm: string; afsnit: string | null; afsnit_titel: string | null; side: number; side_label: string | null }) {
  const afs = f.afsnit ? `${f.afsnit.startsWith('§') ? '' : 'afsnit '}${f.afsnit}${f.afsnit_titel ? ` ${f.afsnit_titel}` : ''}` : null;
  const side = f.side_label && f.side_label !== String(f.side) ? `s. ${f.side_label} (PDF-side ${f.side})` : `s. ${f.side}`;
  return [f.norm, afs, side].filter(Boolean).join(', ');
}

export async function soeg(ejer: string, soegning: string, type: 'eurocode' | 'br18' | null, norm?: string, antal = 8) {
  const db = supabaseAdmin();
  const { data, error } = await db.rpc('soeg_viden', { p_ejer: ejer, p_soeg: soegning, p_type: type, p_norm: norm ?? null, p_antal: antal });
  if (error) throw new Error(`Søgningen fejlede: ${error.message}`);
  return (data as Fund[]).map((f) => ({ henvisning: henvisning(f), norm: f.norm, afsnit: f.afsnit, side: f.side, url: f.url ?? undefined, uddrag: f.uddrag }));
}

const ren = (s: string) => s.replace(/[%_,()"\\]/g, '').trim();

/** Hele teksten i et afsnit (inkl. underafsnit), fx norm "1993-1-1" og afsnit "6.3.2". */
export async function hentAfsnit(ejer: string, norm: string, afsnit: string, type: 'eurocode' | 'br18' | null = null) {
  const db = supabaseAdmin();
  let q = db.from('viden_afsnit').select('norm, afsnit, afsnit_titel, side, side_label, tekst, kilde_id')
    .or(`ejer.eq.${ejer},ejer.is.null`).ilike('norm', `%${ren(norm)}%`)
    .or(`afsnit.eq."${ren(afsnit)}",afsnit.like."${ren(afsnit)}.%"`).order('kilde_id').order('side').order('id').limit(40);
  if (type) q = q.eq('type', type);
  const { data, error } = await q;
  if (error) throw new Error(`Afsnittet kunne ikke hentes: ${error.message}`);
  if (!data?.length) return { fundet: false, besked: `Ingen tekst fundet for ${norm} ${afsnit}. Brug soeg_eurocode, eller tjek normnavnet med list_normer.` };
  let tekst = '';
  for (const d of data) {
    if (tekst.length > 12000) { tekst += '\n[… afkortet – hent et underafsnit for resten]'; break; }
    tekst += `\n\n[${henvisning(d)}]\n${d.tekst}`;
  }
  return { fundet: true, henvisning: henvisning(data[0]), tekst: tekst.trim() };
}

export async function listNormer(ejer: string) {
  const db = supabaseAdmin();
  const { data } = await db.from('viden_kilder').select('norm, titel, type, sider, status, indekseret')
    .or(`ejer.eq.${ejer},ejer.is.null`).order('type').order('norm');
  const { data: st } = await db.from('viden_status').select('vaerdi, opdateret').eq('noegle', 'br18').maybeSingle();
  return {
    eurocode: (data ?? []).filter((k) => k.type === 'eurocode'),
    br18: { kilder: (data ?? []).filter((k) => k.type === 'br18').length, senest_hentet: st?.opdateret ?? null, version: st?.vaerdi?.version ?? null },
  };
}
