-- Firma med firmaprofil: navn, adresse, logo, farve og eget brevpapir (Word), som lægges på alle firmaets dokumenter.
-- Hver bruger får automatisk sit eget firma første gang (src/lib/firma.ts). Senere kan kolleger inviteres ind i firmaet.
-- Kun tilføjelser (ingen DROP), så filen kan køres flere gange.
-- Kør i Supabase: SQL Editor → New query → indsæt hele filen → Run.
--
-- Adgang: appen læser og skriver med service role fra serveren og tjekker selv medlemskab.
-- Medlemmer må desuden læse deres eget firma direkte. Filerne ligger i den private bucket 'firma' under <firma-id>/.

create table if not exists public.firmaer (
  id uuid primary key default gen_random_uuid(),
  navn text not null default '',
  kort text not null default '',          -- forkortelse, fx i A0's firmakolonne
  adresse text not null default '',
  postby text not null default '',        -- postnummer og by
  telefon text not null default '',
  email text not null default '',
  web text not null default '',
  farve text,                             -- hex uden #, fx 1F3A5F. Tom = standardfarven
  logo_sti text,                          -- PNG i bucket 'firma'
  brevpapir_sti text,                     -- DOCX i bucket 'firma'
  brevpapir_navn text,
  oprettet timestamptz not null default now(),
  opdateret timestamptz not null default now()
);

create table if not exists public.firma_medlemmer (
  firma_id uuid not null references public.firmaer on delete cascade,
  bruger uuid not null references auth.users on delete cascade,
  rolle text not null default 'admin' check (rolle in ('admin', 'medlem')),
  oprettet timestamptz not null default now(),
  primary key (firma_id, bruger)
);
create index if not exists firma_medlemmer_bruger on public.firma_medlemmer (bruger);

alter table public.firmaer enable row level security;
alter table public.firma_medlemmer enable row level security;

do $$ begin
  create policy "medlemmer læser eget firma" on public.firmaer for select to authenticated
    using (exists (select 1 from public.firma_medlemmer m where m.firma_id = firmaer.id and m.bruger = auth.uid()));
exception when duplicate_object then null; end $$;
do $$ begin
  create policy "eget medlemskab" on public.firma_medlemmer for select to authenticated using (bruger = auth.uid());
exception when duplicate_object then null; end $$;

insert into storage.buckets (id, name, public) values ('firma', 'firma', false) on conflict (id) do nothing;

-- Nye dokumentlister får firmaet fra firmaprofilen i stedet for et fast firma.
alter table public.dokumentliste alter column firmaer set default '[]'::jsonb;
