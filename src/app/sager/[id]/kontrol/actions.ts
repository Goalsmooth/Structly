'use server';

// Handlinger i kontrolforløbet. Hver handling tjekker brugerens rolle på sagen og hvis tur det er.
import { revalidatePath } from 'next/cache';
import {
  adgang, bruger, db, erUdfoerende, gemKontrolskema, hentKontrol, modtagere, navnFor, notificer, type Adgang,
} from '@/lib/kontrol';
import {
  kodeForMappe, naesteNr, serieFor, type Alvorlighed, type Kommentar, type Kontrol, type KontrolDokument, type Rect,
} from '@/lib/kontrol-felles';

type Svar<T = object> = ({ fejl: null } & T) | ({ fejl: string } & { [K in keyof T]?: undefined });
const link = (sagId: string) => `/sager/${sagId}/kontrol`;
const genindlaes = (sagId: string) => { revalidatePath(`/sager/${sagId}`, 'layout'); revalidatePath('/sager'); };
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

async function aktiv(sagId: string) {
  const { data } = await db().from('kontroller').select('*').eq('sag_id', sagId).order('nr', { ascending: false }).limit(1).maybeSingle<Kontrol>();
  return data;
}

async function inviterIntern(a: Adgang, email: string, rolle: 'udfoerende' | 'kontrollant', navn: string | null) {
  const { data: id } = await db().rpc('bruger_for_email', { p_email: email });
  if (id === a.sag.ejer) return { fejl: 'Det er sagens ejer. Vælg en anden person.' } as const;
  const { error } = await db().from('sag_medlemmer').upsert(
    { sag_id: a.sag.id, email: email.toLowerCase(), navn, rolle, bruger: (id as string | null) ?? null, inviteret_af: a.bruger.id },
    { onConflict: 'sag_id,email' },
  );
  if (error) return { fejl: 'Invitationen kunne ikke gemmes. Prøv igen.' } as const;
  if (id) {
    await notificer([id as string], {
      sag_id: a.sag.id, link: rolle === 'kontrollant' ? link(a.sag.id) : `/sager/${a.sag.id}`,
      titel: `Du er tilføjet som ${rolle === 'kontrollant' ? 'uafhængig kontrollant' : 'udførende'}`,
      tekst: `${navnFor(a)} har tilføjet dig til ${a.sag.navn}.`,
    });
  }
  return { fejl: null, harKonto: !!id } as const;
}

/** Inviterer en person til sagen som udførende eller uafhængig kontrollant. */
export async function inviter(sagId: string, email: string, rolle: 'udfoerende' | 'kontrollant', navn?: string): Promise<Svar<{ harKonto: boolean }>> {
  const a = await adgang(sagId);
  if (!erUdfoerende(a)) return { fejl: 'Kun de udførende kan invitere.' };
  const e = email.trim();
  if (!EMAIL.test(e)) return { fejl: 'Skriv en gyldig email, fx navn@firma.dk.' };
  if (e.toLowerCase() === a!.bruger.email.toLowerCase()) return { fejl: 'Du kan ikke invitere dig selv.' };
  if (rolle === 'kontrollant') {
    // Én uafhængig kontrollant pr. sag: en ny erstatter den gamle.
    await db().from('sag_medlemmer').delete().eq('sag_id', sagId).eq('rolle', 'kontrollant').neq('email', e.toLowerCase());
  }
  const r = await inviterIntern(a!, e, rolle, navn?.trim() || null);
  genindlaes(sagId);
  return r;
}

export async function fjernMedlem(sagId: string, id: string): Promise<Svar> {
  const a = await adgang(sagId);
  if (!erUdfoerende(a)) return { fejl: 'Kun de udførende kan fjerne personer.' };
  const { error } = await db().from('sag_medlemmer').delete().eq('id', id).eq('sag_id', sagId);
  genindlaes(sagId);
  return error ? { fejl: 'Personen kunne ikke fjernes. Prøv igen.' } : { fejl: null };
}

/** Finder eller starter kontrolforløbet, før dokumenterne låses. */
export async function startKontrol(sagId: string, kontrollantEmail?: string): Promise<Svar<{ kontrolId: string; status: Kontrol['status'] }>> {
  const a = await adgang(sagId);
  if (!erUdfoerende(a)) return { fejl: 'Kun de udførende kan udgive til kontrol.' };
  if (kontrollantEmail?.trim()) {
    const r = await inviter(sagId, kontrollantEmail, 'kontrollant');
    if (r.fejl) return r;
  }
  const k = await aktiv(sagId);
  if (k && k.status !== 'godkendt') return { fejl: null, kontrolId: k.id, status: k.status };
  const { data, error } = await db().from('kontroller')
    .insert({ sag_id: sagId, nr: (k?.nr ?? 0) + 1, status: 'til_kontrol', runde: 1 }).select('*').single<Kontrol>();
  if (error || !data) return { fejl: 'Kontrollen kunne ikke startes. Prøv igen.' };
  return { fejl: null, kontrolId: data.id, status: data.status };
}

/** Kaldes, når dokumenterne er låst: kontrollanten får besked, hvis det er hans/hendes tur. */
export async function udgivelseFaerdig(sagId: string, antal: number): Promise<Svar> {
  const a = await adgang(sagId);
  if (!erUdfoerende(a)) return { fejl: 'Ingen adgang.' };
  const k = await aktiv(sagId);
  if (k?.status === 'til_kontrol' && antal > 0) {
    await notificer(await modtagere(a!.sag, 'kontrollant'), {
      sag_id: sagId, link: link(sagId), titel: `${antal} ${antal === 1 ? 'dokument' : 'dokumenter'} til kontrol`,
      tekst: `${a!.sag.navn}: ${navnFor(a!)} har udgivet til kontrol.`,
    });
  }
  genindlaes(sagId);
  return { fejl: null };
}

async function kontrollant(sagId: string) {
  const a = await adgang(sagId);
  if (a?.rolle !== 'kontrollant') return { fejl: 'Kun den uafhængige kontrollant kan det.' } as const;
  const k = await aktiv(sagId);
  if (!k || k.status !== 'til_kontrol') return { fejl: 'Kontrollen er ikke hos dig lige nu.' } as const;
  return { a, k } as const;
}

async function udfoerende(sagId: string) {
  const a = await adgang(sagId);
  if (!erUdfoerende(a)) return { fejl: 'Kun de udførende kan det.' } as const;
  const k = await aktiv(sagId);
  if (!k || k.status !== 'rettelser') return { fejl: 'Kontrollen er ikke sendt tilbage til rettelser endnu.' } as const;
  return { a: a!, k } as const;
}

async function kommentar(sagId: string, id: string) {
  const { data } = await db().from('kontrol_kommentarer').select('*').eq('id', id).eq('sag_id', sagId).maybeSingle<Omit<Kommentar, 'indlaeg'>>();
  return data;
}

export type NyKommentar = {
  dokumentId: string | null; afsnit: string | null; side: number | null; citat: string | null;
  markering: Rect[] | null; alvorlighed: Alvorlighed; tekst: string;
};

export async function opretKommentar(sagId: string, n: NyKommentar): Promise<Svar<{ id: string; nr: string }>> {
  const r = await kontrollant(sagId);
  if ('fejl' in r) return { fejl: r.fejl ?? 'Ingen adgang.' };
  if (!n.tekst.trim()) return { fejl: 'Skriv kommentaren først.' };
  let dok: KontrolDokument | null = null;
  if (n.dokumentId) {
    const { data } = await db().from('kontrol_dokumenter').select('*').eq('id', n.dokumentId).eq('kontrol_id', r.k.id).maybeSingle<KontrolDokument>();
    if (!data) return { fejl: 'Dokumentet er ikke med i kontrollen.' };
    dok = data;
  }
  const { data: brugte } = await db().from('kontrol_kommentarer').select('nr').eq('kontrol_id', r.k.id);
  const kode = dok ? dok.kode ?? (dok.fil ? kodeForMappe(dok.fil.slice(0, dok.fil.lastIndexOf('/'))) : null) : null;
  const nr = naesteNr((brugte ?? []).map((b) => b.nr), serieFor(kode, n.afsnit));
  const { data, error } = await db().from('kontrol_kommentarer').insert({
    kontrol_id: r.k.id, dokument_id: dok?.id ?? null, sag_id: sagId, nr, runde: r.k.runde,
    afsnit: n.afsnit?.slice(0, 200) || null, side: n.side, citat: n.citat?.slice(0, 1000) || null,
    markering: n.markering, alvorlighed: n.alvorlighed, tekst: n.tekst.trim(), oprettet_af: r.a.bruger.id,
  }).select('id').single();
  if (error || !data) return { fejl: 'Kommentaren kunne ikke gemmes. Prøv igen.' };
  if (dok?.set_status === 'ny') await db().from('kontrol_dokumenter').update({ set_status: 'i_gang' }).eq('id', dok.id);
  return { fejl: null, id: data.id, nr };
}

/** Kontrollanten retter eller sletter sin egen kommentar, så længe runden ikke er afsluttet. */
export async function retKommentar(sagId: string, id: string, aendring: { tekst?: string; alvorlighed?: Alvorlighed } | null): Promise<Svar> {
  const r = await kontrollant(sagId);
  if ('fejl' in r) return { fejl: r.fejl ?? 'Ingen adgang.' };
  const k = await kommentar(sagId, id);
  if (!k || k.runde !== r.k.runde || k.status !== 'aaben') return { fejl: 'Kommentaren kan ikke længere ændres.' };
  const res = aendring
    ? await db().from('kontrol_kommentarer').update({ ...aendring, opdateret: new Date().toISOString() }).eq('id', id)
    : await db().from('kontrol_kommentarer').delete().eq('id', id);
  return res.error ? { fejl: 'Ændringen kunne ikke gemmes. Prøv igen.' } : { fejl: null };
}

export async function saetGennemgaaet(sagId: string, dokumentId: string, faerdig: boolean): Promise<Svar> {
  const r = await kontrollant(sagId);
  if ('fejl' in r) return { fejl: r.fejl ?? 'Ingen adgang.' };
  const { error } = await db().from('kontrol_dokumenter').update({ set_status: faerdig ? 'faerdig' : 'i_gang' }).eq('id', dokumentId).eq('kontrol_id', r.k.id);
  return error ? { fejl: 'Status kunne ikke gemmes.' } : { fejl: null };
}

/** Den udførende svarer: rettet eller ikke enig. Et nyt svar i samme runde erstatter det forrige. */
export async function besvar(sagId: string, id: string, type: 'rettet' | 'uenig', tekst: string): Promise<Svar> {
  const r = await udfoerende(sagId);
  if ('fejl' in r) return { fejl: r.fejl ?? 'Ingen adgang.' };
  const k = await kommentar(sagId, id);
  if (!k || k.status === 'lukket') return { fejl: 'Kommentaren er lukket.' };
  if (type === 'uenig' && !tekst.trim()) return { fejl: 'Skriv en begrundelse, når du ikke er enig.' };
  const sb = db();
  const { data: tidl } = await sb.from('kontrol_indlaeg').select('id').eq('kommentar_id', id).eq('rolle', 'udfoerende').eq('runde', r.k.runde).maybeSingle();
  const raekke = { type, tekst: tekst.trim() || null, forfatter: r.a.bruger.id, forfatter_navn: navnFor(r.a) };
  const res = tidl
    ? await sb.from('kontrol_indlaeg').update(raekke).eq('id', tidl.id)
    : await sb.from('kontrol_indlaeg').insert({ ...raekke, kommentar_id: id, sag_id: sagId, rolle: 'udfoerende', runde: r.k.runde });
  if (res.error) return { fejl: 'Svaret kunne ikke gemmes. Prøv igen.' };
  await sb.from('kontrol_kommentarer').update({ status: 'besvaret', opdateret: new Date().toISOString() }).eq('id', id);
  return { fejl: null };
}

/** Kontrollanten lukker et punkt eller genåbner det med en bemærkning. */
export async function vurder(sagId: string, id: string, type: 'lukket' | 'genaabnet', tekst = ''): Promise<Svar> {
  const r = await kontrollant(sagId);
  if ('fejl' in r) return { fejl: r.fejl ?? 'Ingen adgang.' };
  const k = await kommentar(sagId, id);
  if (!k) return { fejl: 'Kommentaren findes ikke.' };
  if (type === 'genaabnet' && !tekst.trim()) return { fejl: 'Skriv, hvad der stadig mangler.' };
  const sb = db();
  const ins = await sb.from('kontrol_indlaeg').insert({
    kommentar_id: id, sag_id: sagId, rolle: 'kontrollant', type, tekst: tekst.trim() || null, runde: r.k.runde,
    forfatter: r.a.bruger.id, forfatter_navn: navnFor(r.a),
  });
  if (ins.error) return { fejl: 'Kunne ikke gemmes. Prøv igen.' };
  await sb.from('kontrol_kommentarer').update({ status: type === 'lukket' ? 'lukket' : 'aaben', opdateret: new Date().toISOString() }).eq('id', id);
  return { fejl: null };
}

/** Kontrollanten afslutter runden: materialet går tilbage til de udførende, og kontrolskemaet opdateres. */
export async function afslutRunde(sagId: string): Promise<Svar> {
  const r = await kontrollant(sagId);
  if ('fejl' in r) return { fejl: r.fejl ?? 'Ingen adgang.' };
  const { kommentarer } = await hentKontrol(sagId);
  const aabne = kommentarer.filter((k) => k.status !== 'lukket');
  if (!aabne.length) return { fejl: 'Alle punkter er lukket. Godkend kontrollen i stedet.' };
  if (aabne.some((k) => k.status === 'besvaret')) return { fejl: 'Luk eller genåbn først de besvarede punkter.' };
  await db().from('kontroller').update({ status: 'rettelser', opdateret: new Date().toISOString() }).eq('id', r.k.id);
  await gemKontrolskema(sagId, r.a.bruger.id, `Kontrolskema opdateret automatisk efter kontrolrunde ${r.k.runde}`);
  await notificer(await modtagere(r.a.sag, 'udfoerende'), {
    sag_id: sagId, link: link(sagId), titel: `${aabne.length} ${aabne.length === 1 ? 'kommentar' : 'kommentarer'} fra kontrollen`,
    tekst: `${r.a.sag.navn}: ${navnFor(r.a)} har afsluttet kontrolrunde ${r.k.runde}.`,
  });
  genindlaes(sagId);
  return { fejl: null };
}

/** De udførende sender tilbage til kontrol, når alle åbne punkter er besvaret. Ændrede dokumenter er låst forinden. */
export async function sendTilbage(sagId: string): Promise<Svar> {
  const r = await udfoerende(sagId);
  if ('fejl' in r) return { fejl: r.fejl ?? 'Ingen adgang.' };
  const { kommentarer } = await hentKontrol(sagId);
  const mangler = kommentarer.filter((k) => k.status === 'aaben').length;
  if (mangler) return { fejl: `${mangler} ${mangler === 1 ? 'kommentar mangler' : 'kommentarer mangler'} svar.` };
  await db().from('kontroller').update({ status: 'til_kontrol', runde: r.k.runde + 1, opdateret: new Date().toISOString() }).eq('id', r.k.id);
  await gemKontrolskema(sagId, r.a.bruger.id, `Kontrolskema med svar fra de udførende (runde ${r.k.runde})`);
  await notificer(await modtagere(r.a.sag, 'kontrollant'), {
    sag_id: sagId, link: link(sagId), titel: 'Svar klar til kontrol',
    tekst: `${r.a.sag.navn}: ${navnFor(r.a)} har besvaret kommentarerne og sendt runde ${r.k.runde + 1} til kontrol.`,
  });
  genindlaes(sagId);
  return { fejl: null };
}

/** Kontrollanten godkender, når alle punkter er lukket. Kontrolskemaet udgives som revision og kommer på A0. */
export async function godkend(sagId: string): Promise<Svar> {
  const r = await kontrollant(sagId);
  if ('fejl' in r) return { fejl: r.fejl ?? 'Ingen adgang.' };
  const { kommentarer } = await hentKontrol(sagId);
  if (kommentarer.some((k) => k.status !== 'lukket')) return { fejl: 'Alle punkter skal være lukket, før kontrollen kan godkendes.' };
  const navn = navnFor(r.a);
  await db().from('kontroller').update({ status: 'godkendt', godkendt: new Date().toISOString(), godkendt_navn: navn, opdateret: new Date().toISOString() }).eq('id', r.k.id);
  if (!r.a.sag.kontrolleret_af) await db().from('sager').update({ kontrolleret_af: navn }).eq('id', sagId);
  await gemKontrolskema(sagId, r.a.bruger.id, `Kontrol ${String(r.k.nr).padStart(2, '0')} godkendt af ${navn}`, true);
  await notificer(await modtagere(r.a.sag, 'udfoerende'), {
    sag_id: sagId, link: `/sager/${sagId}`, titel: 'Kontrollen er godkendt',
    tekst: `${r.a.sag.navn}: ${navn} har godkendt kontrollen. Kontrolskemaet er udgivet.`,
  });
  genindlaes(sagId);
  return { fejl: null };
}

/** Markerer notifikationer som læst (alle, eller dem for én sag). */
export async function laesNotifikationer(sagId?: string) {
  const u = await bruger();
  if (!u) return;
  let q = db().from('notifikationer').update({ laest: new Date().toISOString() }).eq('modtager', u.id).is('laest', null);
  if (sagId) q = q.eq('sag_id', sagId);
  await q;
}
