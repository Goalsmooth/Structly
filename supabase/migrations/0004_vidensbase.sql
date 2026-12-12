-- Vidensbase til AI-agenten: eget materiale (Eurocodes, anvisninger, tidligere sager, notater; privat pr. bruger)
-- og BR18 fra bygningsreglementet.dk (fælles). Teksten deles op i afsnit med kilde, afsnitsnummer og side, så agenten kan
-- henvise præcist. Søgningen er hybrid: ordsøgning (Postgres-fritekst) + betydning (embeddings i pgvector).

create extension if not exists vector with schema extensions;
-- Kør i Supabase: SQL Editor → New query → indsæt hele filen → Run.

-- Én række pr. kildedokument. ejer = null betyder fælles kilde (BR18).
create table public.viden_kilder (
  id uuid primary key default gen_random_uuid(),
  ejer uuid default auth.uid() references auth.users on delete cascade,
  type text not null check (type in ('eget', 'br18')),
  kategori text,                       -- fx 'Eurocode / norm', 'Tidligere sag', 'Notat' (eget materiale)
  norm text not null,                  -- kildens navn i henvisninger, fx 'DS/EN 1993-1-1' eller 'BR18 15 Konstruktioner'
  titel text,
  sti text,                            -- filen i bucket 'viden' (eget materiale)
  url text,                            -- siden på bygningsreglementet.dk (BR18)
  pdf_url text,                        -- PDF'en, der er indekseret (BR18). Ny adresse = nyt indhold.
  sider integer,
  status text not null default 'venter' check (status in ('venter', 'indekserer', 'klar', 'fejl')),
  fejl text,
  indekseret timestamptz,
  oprettet timestamptz not null default now()
);
create index on public.viden_kilder (ejer, type);

-- Status for fælles kilder, fx hvilken BR18-version der er hentet og hvornår.
create table public.viden_status (
  noegle text primary key,
  vaerdi jsonb not null,
  opdateret timestamptz not null default now()
);
alter table public.viden_status enable row level security;
grant select on public.viden_status to authenticated;
create policy "alle læser status" on public.viden_status for select to authenticated using (true);
grant select, insert, update, delete on public.viden_status to service_role;

create table public.viden_afsnit (
  id bigint generated always as identity primary key,
  kilde_id uuid not null references public.viden_kilder on delete cascade,
  ejer uuid,                           -- kopieret fra kilden, så søgningen kan filtrere uden join
  type text not null,
  norm text not null,
  afsnit text,                         -- fx '6.3.2.1', 'Annex B', '§ 344'
  afsnit_titel text,
  side integer,                        -- PDF-side (1 = første side i filen); null for Word og tekst
  side_label text,                     -- sidetal som trykt i dokumentet, hvis PDF'en har det
  tekst text not null,
  embedding extensions.vector(1024),   -- Voyage (voyage-4), beregnet af tekst med kilde og afsnit foran
  tsv tsvector generated always as (
    setweight(to_tsvector('simple', coalesce(afsnit, '') || ' ' || coalesce(afsnit_titel, '')), 'A') ||
    to_tsvector('english', tekst) || to_tsvector('danish', tekst)
  ) stored
);
create index on public.viden_afsnit using gin (tsv);
create index on public.viden_afsnit (kilde_id, side);
create index on public.viden_afsnit (ejer, type, norm);
create index on public.viden_afsnit using hnsw (embedding extensions.vector_cosine_ops);

alter table public.viden_kilder enable row level security;
alter table public.viden_afsnit enable row level security;
grant select, insert, update, delete on public.viden_kilder to authenticated;
grant select on public.viden_afsnit to authenticated;
create policy "egne og fælles kilder" on public.viden_kilder for select to authenticated using (ejer = auth.uid() or ejer is null);
create policy "egne kilder ændres" on public.viden_kilder for all to authenticated using (ejer = auth.uid()) with check (ejer = auth.uid());
create policy "egne og fælles afsnit" on public.viden_afsnit for select to authenticated using (ejer = auth.uid() or ejer is null);
grant select, insert, update, delete on public.viden_kilder, public.viden_afsnit to service_role;

-- Hybrid søgning: ordsøgning (engelsk + dansk stammer, afsnitsnummer og titel vægtet højest) og semantisk søgning
-- (cosinus-afstand mellem embeddings) lægges sammen med Reciprocal Rank Fusion. Uden p_embedding bruges kun ordsøgningen.
create or replace function public.soeg_viden(p_ejer uuid, p_soeg text, p_type text default null, p_norm text default null,
  p_antal int default 8, p_embedding extensions.vector(1024) default null, p_kategori text default null)
returns table (kilde_id uuid, norm text, kategori text, afsnit text, afsnit_titel text, side integer, side_label text, url text, uddrag text, rang real)
language sql stable set search_path = public, extensions as $$
  with q as (
    select alle, replace(alle::text, ' & ', ' | ')::tsquery as nogle
    from (select websearch_to_tsquery('english', p_soeg) || websearch_to_tsquery('danish', p_soeg) || websearch_to_tsquery('simple', p_soeg) as alle) x
  ),
  kandidater as (
    select a.* from public.viden_afsnit a join public.viden_kilder k on k.id = a.kilde_id
    where (a.ejer = p_ejer or a.ejer is null)
      and (p_type is null or a.type = p_type)
      and (p_norm is null or a.norm ilike '%' || p_norm || '%')
      and (p_kategori is null or k.kategori ilike '%' || p_kategori || '%')
  ),
  ord as (
    select a.id, row_number() over (order by (ts_rank_cd(a.tsv, q.nogle) + case when a.tsv @@ q.alle then 1 else 0 end) desc) as nr
    from kandidater a, q
    where a.tsv @@ q.nogle and (a.tsv @@ q.alle or ts_rank_cd(a.tsv, q.nogle) > 0)  -- "-ord" alene må ikke matche alt
    order by nr limit 60
  ),
  betydning as (
    select a.id, row_number() over (order by a.embedding <=> p_embedding) as nr
    from kandidater a
    where p_embedding is not null and a.embedding is not null
    order by a.embedding <=> p_embedding limit 60
  ),
  samlet as (
    select id, sum(1.0 / (60 + nr)) as rrf from (select * from ord union all select * from betydning) x group by id
  )
  select a.kilde_id, a.norm, k.kategori, a.afsnit, a.afsnit_titel, a.side, a.side_label, k.url,
    case when a.tsv @@ (select nogle from q)
      then ts_headline('simple', a.tekst, replace(websearch_to_tsquery('simple', p_soeg)::text, ' & ', ' | ')::tsquery,
        'MaxWords=60, MinWords=25, MaxFragments=2, StartSel=«, StopSel=»')
      else left(a.tekst, 400) end as uddrag,
    s.rrf::real as rang
  from samlet s join public.viden_afsnit a on a.id = s.id join public.viden_kilder k on k.id = a.kilde_id
  order by s.rrf desc
  limit least(greatest(p_antal, 1), 25);
$$;

-- Gemmer embeddings for afsnit, der mangler dem (fx indekseret før der var en API-nøgle).
create or replace function public.saet_embeddings(p_ids bigint[], p_vektorer text[])
returns void language sql set search_path = public, extensions as $$
  update public.viden_afsnit a set embedding = v.vektor::extensions.vector(1024)
  from unnest(p_ids, p_vektorer) as v(id, vektor) where a.id = v.id;
$$;
grant execute on function public.saet_embeddings to service_role;
grant execute on function public.soeg_viden to service_role;

-- PDF'erne ligger privat: <ejer>/<fil>.pdf. Licenserede normer deles aldrig med andre.
insert into storage.buckets (id, name, public) values ('viden', 'viden', false) on conflict (id) do nothing;
create policy "egne vidensfiler" on storage.objects for all to authenticated
  using (bucket_id = 'viden' and (storage.foldername(name))[1] = auth.uid()::text)
  with check (bucket_id = 'viden' and (storage.foldername(name))[1] = auth.uid()::text);
