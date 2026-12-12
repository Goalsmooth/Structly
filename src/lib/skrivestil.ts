// Skrivestil for AI-agentens rapporttekst: vejledning, fast terminologi, tal og enheder,
// samlet henvisningsliste og et kvalitetstjek, der køres før teksten gemmes.
// Ret listerne her for at justere stilen; de bruges både i agentens instruktioner og i tjekket.

/** Foretrukne fagtermer. "undgaa" er varianter, der giver en advarsel i kvalitetstjekket. */
export const TERMINOLOGI: { term: string; undgaa: string[] }[] = [
  { term: 'regningsmæssig last', undgaa: ['designlast', 'design last', 'dimensionerende last'] },
  { term: 'karakteristisk last', undgaa: ['karakteristiske belastning', 'karakteristisk belastning'] },
  { term: 'egenlast', undgaa: ['egenvægtslast', 'egen vægt'] },
  { term: 'nyttelast', undgaa: ['nyttig last', 'brugslast'] },
  { term: 'partialkoefficient', undgaa: ['sikkerhedsfaktor', 'partialfaktor'] },
  { term: 'brudgrænsetilstand', undgaa: ['brudtilstand', 'ULS-tilstand'] },
  { term: 'anvendelsesgrænsetilstand', undgaa: ['anvendelsestilstand', 'SLS-tilstand'] },
  { term: 'bæreevne', undgaa: ['kapaciteten', 'bærekapacitet'] },
  { term: 'udnyttelsesgrad', undgaa: ['udnyttelsesprocent', 'udnyttelsesfaktor'] },
  { term: 'konsekvensklasse', undgaa: ['sikkerhedsklasse'] },
  { term: 'bærende konstruktioner', undgaa: ['bærende konstruktionsdele og elementer'] },
];

/** Forkortelser, der skrives ud første gang i et afsnit: "konsekvensklasse (CC)". */
export const FORKORTELSER: Record<string, string> = {
  CC: 'konsekvensklasse', KK: 'kontrolklasse', EXC: 'udførelsesklasse', ULS: 'brudgrænsetilstand',
  SLS: 'anvendelsesgrænsetilstand', NA: 'nationalt anneks', BR18: 'Bygningsreglement 2018', DS: 'Dansk Standard',
};

/** Enheder, som tal normaliseres foran (mellemrum før enheden og decimalkomma). */
const ENHEDER = ['kN/m\\^\\{[23]\\}', 'kN/m[23]?', 'kNm/m', 'kNm', 'kN', 'MN', 'N/mm\\^\\{2\\}', 'N/mm2?', 'MPa', 'GPa', 'kPa', 'Pa',
  'mm\\^\\{[234]\\}', 'mm[234]?', 'cm\\^\\{[234]\\}', 'cm[234]?', 'm\\^\\{[23]\\}', 'm[23]?', 'km', 'kg/m\\^\\{3\\}', 'kg/m3', 'kg', 't', '°C', '‰', '%', 'år', 'grader'];
const ENHED = `(?:${ENHEDER.join('|')})`;

/** Mellemrum (hårdt, så tal og enhed ikke skilles ved linjeskift), decimalkomma og hævet skrift i m2, mm4 osv.
 *  Rører kun tal, der står foran en enhed, så afsnitsnumre (6.3.2) og dokumentkoder (A1.1) ikke ændres. */
export function normaliserTal(linje: string): string {
  if (/^(\$\$|\[figur:)/.test(linje.trim())) return linje; // formler og figurer skrives som de er
  const enhed = new RegExp(`(?<![\\d.,])(\\d+)(?:([.,])(\\d+))?[ \\u00A0]?(${ENHED})(?![\\p{L}\\d^])`, 'gu');
  let s = linje.replace(enhed, (_m, heltal: string, sep: string | undefined, dec: string | undefined, e: string) => {
    // "1.250 kN" er tusindtalsseparator på dansk og bevares; ellers bliver punktum til komma.
    const tal = !dec ? heltal : sep === '.' && dec.length === 3 && heltal !== '0' ? `${heltal}.${dec}` : `${heltal},${dec}`;
    return `${tal}\u00A0${e}`;
  });
  // hævet skrift i arealer og volumen: m2 -> m^{2}, kN/m2 -> kN/m^{2}, mm4 -> mm^{4}
  s = s.replace(/(\d\u00A0(?:[kM]?N\/)?|\/)(mm|cm|m)([234])(?![\p{L}\d])/gu, '$1$2^{$3}');
  return s;
}

/** Fjerner sidetal og andre pegepinde fra en henvisning, så den kun peger på dokumentet. */
export function rensHenvisning(h: string): string {
  return h
    .replace(/\s*\((?:PDF-)?side[^)]*\)/gi, '')
    .replace(/,?\s*\b(?:s\.|side|sider|sidetal|pp?\.|page|pages)\s*[\divxlc]+(?:\s*[-–]\s*[\divxlc]+)?(?:\s*(?:,|og)\s*[\d]+)*/gi, '')
    .replace(/,?\s*\b(?:afsnit|kapitel|kap\.|pkt\.|punkt|tabel|figur|bilag|annex|section|clause)\s+[\dA-Z][\w.]*(?:\s+[A-ZÆØÅ][^,;]*)?/g, '')
    .replace(/,?\s*§\s*\d+[\w.]*(?:\s*,\s*stk\.\s*\d+)?/g, '')
    .replace(/\s{2,}/g, ' ').replace(/[\s,;:.]+$/, '').trim();
}

/** Én samlet, renset og unik henvisningsliste. */
export function henvisningsliste(liste: string[]): string[] {
  const set = new Map<string, string>();
  for (const h of liste.map(rensHenvisning).filter(Boolean)) if (!set.has(h.toLowerCase())) set.set(h.toLowerCase(), h);
  return [...set.values()];
}

/** Dokumentniveau-henvisning til listen nederst i afsnittet (uden sidetal og afsnitsnr.). */
export function listehenvisning(f: { norm: string; titel?: string | null }): string {
  const br = /^BR18\b\s*(.*)$/i.exec(f.norm);
  if (br) return rensHenvisning(`Bygningsreglement 2018 (BR18)${br[1] ? `: ${br[1]}` : ''}`);
  return f.titel && !f.norm.includes(f.titel) && !/\.(pdf|docx?|txt|md)$/i.test(f.titel) ? `${f.norm}: ${f.titel}` : f.norm;
}

// ---------- Struktureret afsnitsmodel ----------

export type Blok =
  | { type: 'afsnit'; tekst: string }
  | { type: 'overskrift'; tekst: string; niveau?: 1 | 2 | 'unummereret' }
  | { type: 'liste'; punkter: string[]; nummereret?: boolean }
  | { type: 'tabel'; raekker: string[][]; titel?: string; id?: string }
  | { type: 'formel'; udtryk: string; nr?: string; symboler?: { symbol: string; forklaring: string }[] }
  | { type: 'figur'; fil: string; tekst?: string; id?: string; side?: number; udsnit?: [number, number, number, number] };

export const HENVISNINGER_OVERSKRIFT = 'Henvisninger';
const enLinje = (s: string) => s.replace(/\s*\n\s*/g, ' ').trim();
const idAf = (s: string) => s.replace(/^#/, '').replace(/[^A-Za-z0-9]+/g, '_').slice(0, 30);

/** Oversætter blokke og henvisninger til dokumentmotorens tekstformat. */
export function blokkeTilTekst(indhold: Blok[] = [], henvisninger: string[] = []): string {
  const ud: string[] = [];
  for (const b of indhold) {
    if (b.type === 'afsnit') ud.push(...b.tekst.split(/\n\s*\n|\n/).map(enLinje).filter(Boolean));
    else if (b.type === 'overskrift') ud.push(`${b.niveau === 2 ? '###' : b.niveau === 'unummereret' ? '####' : '##'} ${enLinje(b.tekst)}`);
    else if (b.type === 'liste') b.punkter.map(enLinje).filter(Boolean).forEach((p, i) => ud.push(b.nummereret ? `${i + 1}. ${p}` : `- ${p}`));
    else if (b.type === 'tabel') {
      if (b.titel || b.id) ud.push(`Tabel: ${enLinje(b.titel ?? '').replace(/^Tabel\s*[\d.]*\s*[:.]?\s*/i, '')}${b.id ? ` #${idAf(b.id)}` : ''}`);
      for (const r of b.raekker) ud.push(`| ${r.map((c) => enLinje(c).replace(/\|/g, '/')).join(' | ')} |`);
    } else if (b.type === 'formel') {
      ud.push(`$$ ${enLinje(b.udtryk)} $$${b.nr ? ` (${b.nr.replace(/^\(|\)$/g, '')})` : ''}`);
      for (const s of b.symboler ?? []) ud.push(`:: ${enLinje(s.symbol)} | ${enLinje(s.forklaring)}`);
    } else if (b.type === 'figur') {
      const frag = [b.side ? `side=${b.side}` : '', b.udsnit ? `udsnit=${b.udsnit.join(',')}` : ''].filter(Boolean).join('&');
      const tekst = `${enLinje(b.tekst ?? '')}${b.id ? ` #${idAf(b.id)}` : ''}`.trim();
      ud.push(`[figur: ${b.fil}${frag ? `#${frag}` : ''}${tekst ? ` | ${tekst}` : ''}]`);
    }
  }
  const h = henvisningsliste(henvisninger);
  if (h.length) ud.push(`#### ${HENVISNINGER_OVERSKRIFT}`, ...h.map((x) => `- ${x}`));
  return ud.join('\n');
}

/** Samler alle henvisningslister i teksten til én liste nederst, renset og uden dubletter. */
export function samlHenvisninger(tekst: string, ekstra: string[] = []): string {
  const linjer = tekst.replace(/\r/g, '').split('\n');
  const krop: string[] = [];
  const refs: string[] = [];
  for (let i = 0; i < linjer.length; i++) {
    if (new RegExp(`^#{2,4}\\s+(?:${HENVISNINGER_OVERSKRIFT}|Referencer|Kilder|Litteratur)\\s*:?$`, 'i').test(linjer[i].trim())) {
      while (i + 1 < linjer.length && (/^\s*(?:[-•–*]|\d+[.)]|\[\d+\])\s+/.test(linjer[i + 1]) || !linjer[i + 1].trim())) {
        const l = linjer[++i].trim();
        if (l) refs.push(l.replace(/^(?:[-•–*]|\d+[.)]|\[\d+\])\s+/, ''));
      }
      continue;
    }
    krop.push(linjer[i]);
  }
  const h = henvisningsliste([...refs, ...ekstra]);
  return [krop.join('\n').trim(), ...(h.length ? [`#### ${HENVISNINGER_OVERSKRIFT}`, ...h.map((x) => `- ${x}`)] : [])].join('\n').trim();
}

// ---------- Kvalitetstjek ----------

export type Tjek = { fejl: string[]; advarsler: string[] };

const ord = (s: string) => s.split(/\s+/).filter(Boolean).length;
const INLINE_KILDE = /\((?:jf\.\s*|se\s*)?[^()]*?(?:DS\/EN|EN\s*199\d|BR18|SBi|DS\/INF|Eurocode)[^()]*?(?:s\.|side|afsnit|§|pkt\.)\s*[\d§][^()]*\)/i;
const SIDETAL = /\b(?:s\.|side)\s*\d+/i;

/** Tjekker teksten før den gemmes. Fejl stopper skrivningen; advarsler returneres til agenten. */
export function kvalitetstjek(tekst: string): Tjek {
  const fejl: string[] = [];
  const advarsler: string[] = [];
  const linjer = tekst.replace(/\r/g, '').split('\n').map((l) => l.trim()).filter(Boolean);
  const hIdx = linjer.findIndex((l) => new RegExp(`^####\\s+${HENVISNINGER_OVERSKRIFT}$`).test(l));
  const brød = (hIdx >= 0 ? linjer.slice(0, hIdx) : linjer)
    .filter((l) => !/^(#{2,4}\s|\||\$\$|::|\[figur:|Tabel\s*[\d.]*\s*:)/.test(l));
  const afsnit = brød.filter((l) => !/^(?:[-•–*]|\d+[.)])\s+/.test(l));

  for (const l of brød) {
    const kort = l.length > 70 ? `${l.slice(0, 70)}…` : l;
    if (INLINE_KILDE.test(l) || (SIDETAL.test(l) && /DS\/EN|EN\s*199|BR18|SBi|anvisning|Eurocode/i.test(l)))
      fejl.push(`Kildehenvisning i brødteksten: "${kort}". Flyt kilden til henvisninger (nederst i afsnittet, uden sidetal), og skriv sætningen uden den.`);
  }
  for (const l of afsnit) {
    const kort = l.length > 70 ? `${l.slice(0, 70)}…` : l;
    if (ord(l) > 110) advarsler.push(`Langt tekstafsnit (${ord(l)} ord): "${kort}". Del det op i naturlige afsnit på ca. 40–90 ord, ét emne pr. afsnit.`);
    const efterKolon = l.split(/:\s/)[1];
    if (efterKolon && (efterKolon.match(/,/g)?.length ?? 0) >= 2 && / og /.test(efterKolon) && ord(efterKolon) < 40)
      advarsler.push(`Oplistning i brødtekst: "${kort}". Skriv punkterne som en liste.`);
    if (/\b(?:jeg|vi|vores|os|du|man)\b/i.test(l)) advarsler.push(`Personlig form: "${kort}". Skriv upersonligt ("Det eftervises, at …", "Konstruktionen udføres …").`);
    if (/\d\.\d+\s?(?:kN|MPa|mm|m\b|%)/.test(l)) advarsler.push(`Decimalpunktum: "${kort}". Brug decimalkomma (12,5 kN).`);
  }
  if (afsnit.length === 1 && ord(afsnit[0]) > 70) advarsler.push('Afsnittet er én lang tekstblok. Opdel det i flere naturlige afsnit (adskilt af linjeskift).');
  const lav = brød.join(' ').toLowerCase();
  for (const t of TERMINOLOGI) for (const u of t.undgaa)
    if (new RegExp(`(?<![\\p{L}])${u.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'iu').test(lav)) advarsler.push(`Terminologi: skriv "${t.term}" i stedet for "${u}".`);
  for (const [fk, navn] of Object.entries(FORKORTELSER)) {
    const i = brød.join(' ').search(new RegExp(`\\b${fk}\\b`));
    if (i >= 0 && !new RegExp(`${navn}\\s*\\(${fk}`, 'i').test(brød.join(' ')) && !/^(BR18|DS)$/.test(fk))
      advarsler.push(`Forkortelse ${fk}: skriv den ud første gang, fx "${navn} (${fk})".`);
  }
  if (hIdx >= 0) {
    for (const r of linjer.slice(hIdx + 1)) if (SIDETAL.test(r) || /\(PDF-side/.test(r)) fejl.push(`Henvisningen "${r}" indeholder sidetal.`);
  }
  return { fejl: [...new Set(fejl)], advarsler: [...new Set(advarsler)] };
}

// ---------- Skrivevejledning til agenten ----------

export const SKRIVEVEJLEDNING = `Skrivestil (rapporttekst):
A. Fagligt, akademisk dansk i hele sætninger. Upersonlig form uden "jeg/vi/man" ("Det eftervises, at …", "Konstruktionen udføres som …"). Begrund valg og forudsætninger, og afslut hvert afsnit med en kort konklusion eller et resultat, når afsnittet indeholder en vurdering.
B. Opdel teksten i naturlige afsnit: ét emne pr. afsnit, typisk 2–5 sætninger (ca. 40–90 ord). Aldrig én lang tekstblok.
C. Oplistninger skrives som liste (blok "liste"), aldrig som en kommasepareret opremsning i brødteksten. Indled listen med en hel sætning. Brug nummereret liste ved rækkefølge eller trin.
D. Ingen kildehenvisninger i brødteksten. Alle kilder samles i feltet "henvisninger", som vises nederst i afsnittet. En henvisning peger på dokumentet uden sidetal, afsnitsnummer eller §, fx "DS/EN 1991-1-3 + DK NA: Snelast" eller "SBi-anvisning 271". Brug "liste_henvisning" fra soeg_viden. Krydshenvisninger til sagens egne dokumenter (A1.1, A2.1 osv.) må gerne stå i teksten.
E. Fast terminologi: ${TERMINOLOGI.map((t) => t.term).join(', ')}. Skift ikke mellem synonymer. Forkortelser skrives ud første gang: ${Object.entries(FORKORTELSER).filter(([k]) => !/^(BR18|DS)$/.test(k)).map(([k, v]) => `${v} (${k})`).join(', ')}.
F. Tal og enheder: SI-enheder, decimalkomma og mellemrum før enheden (12,5 kN, 2,5 kN/m^{2}, 355 MPa). Symboler med sænket skrift (γ_{M0}, f_{yk}).
G. Formler skrives som blok "formel" (ægte Word-formel) med udtryk i lineær form, fx "M_{Ed} = \\frac{q_{d} L^{2}}{8}", eventuelt nr "3.1", og en symbolforklaring (symbol og forklaring med enhed). Brug ikke formler i brødteksten.
H. Brug strukturen i skriv_afsnit (indhold + henvisninger) frem for fri tekst. Teksten placeres automatisk på brødtekstens venstrekant; brug aldrig mellemrum, tabulatorer eller tegn til at rykke tekst ind.
I. Stilforlæg: hent_stilforlaeg viser uddrag af ingeniørens egne rapporter. Efterlign tone, opbygning og formuleringer; tal, laster og forudsætninger må aldrig overføres.
J. Figurer og tabeller nummereres automatisk ("Figur 3", "Tabel 2.1.1"); skriv aldrig selv nummeret. Giv dem et id og henvis i teksten med {ref:id}, fx "Bygningens opbygning fremgår af figur {ref:plan_stue}." En figur uden id kan henvises til med filnavnet, fx {ref:plan_stue.png}. Se en tegning med vis_tegning, før du vælger side og udsnit.
K. Læs teksten igennem før skriv_afsnit for tone, gentagelser og sammenhæng. skriv_afsnit kører et kvalitetstjek: fejl stopper skrivningen, og advarsler skal rettes med en ny skrivning.`;
