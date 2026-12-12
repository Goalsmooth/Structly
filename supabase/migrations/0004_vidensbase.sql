-- Vidensbase til AI-agenten: egne Eurocode-PDF'er (private pr. bruger) og BR18 fra bygningsreglementet.dk (fælles).
-- Teksten deles op i afsnit med norm, afsnitsnummer og side, så agenten kan henvise præcist.
-- Kør i Supabase: SQL Editor → New query → indsæt hele filen → Run.

-- Én række pr. kildedokument. ejer = null betyder fælles kilde (BR18).
create table public.viden_kilder (
  id uuid primary key default gen_random_uuid(),
  ejer uuid default auth.uid() references auth.users on delete cascade,
  type text not null check (type in ('eurocode', 'br18')),
  norm text not null,                  -- fx 'DS/EN 1993-1-1' eller 'BR18 kap. 15 Konstruktioner'
  titel text,
  sti text,                            -- PDF i bucket 'viden' (Eurocode)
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
  side integer not null,               -- PDF-side (1 = første side i filen)
  side_label text,                     -- sidetal som trykt i dokumentet, hvis PDF'en har det
  tekst text not null,
  tsv tsvector generated always as (
    setweight(to_tsvector('simple', coalesce(afsnit, '') || ' ' || coalesce(afsnit_titel, '')), 'A') ||
    to_tsvector('english', tekst) || to_tsvector('danish', tekst)
  ) stored
);
create index on public.viden_afsnit using gin (tsv);
create index on public.viden_afsnit (kilde_id, side);
create index on public.viden_afsnit (ejer, type, norm);

alter table public.viden_kilder enable row level security;
alter table public.viden_afsnit enable row level security;
grant select, insert, update, delete on public.viden_kilder to authenticated;
grant select on public.viden_afsnit to authenticated;
create policy "egne og fælles kilder" on public.viden_kilder for select to authenticated using (ejer = auth.uid() or ejer is null);
create policy "egne kilder ændres" on public.viden_kilder for all to authenticated using (ejer = auth.uid()) with check (ejer = auth.uid());
create policy "egne og fælles afsnit" on public.viden_afsnit for select to authenticated using (ejer = auth.uid() or ejer is null);
grant select, insert, update, delete on public.viden_kilder, public.viden_afsnit to service_role;

-- Søgning: fritekst på engelsk og dansk (stammer). Afsnit med alle ord rangeres først, derefter afsnit med nogle af ordene.
-- Afsnitsnummer og titel vægtes højest.
create or replace function public.soeg_viden(p_ejer uuid, p_soeg text, p_type text default null, p_norm text default null, p_antal int default 8)
returns table (kilde_id uuid, norm text, afsnit text, afsnit_titel text, side integer, side_label text, url text, uddrag text, rang real)
language sql stable as $$
  with q as (
    select alle, replace(alle::text, ' & ', ' | ')::tsquery as nogle
    from (select websearch_to_tsquery('english', p_soeg) || websearch_to_tsquery('danish', p_soeg) || websearch_to_tsquery('simple', p_soeg) as alle) x
  )
  select a.kilde_id, a.norm, a.afsnit, a.afsnit_titel, a.side, a.side_label, k.url,
    ts_headline('simple', a.tekst, replace(websearch_to_tsquery('simple', p_soeg)::text, ' & ', ' | ')::tsquery,
      'MaxWords=60, MinWords=25, MaxFragments=2, StartSel=«, StopSel=»') as uddrag,
    (ts_rank_cd(a.tsv, q.nogle) + case when a.tsv @@ q.alle then 1 else 0 end)::real as rang
  from public.viden_afsnit a join public.viden_kilder k on k.id = a.kilde_id, q
  where (a.ejer = p_ejer or a.ejer is null)
    and (p_type is null or a.type = p_type)
    and (p_norm is null or a.norm ilike '%' || p_norm || '%')
    and a.tsv @@ q.nogle
    and (a.tsv @@ q.alle or ts_rank_cd(a.tsv, q.nogle) > 0)  -- "-ord" alene må ikke matche alt
  order by rang desc
  limit least(greatest(p_antal, 1), 25);
$$;
grant execute on function public.soeg_viden to service_role;

-- PDF'erne ligger privat: <ejer>/<fil>.pdf. Licenserede normer deles aldrig med andre.
insert into storage.buckets (id, name, public) values ('viden', 'viden', false) on conflict (id) do nothing;
create policy "egne vidensfiler" on storage.objects for all to authenticated
  using (bucket_id = 'viden' and (storage.foldername(name))[1] = auth.uid()::text)
  with check (bucket_id = 'viden' and (storage.foldername(name))[1] = auth.uid()::text);
