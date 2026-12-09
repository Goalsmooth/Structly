import 'server-only';
import { createHash } from 'node:crypto';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { DOKUMENTER, findDokument, skabelonSti } from '@/lib/dokumenter';
import { figurFiler, laesAfsnit, skabelonEfter, skrivAfsnit } from '@/lib/docx-afsnit';
import { ALLE_MAPPER, kodNavn, uploadMappe } from '@/lib/mappestruktur';

export const hashNoegle = (n: string) => createHash('sha256').update(n).digest('hex');

/** Finder brugeren bag en agentnøgle. */
export async function brugerFraNoegle(noegle: string | null): Promise<string | null> {
  if (!noegle) return null;
  const db = supabaseAdmin();
  const { data } = await db.from('agentnoegler').select('id, ejer').eq('hash', hashNoegle(noegle)).maybeSingle();
  if (!data) return null;
  await db.from('agentnoegler').update({ sidst_brugt: new Date().toISOString() }).eq('id', data.id);
  return data.ejer;
}

export const STAMFELTER = ['navn', 'sagsnummer', 'adresse', 'matrikel', 'dato', 'anvendelse', 'spaendvidde', 'hoejde_over',
  'hoejde_under', 'etager', 'kompleksitet', 'cc', 'kk', 'exc', 'udfoert_af', 'kontrolleret_af', 'godkendt_af', 'certificeret',
  'certificeret_virksomhed'] as const;

export function agentApi(ejer: string, origin: string) {
  const db = supabaseAdmin();

  async function sag(sagId: string) {
    const { data } = await db.from('sager').select('*').eq('id', sagId).eq('ejer', ejer).maybeSingle();
    if (!data) throw new Error('Sagen findes ikke, eller du har ikke adgang til den.');
    return data;
  }

  async function seneste(sagId: string, kode: string) {
    const { data } = await db.from('dokumentversioner').select('version, sti, revision, kilde, oprettet')
      .eq('sag_id', sagId).eq('kode', kode).order('version', { ascending: false }).limit(1).maybeSingle();
    return data;
  }

  async function docx(sagId: string, kode: string) {
    const v = await seneste(sagId, kode);
    if (v) {
      const { data, error } = await db.storage.from('dokumenter').download(v.sti);
      if (error || !data) throw new Error('Dokumentet kunne ikke hentes.');
      return { buf: new Uint8Array(await data.arrayBuffer()), version: v.version };
    }
    const r = await fetch(new URL(skabelonSti(kode), origin));
    if (!r.ok) throw new Error('Skabelonen kunne ikke hentes.');
    return { buf: new Uint8Array(await r.arrayBuffer()), version: 0 };
  }

  /** Henter PNG-figurer, som brugeren har lagt i sagens mapper, ud fra filnavn. */
  async function figurer(sagId: string, filer: string[]) {
    const ud: Record<string, Uint8Array> = {};
    for (const fil of [...new Set(filer)]) {
      if (!/\.png$/i.test(fil)) throw new Error(`Figuren "${fil}" skal være en PNG-fil.`);
      let fundet = false;
      for (const mappe of ALLE_MAPPER) {
        const dir = uploadMappe(sagId, mappe);
        const { data } = await db.storage.from('dokumenter').list(dir, { search: kodNavn(fil) });
        if (!data?.some((o) => o.name === kodNavn(fil))) continue;
        const { data: blob } = await db.storage.from('dokumenter').download(`${dir}/${kodNavn(fil)}`);
        if (blob) { ud[fil] = new Uint8Array(await blob.arrayBuffer()); fundet = true; break; }
      }
      if (!fundet) throw new Error(`Figuren "${fil}" findes ikke i sagens mapper. Upload den under "Mapper og filer" først.`);
    }
    return ud;
  }

  return {
    async listSager() {
      const { data } = await db.from('sager').select('id, navn, sagsnummer, adresse, opdateret').eq('ejer', ejer).order('opdateret', { ascending: false });
      return data ?? [];
    },

    async opretSag(felter: { navn: string; sagsnummer?: string; adresse?: string }) {
      const { data, error } = await db.from('sager').insert({ ...felter, ejer }).select('id, navn').single();
      if (error) throw new Error('Sagen kunne ikke oprettes.');
      return data;
    },

    async hentSag(sagId: string) {
      const s = await sag(sagId);
      const dokumenter = await Promise.all(DOKUMENTER.map(async (d) => {
        const v = await seneste(sagId, d.kode);
        return { kode: d.kode, titel: d.titel, version: v?.version ?? 0, revision: v?.revision ?? null, kilde: v?.kilde ?? null };
      }));
      return { stamdata: s, dokumenter };
    },

    async opdaterStamdata(sagId: string, felter: Record<string, unknown>) {
      await sag(sagId);
      const ukendte = Object.keys(felter).filter((k) => !(STAMFELTER as readonly string[]).includes(k));
      if (ukendte.length) throw new Error(`Ukendte felter: ${ukendte.join(', ')}. Tilladte: ${STAMFELTER.join(', ')}`);
      const { error } = await db.from('sager').update(felter).eq('id', sagId).eq('ejer', ejer);
      if (error) throw new Error(`Stamdata kunne ikke gemmes: ${error.message}`);
      return { gemt: Object.keys(felter) };
    },

    async listAfsnit(sagId: string, kode: string) {
      await sag(sagId);
      const dok = findDokument(kode);
      if (!dok) throw new Error(`Ukendt dokument ${kode}. Gyldige: ${DOKUMENTER.map((d) => d.kode).join(', ')}`);
      const { buf } = await docx(sagId, kode);
      const tekster = await laesAfsnit(buf);
      const efter = await skabelonEfter(buf);
      return dok.afsnit.map((a) => {
        const t = tekster[a.tag] ?? '';
        const status = !t ? 'tom' : /^\[\s*eksempel/i.test(t) ? 'eksempeltekst – skal erstattes' : 'udfyldt eller standardtekst';
        return { tag: a.tag, nr: a.nr, titel: a.titel, vejledning: a.vejledning || null, status, nuvaerende_tekst: t,
          skabelonindhold_efter_teksten: efter[a.tag]?.length ? efter[a.tag] : undefined };
      });
    },

    async skrivAfsnit(sagId: string, kode: string, afsnit: { tag: string; tekst: string; hele_afsnittet?: boolean }[], note?: string) {
      await sag(sagId);
      if (!findDokument(kode)) throw new Error(`Ukendt dokument ${kode}.`);
      const { buf, version } = await docx(sagId, kode);
      // tekst "=" genskriver afsnittet med den nuværende tekst (fx for at få ny formatering).
      if (afsnit.some((a) => a.tekst.trim() === '=')) {
        const nu = await laesAfsnit(buf);
        afsnit = afsnit.map((a) => (a.tekst.trim() === '=' ? { ...a, tekst: nu[a.tag] ?? '' } : a));
      }
      const billeder = await figurer(sagId, afsnit.flatMap((a) => figurFiler(a.tekst)));
      const { docx: ny, ukendte } = await skrivAfsnit(buf, Object.fromEntries(afsnit.map((a) => [a.tag, a.tekst])), billeder,
        afsnit.filter((a) => a.hele_afsnittet).map((a) => a.tag));
      if (ukendte.length) throw new Error(`Ukendte afsnit: ${ukendte.join(', ')}. Brug list_afsnit for gyldige tags.`);
      const nyVersion = version + 1;
      const sti = `${sagId}/${kode}/v${nyVersion}.docx`;
      const up = await db.storage.from('dokumenter').upload(sti, ny, { contentType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' });
      if (up.error) throw new Error('Dokumentet kunne ikke gemmes.');
      const { error } = await db.from('dokumentversioner').insert({ sag_id: sagId, kode, version: nyVersion, sti, kilde: 'ai', oprettet_af: ejer,
        note: note ?? `AI-udkast: ${afsnit.map((a) => a.tag.replace('afsnit:', '')).join(', ')}` });
      if (error) throw new Error('Versionen kunne ikke registreres.');
      return { dokument: kode, version: nyVersion, skrevne_afsnit: afsnit.length, status: 'Gemt som AI-udkast. Ingeniøren skal gennemlæse det i Structly.' };
    },
  };
}
