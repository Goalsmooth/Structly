import 'server-only';
import { createHash } from 'node:crypto';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { DOKUMENTER, findDokument, skabelonSti } from '@/lib/dokumenter';
import { udfyldFelter } from '@/lib/felter';
import { firmaLayoutForSag } from '@/lib/firma';
import { figurFiler, laesAfsnit, skabelonEfter, skrivAfsnit } from '@/lib/docx-afsnit';
import { ALLE_MAPPER, kodNavn, uploadMappe } from '@/lib/mappestruktur';
import { billedtype, laesSpec, pdfSomPng } from '@/lib/pdf-billede';
import { blokkeTilTekst, kvalitetstjek, normaliserTal, samlHenvisninger, type Blok } from '@/lib/skrivestil';

export type AfsnitInput = { tag: string; tekst?: string; indhold?: Blok[]; henvisninger?: string[]; hele_afsnittet?: boolean };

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
    // Firmaets logo, farve, brevpapir og firmafelter lægges på med det samme; stamdata flettes, når dokumentet åbnes.
    return { buf: await udfyldFelter(await r.arrayBuffer(), {}, await firmaLayoutForSag(sagId)), version: 0 };
  }

  /** Finder en fil i sagens mapper ud fra filnavnet. */
  async function sagsfil(sagId: string, fil: string): Promise<Uint8Array | null> {
    for (const mappe of ALLE_MAPPER) {
      const dir = uploadMappe(sagId, mappe);
      const { data } = await db.storage.from('dokumenter').list(dir, { search: kodNavn(fil) });
      if (!data?.some((o) => o.name === kodNavn(fil))) continue;
      const { data: blob } = await db.storage.from('dokumenter').download(`${dir}/${kodNavn(fil)}`);
      if (blob) return new Uint8Array(await blob.arrayBuffer());
    }
    return null;
  }

  /** Henter figurer fra sagens mapper: PNG/JPG direkte, PDF-tegninger som en side eller et udsnit af en side. */
  async function figurer(sagId: string, specs: string[]) {
    const ud: Record<string, Uint8Array> = {};
    for (const spec of [...new Set(specs)]) {
      const { fil, side, udsnit } = laesSpec(spec);
      if (!/\.(png|jpe?g|pdf)$/i.test(fil)) throw new Error(`Figuren "${fil}" skal være PNG, JPG eller PDF.`);
      const data = await sagsfil(sagId, fil);
      if (!data) throw new Error(`Figuren "${fil}" findes ikke i sagens mapper. Upload den under "Mapper og filer" først.`);
      if (/\.pdf$/i.test(fil)) ud[spec] = (await pdfSomPng(data, side, udsnit)).png;
      else if (billedtype(data)) ud[spec] = data;
      else throw new Error(`"${fil}" er ikke et gyldigt PNG- eller JPG-billede.`);
    }
    return ud;
  }

  return {
    /** Viser en tegning eller et billede fra sagens mapper til agenten, med gitter i % til at vælge et udsnit. */
    async visTegning(sagId: string, fil: string, side = 1, udsnit: [number, number, number, number] | null = null) {
      await sag(sagId);
      const data = await sagsfil(sagId, fil);
      if (!data) throw new Error(`"${fil}" findes ikke i sagens mapper.`);
      if (!/\.pdf$/i.test(fil)) {
        const t = billedtype(data);
        if (!t) throw new Error('Kun PDF, PNG og JPG kan vises.');
        return { billede: data, mime: `image/${t}`, sider: 1 };
      }
      const { png, sider } = await pdfSomPng(data, side, udsnit, 1600, true);
      return { billede: png, mime: 'image/png', sider };
    },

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

    async skrivAfsnit(sagId: string, kode: string, input: AfsnitInput[], note?: string, ignorerFejl = false) {
      await sag(sagId);
      if (!findDokument(kode)) throw new Error(`Ukendt dokument ${kode}.`);
      const { buf, version } = await docx(sagId, kode);
      // tekst "=" genskriver afsnittet med den nuværende tekst (fx for at få ny formatering).
      const nu = input.some((a) => a.tekst?.trim() === '=') ? await laesAfsnit(buf) : {};
      const kvalitet: Record<string, string[]> = {};
      const fejl: string[] = [];
      const afsnit = input.map((a) => {
        const genskriv = a.tekst?.trim() === '=';
        if (!a.tekst?.trim() && !a.indhold?.length) throw new Error(`Afsnit ${a.tag}: angiv indhold (eller tekst).`);
        const raa = genskriv ? nu[a.tag] ?? '' : a.indhold?.length ? blokkeTilTekst(a.indhold) : a.tekst!;
        // Henvisninger samles nederst uden sidetal; tal og enheder normaliseres (decimalkomma, mellemrum før enheden).
        const tekst = samlHenvisninger(raa, a.henvisninger ?? []).split('\n').map(normaliserTal).join('\n');
        const tjek = kvalitetstjek(tekst);
        if (!genskriv) fejl.push(...tjek.fejl.map((f) => `${a.tag}: ${f}`));
        if (tjek.advarsler.length) kvalitet[a.tag] = tjek.advarsler;
        return { tag: a.tag, tekst, hele_afsnittet: a.hele_afsnittet };
      });
      if (fejl.length && !ignorerFejl) throw new Error(`Teksten blev ikke gemt. Ret følgende og skriv igen:\n- ${fejl.join('\n- ')}`);
      const billeder = await figurer(sagId, afsnit.flatMap((a) => figurFiler(a.tekst)));
      const { docx: ny, ukendte, ukendteHenvisninger } = await skrivAfsnit(buf, Object.fromEntries(afsnit.map((a) => [a.tag, a.tekst])), billeder,
        afsnit.filter((a) => a.hele_afsnittet).map((a) => a.tag));
      if (ukendte.length) throw new Error(`Ukendte afsnit: ${ukendte.join(', ')}. Brug list_afsnit for gyldige tags.`);
      const nyVersion = version + 1;
      const sti = `${sagId}/${kode}/v${nyVersion}.docx`;
      const up = await db.storage.from('dokumenter').upload(sti, ny, { contentType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' });
      if (up.error) throw new Error('Dokumentet kunne ikke gemmes.');
      const { error } = await db.from('dokumentversioner').insert({ sag_id: sagId, kode, version: nyVersion, sti, kilde: 'ai', oprettet_af: ejer,
        note: note ?? `AI-udkast: ${afsnit.map((a) => a.tag.replace('afsnit:', '')).join(', ')}` });
      if (error) throw new Error('Versionen kunne ikke registreres.');
      return { dokument: kode, version: nyVersion, skrevne_afsnit: afsnit.length, status: 'Gemt som AI-udkast. Ingeniøren skal gennemlæse det i Structly.',
        ...(ukendteHenvisninger.length ? { ukendte_henvisninger: `{ref:…} peger på noget, der ikke findes i dokumentet endnu: ${ukendteHenvisninger.join(', ')}. Vises som [?] indtil figuren/tabellen er skrevet.` } : {}),
        ...(Object.keys(kvalitet).length ? { kvalitetstjek: kvalitet, naeste_skridt: 'Ret advarslerne og skriv afsnittene igen.' } : {}) };
    },

    /** Kontrollantens åbne kommentarer på sagens seneste kontrol, så agenten kan foreslå svar og rettelser. */
    async listKontrolkommentarer(sagId: string) {
      await sag(sagId);
      const { data: k } = await db.from('kontroller').select('id, nr, status, runde').eq('sag_id', sagId).order('nr', { ascending: false }).limit(1).maybeSingle();
      if (!k) return { kontrol: null, kommentarer: [], note: 'Der er ingen kontrol på sagen.' };
      const [{ data: kom }, { data: dok }, { data: ind }] = await Promise.all([
        db.from('kontrol_kommentarer').select('id, nr, dokument_id, afsnit, side, citat, alvorlighed, tekst, status, ai_forslag').eq('kontrol_id', k.id).neq('status', 'lukket'),
        db.from('kontrol_dokumenter').select('id, kode, navn').eq('kontrol_id', k.id),
        db.from('kontrol_indlaeg').select('kommentar_id, rolle, type, tekst, runde').eq('sag_id', sagId).order('oprettet'),
      ]);
      return {
        kontrol: { nr: k.nr, status: k.status, runde: k.runde },
        kommentarer: (kom ?? []).map((c) => ({
          ...c, dokument: (dok ?? []).find((d) => d.id === c.dokument_id)?.kode ?? (dok ?? []).find((d) => d.id === c.dokument_id)?.navn ?? 'Generelt',
          traad: (ind ?? []).filter((i) => i.kommentar_id === c.id).map(({ kommentar_id: _k, ...i }) => i),
        })),
      };
    },

    /** Gemmer forslag til svar, som de udførende ser ved kommentaren og selv vælger at bruge. */
    async foreslaaSvar(sagId: string, forslag: { id: string; svar: string }[]) {
      await sag(sagId);
      let gemt = 0;
      for (const f of forslag) {
        const { data } = await db.from('kontrol_kommentarer').update({ ai_forslag: f.svar.trim() }).eq('id', f.id).eq('sag_id', sagId).select('id');
        gemt += data?.length ?? 0;
      }
      return { gemt, status: 'Forslagene vises ved kommentarerne i Structly. Ingeniøren vælger selv, om de bruges.' };
    },
  };
}
