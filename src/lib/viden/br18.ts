// Henter BR18 fra bygningsreglementet.dk: kravsider, bilag, nationale annekser og vejledninger.
// Hver side har en PDF (/media/<id>/....pdf). Adressen skifter, når indholdet ændres, så en ny adresse betyder ny tekst.

export const BR18_ROD = 'https://www.bygningsreglementet.dk';

/** Sider der altid hentes ud over kravsiderne fra forsiden. Udvid listen for flere vejledninger. */
export const EKSTRA_SIDER = [
  '/nationale-annekser/nationale-annekser/nationale-annekser/',
  '/tekniske-bestemmelser/15/vejledninger/',
];

const ENTITETER: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', aelig: 'æ', oslash: 'ø', aring: 'å', AElig: 'Æ', Oslash: 'Ø', Aring: 'Å', sect: '§', ndash: '–', mdash: '—', shy: '' };
const afkod = (s: string) => s
  .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n))
  .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
  .replace(/&([a-z]+);/gi, (m, n) => ENTITETER[n] ?? m);

/** Gør en adresse til en fuld adresse på bygningsreglementet.dk. Andre domæner afvises. */
export function br18Url(href: string, base = BR18_ROD + '/'): string {
  const u = new URL(href, base);
  if (!/(^|\.)bygningsreglementet\.dk$/.test(u.hostname)) throw new Error('Kun adresser på bygningsreglementet.dk er tilladt.');
  u.protocol = 'https:';
  u.hash = '';
  return u.toString();
}

export async function hentHtml(url: string): Promise<string> {
  const r = await fetch(url, { headers: { 'user-agent': 'Structly/1.0 (BR18-opslag)', accept: 'text/html' }, signal: AbortSignal.timeout(20000) });
  if (!r.ok) throw new Error(`${url} svarede ${r.status}.`);
  return r.text();
}

export type Link = { url: string; tekst: string };

export function links(html: string, base: string): Link[] {
  const ud: Link[] = [];
  for (const m of html.matchAll(/<a\b[^>]*href="([^"#][^"]*)"[^>]*>([\s\S]*?)<\/a>/gi)) {
    try { ud.push({ url: br18Url(afkod(m[1]), base), tekst: afkod(m[2].replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim() }); } catch { /* andet domæne */ }
  }
  return ud;
}

/** Sidens hovedindhold som tekst med linjeskift ved overskrifter, afsnit og punkter. */
export function htmlTilTekst(html: string): string {
  let h = html.replace(/<(script|style|noscript|svg|nav|header|footer|form)\b[\s\S]*?<\/\1>/gi, ' ');
  const main = /<main\b[\s\S]*?<\/main>/i.exec(h);
  if (main) h = main[0];
  h = h.replace(/<h([1-6])\b[^>]*>/gi, (_, n) => `\n\n${'#'.repeat(+n)} `)
    .replace(/<li\b[^>]*>/gi, '\n- ')
    .replace(/<(br|\/p|\/div|\/h[1-6]|\/tr|\/li|\/section|\/article)\b[^>]*>/gi, '\n')
    .replace(/<\/t[dh]>/gi, ' | ')
    .replace(/<[^>]+>/g, ' ');
  return afkod(h).replace(/[ \t]+/g, ' ').replace(/ *\n */g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}

export type Br18Side = { url: string; titel: string };

/** Kravsiderne (kapitler og bilag) fra forsiden plus de faste ekstra sider, og versionsoplysningerne. */
export async function br18Oversigt(): Promise<{ sider: Br18Side[]; version: { aktuel: string; forrige: string | null } }> {
  const html = await hentHtml(BR18_ROD + '/');
  const alle = links(html, BR18_ROD + '/');
  const sider = new Map<string, string>();
  for (const l of alle) {
    const p = new URL(l.url).pathname;
    if (/^\/(tekniske-bestemmelser|ovrige-bestemmelser|straf-og-ikrafttraedelse)\/\d+\/krav\/$/.test(p) || p === '/administrative-bestemmelser/krav/'
      || /^\/bilag\/b\d+\//.test(p)) {
      if (!sider.has(l.url) || l.tekst.length > (sider.get(l.url)?.length ?? 0)) sider.set(l.url, l.tekst);
    }
  }
  for (const e of EKSTRA_SIDER) {
    const u = br18Url(e);
    if (!sider.has(u)) sider.set(u, alle.find((l) => l.url === u)?.tekst || e.split('/').filter(Boolean).slice(-2).join(' '));
  }
  const tekst = htmlTilTekst(html.replace(/<main\b[\s\S]*?<\/main>/i, '')) + '\n' + alle.map((l) => l.tekst).join('\n');
  const versioner = [...tekst.matchAll(/BR18 \(([^)]+)\)/g)].map((m) => m[1]);
  return {
    sider: [...sider].map(([url, titel]) => ({ url, titel: titel || url })),
    version: { aktuel: versioner.find((v) => /aktuel/i.test(v)) ? 'BR18 (Aktuelt)' : 'BR18', forrige: versioner.find((v) => !/aktuel/i.test(v)) ?? null },
  };
}

/** PDF'erne på en side (kun bygningsreglementet.dk). */
export function pdfLinks(html: string, base: string): Link[] {
  const set = new Map<string, Link>();
  for (const l of links(html, base)) if (/\.pdf$/i.test(new URL(l.url).pathname) && !set.has(l.url)) set.set(l.url, l);
  return [...set.values()];
}
