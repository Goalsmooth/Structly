import 'server-only';
// Embeddings via Voyage AI (Anthropics anbefalede embedding-leverandør). Flersproget, så dansk og engelsk kan findes på tværs.
// Uden VOYAGE_API_KEY springes embeddings over, og søgningen bruger kun ordsøgning.

const URL_ = process.env.VOYAGE_API_URL || 'https://ai.mongodb.com/v1/embeddings';
const MODEL = process.env.VOYAGE_MODEL || 'voyage-4';
export const DIM = 1024;
const BATCH = 64;

export const harEmbeddings = () => Boolean(process.env.VOYAGE_API_KEY);

async function kald(input: string[], type: 'query' | 'document'): Promise<number[][]> {
  for (let forsoeg = 0; ; forsoeg++) {
    const r = await fetch(URL_, {
      method: 'POST',
      headers: { authorization: `Bearer ${process.env.VOYAGE_API_KEY}`, 'content-type': 'application/json' },
      body: JSON.stringify({ input, model: MODEL, input_type: type, output_dimension: DIM, truncation: true }),
      signal: AbortSignal.timeout(60000),
    });
    if (r.ok) {
      const j = (await r.json()) as { data: { embedding: number[]; index: number }[] };
      return j.data.sort((a, b) => a.index - b.index).map((d) => d.embedding);
    }
    if ((r.status === 429 || r.status >= 500) && forsoeg < 4) { await new Promise((ok) => setTimeout(ok, 2000 * 2 ** forsoeg)); continue; }
    throw new Error(`Embeddings fejlede (${r.status}): ${(await r.text()).slice(0, 200)}`);
  }
}

/** Embeddings til dokumenttekst, i portioner. Returnerer null pr. tekst, hvis der ikke er en API-nøgle. */
export async function embedDokumenter(tekster: string[]): Promise<(number[] | null)[]> {
  if (!harEmbeddings()) return tekster.map(() => null);
  const ud: number[][] = [];
  for (let i = 0; i < tekster.length; i += BATCH) ud.push(...(await kald(tekster.slice(i, i + BATCH), 'document')));
  return ud;
}

/** Embedding til en søgning, eller null hvis den ikke kan laves (så bruges kun ordsøgning). */
export async function embedSoegning(tekst: string): Promise<number[] | null> {
  if (!harEmbeddings()) return null;
  try { return (await kald([tekst], 'query'))[0]; } catch { return null; }
}

export const somVektor = (v: number[] | null) => (v ? `[${v.join(',')}]` : null);

/** Teksten der embeddes: kilde og afsnit foran, så bidden kan forstås for sig selv. */
export const kontekst = (b: { norm: string; kategori?: string | null; afsnit: string | null; afsnit_titel: string | null; tekst: string }) =>
  `${[b.norm, b.kategori, [b.afsnit, b.afsnit_titel].filter(Boolean).join(' ')].filter(Boolean).join(' | ')}\n${b.tekst}`;
