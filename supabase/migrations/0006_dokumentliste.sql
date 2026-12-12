-- A0 Dokumentfortegnelse som levende, redigerbar liste pr. sag.
-- Rækker med en Structly-kode (A1.1, B1.1 …) får dato, revision og udsendt automatisk fra dokumentversioner.
-- Øvrige rækker (A0, eksterne beregninger, tegninger fra andre, notater) redigeres manuelt og får revisionshistorik her.
-- Kør i Supabase: SQL Editor → New query → indsæt hele filen → Run.

create table public.dokumentliste (
  sag_id uuid primary key references public.sager on delete cascade,
  -- Firmaforkortelser til kolonnen "Firma" og noten nederst i A0. Den første er standard for nye rækker.
  firmaer jsonb not null default '[{"kort": "AFM RI", "navn": "AFM Rådgivende Ingeniører A/S"}]',
  opdateret timestamptz not null default now()
);

create table public.dokumentliste_poster (
  id uuid primary key default gen_random_uuid(),
  sag_id uuid not null references public.sager on delete cascade,
  nr double precision not null,                       -- rækkefølge i listen
  type text not null default 'dokument' check (type in ('overskrift', 'dokument')),
  kode text,                                          -- Structly-dokument eller 'A0'; null = eksternt/manuelt dokument
  afsnitsnr text not null default '',
  titel text not null default '',
  -- null = automatisk (fra sagens stamdata eller dokumentets revisioner). En værdi overstyrer.
  firma text,
  udarbejdet_af text,
  kontrolleret_af text,
  godkendt_af text,
  dato date,
  revision text,
  revisionsdato date,
  udsendt boolean,
  paakraevet boolean not null default true,           -- false = "ikke relevant for sagen"; springes over i tjek for mangler
  note text,
  oprettet timestamptz not null default now()
);
create index on public.dokumentliste_poster (sag_id, nr);

-- Revisioner af manuelle rækker (A0 selv og eksterne dokumenter). Structly-dokumenternes historik ligger i dokumentversioner.
create table public.dokumentliste_historik (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.dokumentliste_poster on delete cascade,
  sag_id uuid not null references public.sager on delete cascade,
  revision text not null,
  dato date not null default current_date,
  note text,
  oprettet timestamptz not null default now()
);
create index on public.dokumentliste_historik (post_id, oprettet);

alter table public.dokumentliste enable row level security;
alter table public.dokumentliste_poster enable row level security;
alter table public.dokumentliste_historik enable row level security;
grant select, insert, update, delete on public.dokumentliste, public.dokumentliste_poster, public.dokumentliste_historik to authenticated;
grant select, insert, update, delete on public.dokumentliste, public.dokumentliste_poster, public.dokumentliste_historik to service_role;

create policy "dokumentliste på egne sager" on public.dokumentliste for all to authenticated
  using (exists (select 1 from public.sager s where s.id = sag_id and s.ejer = auth.uid()))
  with check (exists (select 1 from public.sager s where s.id = sag_id and s.ejer = auth.uid()));
create policy "poster på egne sager" on public.dokumentliste_poster for all to authenticated
  using (exists (select 1 from public.sager s where s.id = sag_id and s.ejer = auth.uid()))
  with check (exists (select 1 from public.sager s where s.id = sag_id and s.ejer = auth.uid()));
create policy "historik på egne sager" on public.dokumentliste_historik for all to authenticated
  using (exists (select 1 from public.sager s where s.id = sag_id and s.ejer = auth.uid()))
  with check (exists (select 1 from public.sager s where s.id = sag_id and s.ejer = auth.uid()));
