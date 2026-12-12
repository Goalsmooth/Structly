// MCP-server for AI-agenten (Streamable HTTP, uden sessioner).
// Adgang: agentnøgle som "Authorization: Bearer <nøgle>" eller ?key=<nøgle> i adressen.
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js';
import { z } from 'zod';
import { agentApi, brugerFraNoegle, STAMFELTER } from '@/lib/agent';
import { DOKUMENTER } from '@/lib/dokumenter';
import { hentAfsnit, KATEGORIER, listKilder, soeg } from '@/lib/viden/indeks';
import { br18Url, hentHtml, htmlTilTekst, links } from '@/lib/viden/br18';
import { SKRIVEVEJLEDNING } from '@/lib/skrivestil';

export const runtime = 'nodejs';
export const maxDuration = 60;

const REGLER = `Du er sparringspartner for en rådgivende ingeniør og skriver udkast til den statiske dokumentation (BR18, SBi-anvisning 271) i Structly.
Regler:
1. Opfind aldrig noget. Skriv kun det, der står i materialet fra brugeren, i sagens stamdata eller i offentligt tilgængelige registre (fx BBR, matrikel), og angiv kilden i afsnittets henvisninger.
2. Er du i tvivl, eller mangler et oplysning, så spørg brugeren, før du skriver. Kan du ikke spørge, skriv "[Mangler: <hvad>]" i teksten.
3. Laster, materialeparametre, klasser og beregningsresultater må aldrig gættes.
4. Følg SBi 271's indhold for hvert afsnit. Vejledningen fra list_afsnit beskriver, hvad afsnittet skal indeholde.
5. Skriv sagligt og præcist i BR18-sprog efter skrivestilen nedenfor. Henvis til andre dokumenter (A1.1, A2.1 osv.) frem for at gentage.
6. Afsnit med status "eksempeltekst" indeholder skabelonens eksempel (markeret [Eksempel tekst]) og skal erstattes helt.
7. Alt du skriver gemmes som AI-udkast, som ingeniøren gennemlæser og godkender.
8. Baggrundsviden: slå op i vidensbasen i stedet for at skrive efter hukommelsen. soeg_viden/hent_afsnit for brugerens eget materiale (Eurocodes, nationale annekser, anvisninger, tidligere sager, notater), soeg_br18/hent_br18_side for BR18. Søgningen forstår betydning, så spørg med almindelige ord på dansk eller engelsk; prøv gerne flere formuleringer. Brug "henvisning" (med afsnit og side) til selv at finde tilbage til stedet, og sæt "liste_henvisning" (uden sidetal) i afsnittets henvisninger. Findes noget ikke i vidensbasen, så skriv "[Mangler: <kilde> i vidensbasen]". Tidligere sager og stilforlæg er inspiration til formulering og opbygning; tal og forudsætninger derfra må ikke overføres til en ny sag.
9. Når du nævner gældende normer, nationale annekser eller BR18-krav, så tjek dem mod BR18 (fx siden med nationale annekser), og skriv det, der gælder nu. Afviger sagens tekst fra det gældende, så sig det til brugeren.
Arbejdsgang: list_sager/hent_sag -> list_afsnit for hvert dokument -> se tegninger med vis_tegning -> hent_stilforlaeg for afsnittets emne -> slå normer og krav op -> stil spørgsmål -> gennemlæs udkastet -> skriv_afsnit med flere afsnit ad gangen -> ret kvalitetstjekkets advarsler.`;

const INSTRUKTIONER = `${REGLER}

${SKRIVEVEJLEDNING}`;

const tekst = (data: unknown) => ({ content: [{ type: 'text' as const, text: JSON.stringify(data, null, 1) }] });
const fejl = (e: unknown) => ({ isError: true, content: [{ type: 'text' as const, text: e instanceof Error ? e.message : String(e) }] });

function server(ejer: string, origin: string) {
  const api = agentApi(ejer, origin);
  const s = new McpServer({ name: 'structly', version: '0.5.0' }, { instructions: INSTRUKTIONER });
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
  const blok = z.discriminatedUnion('type', [
    z.object({ type: z.literal('afsnit'), tekst: z.string().min(1).describe('Ét naturligt tekstafsnit (2-5 sætninger, ét emne). Ingen kildehenvisninger. Krydshenvisning til figur/tabel: {ref:id} giver nummeret, fx "jf. figur {ref:plan_stue}".') }),
    z.object({ type: z.literal('overskrift'), tekst: z.string().min(1), niveau: z.union([z.literal(1), z.literal(2), z.literal('unummereret')]).optional()
      .describe('1: nummereret underoverskrift (fx 2.3.1), 2: et niveau dybere, unummereret: underoverskrift i skabelonens stil. Ikke i afsnit med underafsnit.') }),
    z.object({ type: z.literal('liste'), punkter: z.array(z.string().min(1)).min(1), nummereret: z.boolean().optional().describe('true ved rækkefølge eller trin') }),
    z.object({ type: z.literal('tabel'), raekker: z.array(z.array(z.string())).min(2).describe('Første række er kolonneoverskrifter'),
      titel: z.string().optional().describe('Tabeltekst uden nummer, fx "Laster på tagkonstruktion". Nummeret (fx 2.1.1) sættes automatisk.'),
      id: z.string().optional().describe('Id til krydshenvisning med {ref:id}, fx "laster_tag"') }),
    z.object({ type: z.literal('formel'), udtryk: z.string().min(1).describe('Lineær notation: M_{Ed} = \\frac{q_{d} L^{2}}{8}, \\gamma_{M0}, \\sqrt{x}, \\cdot, \\le'),
      nr: z.string().optional().describe('Formelnummer, fx "3.1"'),
      symboler: z.array(z.object({ symbol: z.string(), forklaring: z.string().describe('Forklaring med enhed, fx "regningsmæssigt moment [kNm]"') })).optional() }),
    z.object({ type: z.literal('figur'), fil: z.string().describe('PNG, JPG eller PDF fra sagens mapper'),
      tekst: z.string().optional().describe('Figurtekst uden nummer, fx "Plan af stueetage". Nummeret sættes automatisk.'),
      id: z.string().optional().describe('Id til krydshenvisning med {ref:id}. Uden id bruges filnavnet.'),
      side: z.number().int().min(1).optional().describe('PDF: siden, der skal bruges (standard 1)'),
      udsnit: z.tuple([z.number(), z.number(), z.number(), z.number()]).optional().describe('PDF: udsnit i % af siden [venstre, top, højre, bund], aflæst på gitteret fra vis_tegning, fx [10, 20, 60, 70]') }),
  ]);
  s.registerTool('skriv_afsnit', {
    description: 'Skriver et eller flere afsnit og gemmer en ny version markeret som AI-udkast. Brug "indhold" (en liste af blokke: afsnit, liste, overskrift, tabel, formel, figur) og "henvisninger" (samlet kildeliste nederst i afsnittet, uden sidetal). Dokumentmotoren sætter alt på brødtekstens venstrekant, laver lister, Word-formler med symbolforklaring, tabeller og henvisningslisten, normaliserer tal og enheder (12,5 kN) og fjerner sidetal fra henvisninger. Figurer (PNG, JPG eller et udsnit af en PDF-tegning) og tabeller får automatisk nummer og tekst i skabelonens stil; henvis til dem med {ref:id}. Inden for en tekst: **fed**, _{x} sænket og ^{x} hævet skrift (γ_{M}, kN/m^{2}), [^tekst] fodnote. Et kvalitetstjek køres før gemning: kildehenvisninger i brødteksten stopper skrivningen; advarsler (lange tekstblokke, opremsninger i brødtekst, personlig form, terminologi, forkortelser) returneres og skal rettes. hele_afsnittet: true fjerner også skabelonens tabeller og eksempeltekst under feltet (se skabelonindhold_efter_teksten i list_afsnit). Bagudkompatibelt: "tekst" i stedet for indhold (linjer = afsnit, "- " punkter, "1. " nummererede punkter, "## Titel" underoverskrift, "| a | b |" tabel, "$$ udtryk $$ (nr)" formel med ":: symbol | forklaring" under, [figur: fil.png | tekst #id] eller [figur: tegning.pdf#side=2&udsnit=10,20,60,70 | tekst], "Tabel: tekst #id" før en tabel, {ref:id}); tekst "=" genskriver afsnittet med ny formatering.',
    inputSchema: {
      sag_id: z.string().uuid(),
      dokument: z.enum(koder),
      afsnit: z.array(z.object({
        tag: z.string().startsWith('afsnit:'),
        indhold: z.array(blok).optional().describe('Afsnittets indhold i rækkefølge. Foretrukket frem for tekst.'),
        henvisninger: z.array(z.string()).optional().describe('Kilder brugt i afsnittet, vist samlet nederst. Kun dokumentet, fx "DS/EN 1991-1-3 + DK NA: Snelast" – ingen sidetal, afsnitsnr. eller §.'),
        tekst: z.string().optional().describe('Alternativ til indhold (se beskrivelsen).'),
        hele_afsnittet: z.boolean().optional(),
      })).min(1),
      note: z.string().optional(),
      ignorer_fejl: z.boolean().optional().describe('Kun hvis brugeren udtrykkeligt beder om at gemme trods kvalitetstjekkets fejl.'),
    },
  }, kald((a) => api.skrivAfsnit(a.sag_id, a.dokument, a.afsnit, a.note, a.ignorer_fejl)));

  s.registerTool('vis_tegning', {
    description: 'Viser en tegning (PDF) eller et billede (PNG/JPG) fra sagens mapper, så du kan se den. PDF-sider vises med et rødt gitter for hver 10 %, så du kan aflæse et udsnit [venstre, top, højre, bund] til en figur i skriv_afsnit. Angiv udsnit for at zoome ind og finjustere.',
    inputSchema: {
      sag_id: z.string().uuid(),
      fil: z.string().describe('Filnavn i sagens mapper, fx "A-101 Plan stue.pdf"'),
      side: z.number().int().min(1).optional(),
      udsnit: z.tuple([z.number(), z.number(), z.number(), z.number()]).optional(),
    },
  }, async (a) => {
    try {
      const v = await api.visTegning(a.sag_id, a.fil, a.side ?? 1, a.udsnit ?? null);
      return { content: [
        { type: 'text' as const, text: JSON.stringify({ fil: a.fil, side: a.side ?? 1, sider: v.sider, udsnit: a.udsnit ?? [0, 0, 100, 100] }) },
        { type: 'image' as const, data: Buffer.from(v.billede).toString('base64'), mimeType: v.mime },
      ] };
    } catch (e) { return fejl(e); }
  });

  s.registerTool('hent_stilforlaeg', {
    description: 'Henter uddrag af ingeniørens egne rapporter (vidensbasens kategorier "Stilforlæg / eksempelrapport" og "Tidligere sag") om et emne, så teksten kan skrives i samme tone, opbygning og terminologi. Brug før skriv_afsnit. Tal, laster og forudsætninger må aldrig overføres.',
    inputSchema: {
      emne: z.string().min(2).describe('Afsnittets emne eller titel, fx "konstruktioners art og opbygning" eller "snelast"'),
      antal: z.number().int().min(1).max(10).optional(),
    },
  }, kald(async (a) => {
    const n = a.antal ?? 4;
    const [stil, sager] = await Promise.all([
      soeg(ejer, a.emne, 'eget', { kategori: 'Stilforlæg' }, n),
      soeg(ejer, a.emne, 'eget', { kategori: 'Tidligere sag' }, n),
    ]);
    const uddrag = [...stil.resultater, ...sager.resultater].slice(0, n).map((r) => ({ kilde: r.henvisning, kategori: r.kategori, tekst: r.uddrag }));
    return uddrag.length
      ? { uddrag, brug: 'Efterlign tone, afsnitsopdeling, lister og formuleringer. Overfør aldrig tal, laster eller forudsætninger. Hent hele afsnittet med hent_afsnit ved behov.' }
      : { uddrag: [], besked: 'Ingen stilforlæg endnu. Brugeren kan uploade eksempelrapporter i Vidensbase med kategorien "Stilforlæg / eksempelrapport". Følg skrivestilen i instruktionerne.' };
  }));

  // Vidensbase: brugerens egne Eurocode-PDF'er og BR18 fra bygningsreglementet.dk.
  s.registerTool('list_kilder', {
    description: 'Viser brugerens materiale i vidensbasen (kilde, kategori, sider) og hvornår BR18 sidst er hentet.',
    inputSchema: {},
  }, kald(() => listKilder(ejer)));
  s.registerTool('soeg_viden', {
    description: `Søger i brugerens eget materiale: Eurocodes, nationale annekser, anvisninger, tidligere sager, notater. Hybrid søgning: finder både de præcise ord og tekst med samme betydning, også på tværs af dansk og engelsk. Returnerer uddrag med henvisning (kilde, afsnit, side) til dit eget opslag og liste_henvisning (uden sidetal) til afsnittets henvisninger. Hent hele afsnittet med hent_afsnit, før du bruger det. Kategorier: ${KATEGORIER.join(', ')}.`,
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
  s.registerTool('list_kontrolkommentarer', {
    description: 'Viser den uafhængige kontrollants åbne kommentarer på sagens seneste kontrol (SBi 271): ID, dokument, afsnit, side, citat, alvorlighed, tekst og tråden med tidligere svar.',
    inputSchema: { sag_id: z.string().uuid() },
  }, kald((a) => api.listKontrolkommentarer(a.sag_id)));
  s.registerTool('foreslaa_svar', {
    description: 'Gemmer forslag til de udførendes svar på kontrolkommentarer. Forslaget vises ved kommentaren, og ingeniøren vælger selv, om det bruges. Skriv kort og sagligt, hvad der er rettet (med afsnit), eller begrund fagligt, hvorfor kommentaren ikke giver anledning til ændring. Ret selve dokumentet med skriv_afsnit, når kommentaren kræver en rettelse.',
    inputSchema: { sag_id: z.string().uuid(), forslag: z.array(z.object({ id: z.string().uuid(), svar: z.string().min(1) })).min(1) },
  }, kald((a) => api.foreslaaSvar(a.sag_id, a.forslag)));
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
