-- Structly fase 1: sager og dokumentversioner. Hver bruger ser kun sine egne sager.
-- Kør i Supabase: SQL Editor → New query → indsæt hele filen → Run.

create table public.sager (
  id uuid primary key default gen_random_uuid(),
  ejer uuid not null default auth.uid() references auth.users on delete cascade,
  navn text not null,
  sagsnummer text,
  adresse text,
  matrikel text,
  dato date not null default current_date,
  anvendelse smallint,
  spaendvidde numeric,
  hoejde_over numeric,
  hoejde_under numeric,
  etager smallint,
  kompleksitet text check (kompleksitet in ('simpel', 'kompleks')),
  cc text check (cc in ('CC1', 'CC2', 'CC3', 'CC3+')),
  kk text check (kk in ('KK1', 'KK2', 'KK3', 'KK4')),
  exc text check (exc in ('EXC1', 'EXC2', 'EXC3')),
  udfoert_af text,
  kontrolleret_af text,
  godkendt_af text,
  certificeret text,
  certificeret_virksomhed text,
  oprettet timestamptz not null default now(),
  opdateret timestamptz not null default now()
);

create table public.dokumentversioner (
  id uuid primary key default gen_random_uuid(),
  sag_id uuid not null references public.sager on delete cascade,
  kode text not null,
  version integer not null,
  sti text not null,
  oprettet_af uuid not null default auth.uid() references auth.users,
  oprettet timestamptz not null default now(),
  unique (sag_id, kode, version)
);

create index on public.dokumentversioner (sag_id, kode, version desc);

alter table public.sager enable row level security;
alter table public.dokumentversioner enable row level security;

grant select, insert, update, delete on public.sager to authenticated;
grant select, insert on public.dokumentversioner to authenticated;

create policy "egne sager" on public.sager
  for all to authenticated
  using (ejer = auth.uid())
  with check (ejer = auth.uid());

create policy "versioner på egne sager" on public.dokumentversioner
  for all to authenticated
  using (exists (select 1 from public.sager s where s.id = sag_id and s.ejer = auth.uid()))
  with check (exists (select 1 from public.sager s where s.id = sag_id and s.ejer = auth.uid()));

-- Låste versioner: en gemt version kan ikke ændres eller slettes, kun afløses af en ny.
-- (Ingen update/delete-grant på dokumentversioner.)

create function public.saet_opdateret() returns trigger language plpgsql as $$
begin new.opdateret = now(); return new; end $$;

create trigger sager_opdateret before update on public.sager
  for each row execute function public.saet_opdateret();

-- Fil-lager: privat bucket. Stien starter med sagens id: <sag_id>/<kode>/v<n>.docx
insert into storage.buckets (id, name, public) values ('dokumenter', 'dokumenter', false);

create policy "læs egne dokumenter" on storage.objects
  for select to authenticated
  using (bucket_id = 'dokumenter' and exists (
    select 1 from public.sager s where s.id::text = (storage.foldername(name))[1] and s.ejer = auth.uid()));

create policy "gem egne dokumenter" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'dokumenter' and exists (
    select 1 from public.sager s where s.id::text = (storage.foldername(name))[1] and s.ejer = auth.uid()));
