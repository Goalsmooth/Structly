// MCP-server for AI-agenten (Streamable HTTP, uden sessioner).
// Adgang: agentnøgle som "Authorization: Bearer <nøgle>" eller ?key=<nøgle> i adressen.
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js';
import { z } from 'zod';
import { agentApi, brugerFraNoegle, STAMFELTER } from '@/lib/agent';
import { DOKUMENTER } from '@/lib/dokumenter';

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
Arbejdsgang: list_sager/hent_sag -> list_afsnit for hvert dokument -> stil spørgsmål -> skriv_afsnit med flere afsnit ad gangen.`;

const tekst = (data: unknown) => ({ content: [{ type: 'text' as const, text: JSON.stringify(data, null, 1) }] });
const fejl = (e: unknown) => ({ isError: true, content: [{ type: 'text' as const, text: e instanceof Error ? e.message : String(e) }] });

function server(ejer: string, origin: string) {
  const api = agentApi(ejer, origin);
  const s = new McpServer({ name: 'structly', version: '0.2.0' }, { instructions: INSTRUKTIONER });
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
