// MCP-server for AI-agenten (Streamable HTTP, uden sessioner).
// Adgang: agentnøgle som "Authorization: Bearer <nøgle>" eller ?key=<nøgle> i adressen.
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js';
import { z } from 'zod';
import { agentApi, brugerFraNoegle, STAMFELTER } from '@/lib/agent';
import { DOKUMENTER } from '@/lib/dokumenter';
import { hentAfsnit, KATEGORIER, listKilder, soeg } from '@/lib/viden/indeks';
import { br18Url, hentHtml, htmlTilTekst, links } from '@/lib/viden/br18';

export const runtime = 'nodejs';
export const maxDuration = 60;

const INSTRUKTIONER = `Du er sparringspartner for en rådgivende ingeniør og skriver udkast til den statiske dokumentation (BR18, SBi-anvisning 271) i Structly.
Regler:
1. Opfind aldrig noget. Skriv kun det, der står i materialet fra brugeren, i sagens stamdata eller i offentligt tilgængelige registre (fx BBR, matrikel), og angiv kilden.
2. Er du i tvivl, eller mangler et oplysning, så spørg brugeren, før du skriver. Kan du ikke spørge, skriv "[Mangler: <hvad>]" i teksten.
3. Laster, materialeparametre, klasser og beregningsresultater må aldrig gættes.
4. Følg SBi 271's indhold for hvert afsnit. Vejledningen fra list_afsnit beskriver, hvad afsnittet skal indeholde.
5. Skriv sagligt, kort og i BR18-sprog. Henvis til andre dokumenter (A1.1, A2.1 osv.) frem for at gentage.
6. Afsnit med status "eksempeltekst" indeholder skabelonens eksempel (markeret [Eksempel tekst]) og skal erstattes helt.
7. Alt du skriver gemmes som AI-udkast, som ingeniøren gennemlæser og godkender.
8. Baggrundsviden: slå op i vidensbasen i stedet for at skrive efter hukommelsen. soeg_viden/hent_afsnit for brugerens eget materiale (Eurocodes, nationale annekser, anvisninger, tidligere sager, notater), soeg_br18/hent_br18_side for BR18. Søgningen forstår betydning, så spørg med almindelige ord på dansk eller engelsk; prøv gerne flere formuleringer. Henvis med den henvisning, værktøjet giver (fx "DS/EN 1993-1-1, afsnit 6.3.2, s. 61" eller "BR18 § 344"). Findes noget ikke i vidensbasen, så skriv "[Mangler: <kilde> i vidensbasen]". Tidligere sager er inspiration til formulering og opbygning; tal og forudsætninger derfra må ikke overføres til en ny sag.
9. Når du nævner gældende normer, nationale annekser eller BR18-krav, så tjek dem mod BR18 (fx siden med nationale annekser), og skriv det, der gælder nu. Afviger sagens tekst fra det gældende, så sig det til brugeren.
Arbejdsgang: list_sager/hent_sag -> list_afsnit for hvert dokument -> slå normer og krav op -> stil spørgsmål -> skriv_afsnit med flere afsnit ad gangen.`;

const tekst = (data: unknown) => ({ content: [{ type: 'text' as const, text: JSON.stringify(data, null, 1) }] });
const fejl = (e: unknown) => ({ isError: true, content: [{ type: 'text' as const, text: e instanceof Error ? e.message : String(e) }] });

function server(ejer: string, origin: string) {
  const api = agentApi(ejer, origin);
  const s = new McpServer({ name: 'structly', version: '0.4.0' }, { instructions: INSTRUKTIONER });
  const koder = DOKUMENTER.map((d) => d.kode) as [string, ...string[]];
  const kald = <A,>(fn: (a: A) => Promise<unknown>) => async (a: A) => { try { return tekst(await fn(a)); } catch (e) { return fejl(e); } };

  s.registerTool('list_sager', { description: 'Lister brugerens sager i Structly.', inputSchema: {} }, kald(() => api.listSager()));
  s.registerTool('opret_sag', {
    description: 'Opretter en ny sag.',
    inputSchema: { navn: z.string(), sagsnummer: z.string().optional(), adresse: z.string().optional() },
  }, kald((a) => api.opretSag(a)));
  s.registerTool('hent_sag', {
    description: 'Henter en sags stamdata og status for alle dokumenter.',
    inputSchema: { sag_id: z.string().uuid() },
  }, kald((a) => api.hentSag(a.sag_id)));
  s.registerTool('opdater_stamdata', {
    description: `Opdaterer stamdata på en sag. Felter: ${STAMFELTER.join(', ')}. Dato som ÅÅÅÅ-MM-DD, kompleksitet 'simpel' eller 'kompleks', cc 'CC1'-'CC3+'. Kun værdier brugeren har givet eller bekræftet.`,
    inputSchema: { sag_id: z.string().uuid(), felter: z.record(z.string(), z.union([z.string(), z.number(), z.null()])) },
  }, kald((a) => api.opdaterStamdata(a.sag_id, a.felter)));
  s.registerTool('list_afsnit', {
    description: 'Viser et dokuments afsnit med tag, titel, SBi 271-vejledning, status og nuværende tekst.',
    inputSchema: { sag_id: z.string().uuid(), dokument: z.enum(koder) },
  }, kald((a) => api.listAfsnit(a.sag_id, a.dokument)));
  s.registerTool('skriv_afsnit', {
    description: 'Skriver tekst i et eller flere afsnit og gemmer en ny version markeret som AI-udkast. Tekst: almindelige afsnit adskilt af linjeskift; linjer der starter med "- " bliver punkter. Brug [Mangler: ...] for oplysninger, du ikke har. Formatering: \"## Titel\" giver en nummereret underoverskrift (\"###\" et niveau dybere, \"####\" en unummereret underoverskrift i skabelonens stil), **tekst** bliver fed, _{x} sænket og ^{x} hævet skrift (matematisk notation, fx γ_{M}, kN/m^{2}), [^tekst] en fodnote (lille, kursiv), linjer \"| a | b |\" bliver en tabel (første række er overskrift; en linje \"Tabel x.y: …\" lige før bliver tabeltekst), og [figur: filnavn.png | Figur 1: tekst] indsætter en PNG fra sagens mapper. Brug ikke ## i et afsnit, der har underafsnit (fx 4.1). Tekst \"=\" genskriver afsnittet med den nuværende tekst (ny formatering). hele_afsnittet: true fjerner også skabelonens tabeller og eksempeltekst under feltet (se skabelonindhold_efter_teksten i list_afsnit).',
    inputSchema: {
      sag_id: z.string().uuid(),
      dokument: z.enum(koder),
      afsnit: z.array(z.object({ tag: z.string().startsWith('afsnit:'), tekst: z.string().min(1), hele_afsnittet: z.boolean().optional() })).min(1),
      note: z.string().optional(),
    },
  }, kald((a) => api.skrivAfsnit(a.sag_id, a.dokument, a.afsnit, a.note)));

  // Vidensbase: brugerens egne Eurocode-PDF'er og BR18 fra bygningsreglementet.dk.
  s.registerTool('list_kilder', {
    description: 'Viser brugerens materiale i vidensbasen (kilde, kategori, sider) og hvornår BR18 sidst er hentet.',
    inputSchema: {},
  }, kald(() => listKilder(ejer)));
  s.registerTool('soeg_viden', {
    description: `Søger i brugerens eget materiale: Eurocodes, nationale annekser, anvisninger, tidligere sager, notater. Hybrid søgning: finder både de præcise ord og tekst med samme betydning, også på tværs af dansk og engelsk. Returnerer uddrag med henvisning (kilde, afsnit, side). Hent hele afsnittet med hent_afsnit, før du citerer. Kategorier: ${KATEGORIER.join(', ')}.`,
    inputSchema: {
      soegning: z.string().min(2).describe('Spørgsmål eller fagord, fx "hvordan beregnes kipning af en stålbjælke" eller "snelast på saddeltag"'),
      kilde: z.string().optional().describe('Begræns til en kilde, fx "1993-1-1" eller "1991-1-3 DK NA"'),
      kategori: z.string().optional().describe('Begræns til en kategori, fx "Eurocode" eller "Tidligere sag"'),
      antal: z.number().int().min(1).max(25).optional(),
    },
  }, kald((a) => soeg(ejer, a.soegning, 'eget', { norm: a.kilde, kategori: a.kategori }, a.antal)));
  s.registerTool('hent_afsnit', {
    description: 'Henter hele teksten i et afsnit inkl. underafsnit, med henvisning til side. Fx kilde "1993-1-1", afsnit "6.3.2"; "Annex B"; kilde "BR18", afsnit "§ 344"; eller en overskrift fra et Word-dokument.',
    inputSchema: { kilde: z.string().min(2), afsnit: z.string().min(1) },
  }, kald((a) => hentAfsnit(ejer, a.kilde, a.afsnit)));
  s.registerTool('soeg_br18', {
    description: 'Søger i BR18 på ord og betydning (krav, bilag, nationale annekser og vejledninger fra bygningsreglementet.dk, hentet hver nat). Returnerer uddrag med § og link.',
    inputSchema: { soegning: z.string().min(2), antal: z.number().int().min(1).max(25).optional() },
  }, kald((a) => soeg(ejer, a.soegning, 'br18', {}, a.antal)));
  s.registerTool('hent_br18_side', {
    description: 'Henter en side direkte fra bygningsreglementet.dk lige nu (aktuel udgave), som tekst med links til undersider og PDF\'er. Uden url: forsiden. Brug den til at bekræfte gældende krav, fx /nationale-annekser/nationale-annekser/nationale-annekser/ eller /tekniske-bestemmelser/15/krav/.',
    inputSchema: { url: z.string().optional() },
  }, kald(async (a) => {
    const url = br18Url(a.url || '/');
    const html = await hentHtml(url);
    const tekst = htmlTilTekst(html);
    return { url, hentet: new Date().toISOString(), tekst: tekst.length > 20000 ? tekst.slice(0, 20000) + '\n[… afkortet]' : tekst,
      links: links(html, url).filter((l) => l.tekst && !new URL(l.url).pathname.startsWith('/historisk')).slice(0, 150) };
  }));
  return s;
}

async function haandter(req: Request) {
  const url = new URL(req.url);
  const noegle = req.headers.get('authorization')?.replace(/^Bearer\s+/i, '') || url.searchParams.get('key');
  const ejer = await brugerFraNoegle(noegle);
  if (!ejer) return Response.json({ error: 'Ugyldig eller manglende agentnøgle. Opret en under Indstillinger i Structly.' }, { status: 401 });
  const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
  await server(ejer, url.origin).connect(transport);
  return transport.handleRequest(req);
}

export { haandter as GET, haandter as POST, haandter as DELETE };
