-- Kontrolforløb efter SBi-anvisning 271: roller pr. sag, uafhængig kontrol i runder, kontrolkommentarer og notifikationer.
-- Kun tilføjelser (ingen DROP), så filen kan køres flere gange.
-- Kør i Supabase: SQL Editor → New query → indsæt hele filen → Run.
--
-- Adgang: kontrolsiderne læser og skriver med service role efter et rolletjek i appen (src/lib/kontrol.ts).
-- Udførende medlemmer får samme adgang til sagens dokumenter som ejeren via ekstra RLS-regler nedenfor.
-- Kontrollanten får ingen adgang til arbejdsversioner, kun til de låste kontroludgaver (PDF), som appen udleverer.

-- Medlemmer af en sag. Ejeren (sager.ejer) er altid udførende og står ikke her.
create table if not exists public.sag_medlemmer (
  id uuid primary key default gen_random_uuid(),
  sag_id uuid not null references public.sager on delete cascade,
  bruger uuid references auth.users on delete cascade,      -- null = inviteret, men har endnu ikke en konto
  email text not null,
  navn text,
  rolle text not null check (rolle in ('udfoerende', 'kontrollant')),
  inviteret_af uuid references auth.users on delete set null,
  oprettet timestamptz not null default now(),
  unique (sag_id, email)
);
create index if not exists sag_medlemmer_bruger_idx on public.sag_medlemmer (bruger);
create index if not exists sag_medlemmer_email_idx on public.sag_medlemmer (lower(email));

-- Et kontrolforløb (kontrolrapport 01, 02 …). status viser, hvis tur det er.
create table if not exists public.kontroller (
  id uuid primary key default gen_random_uuid(),
  sag_id uuid not null references public.sager on delete cascade,
  nr integer not null default 1,
  fase text not null default 'Projektering',
  status text not null default 'til_kontrol' check (status in ('til_kontrol', 'rettelser', 'godkendt')),
  runde integer not null default 1,
  kontrollant uuid references auth.users on delete set null,
  startet timestamptz not null default now(),
  godkendt timestamptz,
  godkendt_navn text,
  opdateret timestamptz not null default now(),
  unique (sag_id, nr)
);

-- Dokumenter i kontrollen. pdf_sti er den låste kontroludgave; forrige_pdf_sti bruges til at vise ændringer.
create table if not exists public.kontrol_dokumenter (
  id uuid primary key default gen_random_uuid(),
  kontrol_id uuid not null references public.kontroller on delete cascade,
  sag_id uuid not null references public.sager on delete cascade,
  kode text,                         -- Structly-dokument (A1.1 …) eller null for en uploadet fil
  fil text,                          -- uploadet fil: "<mappe>/<filnavn>"
  navn text not null,
  version integer,                   -- dokumentversion, der er låst til kontrol
  kilde_aendret timestamptz,         -- uploadet fil: ændringstidspunkt ved låsning
  runde integer not null default 1,  -- runden, hvor den nuværende udgave blev sendt
  pdf_sti text not null,
  forrige_pdf_sti text,
  set_status text not null default 'ny' check (set_status in ('ny', 'i_gang', 'faerdig')),
  oprettet timestamptz not null default now(),
  opdateret timestamptz not null default now()
);
create index if not exists kontrol_dokumenter_kontrol_idx on public.kontrol_dokumenter (kontrol_id);

-- Kontrollantens kommentarer. nr er ID'et i kontrolskemaet (fx A.201).
create table if not exists public.kontrol_kommentarer (
  id uuid primary key default gen_random_uuid(),
  kontrol_id uuid not null references public.kontroller on delete cascade,
  dokument_id uuid references public.kontrol_dokumenter on delete cascade,  -- null = generel kommentar
  sag_id uuid not null references public.sager on delete cascade,
  nr text not null,
  runde integer not null,
  afsnit text,
  side integer,
  citat text,
  markering jsonb,                   -- [{x,y,b,h}] i brøkdele af siden
  alvorlighed text not null default 'skal' check (alvorlighed in ('skal', 'boer', 'spoergsmaal')),
  tekst text not null,
  status text not null default 'aaben' check (status in ('aaben', 'besvaret', 'lukket')),
  ai_forslag text,
  oprettet_af uuid references auth.users on delete set null,
  oprettet timestamptz not null default now(),
  opdateret timestamptz not null default now()
);
create index if not exists kontrol_kommentarer_kontrol_idx on public.kontrol_kommentarer (kontrol_id);

-- Tråden under hver kommentar: svar, rettet, ikke enig, genåbnet, lukket.
create table if not exists public.kontrol_indlaeg (
  id uuid primary key default gen_random_uuid(),
  kommentar_id uuid not null references public.kontrol_kommentarer on delete cascade,
  sag_id uuid not null references public.sager on delete cascade,
  forfatter uuid references auth.users on delete set null,
  forfatter_navn text,
  rolle text not null check (rolle in ('udfoerende', 'kontrollant')),
  type text not null check (type in ('rettet', 'uenig', 'svar', 'genaabnet', 'lukket')),
  tekst text,
  runde integer not null,
  oprettet timestamptz not null default now()
);
create index if not exists kontrol_indlaeg_kommentar_idx on public.kontrol_indlaeg (kommentar_id, oprettet);

-- Notifikationer i platformen (klokken og "Til mig").
create table if not exists public.notifikationer (
  id uuid primary key default gen_random_uuid(),
  modtager uuid not null references auth.users on delete cascade,
  sag_id uuid references public.sager on delete cascade,
  titel text not null,
  tekst text,
  link text not null,
  laest timestamptz,
  oprettet timestamptz not null default now()
);
create index if not exists notifikationer_modtager_idx on public.notifikationer (modtager, oprettet desc);

alter table public.sag_medlemmer enable row level security;
alter table public.kontroller enable row level security;
alter table public.kontrol_dokumenter enable row level security;
alter table public.kontrol_kommentarer enable row level security;
alter table public.kontrol_indlaeg enable row level security;
alter table public.notifikationer enable row level security;
grant select, insert, update, delete on public.sag_medlemmer, public.kontroller, public.kontrol_dokumenter,
  public.kontrol_kommentarer, public.kontrol_indlaeg, public.notifikationer to service_role;

-- Brugeren må læse og markere egne notifikationer som læst (direkte fra browseren).
grant select, update (laest) on public.notifikationer to authenticated;
do $$ begin
  create policy "egne notifikationer" on public.notifikationer for all to authenticated
    using (modtager = (select auth.uid())) with check (modtager = (select auth.uid()));
exception when duplicate_object then null; end $$;

-- Rolletjek uden RLS-rekursion (security definer læser sag_medlemmer direkte).
-- Sagens id tages som tekst, så også stier som "_editor/…" i storage kan tjekkes uden fejl.
create or replace function public.har_rolle(p_sag text, p_rolle text)
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.sag_medlemmer m
    where m.bruger = (select auth.uid()) and m.sag_id::text = p_sag and m.rolle = p_rolle)
$$;
revoke execute on function public.har_rolle(text, text) from public, anon;
grant execute on function public.har_rolle(text, text) to authenticated;

-- Bruger-id ud fra email, så en invitation kan kobles til en eksisterende konto. Kun til serveren.
create or replace function public.bruger_for_email(p_email text)
returns uuid language sql stable security definer set search_path = ''
as $$ select id from auth.users where lower(email) = lower(p_email) limit 1 $$;
revoke execute on function public.bruger_for_email(text) from public, anon, authenticated;
grant execute on function public.bruger_for_email(text) to service_role;

-- Ekstra RLS-regler: udførende medlemmer arbejder i sagen som ejeren; kontrollanten kan se sagen i sin liste.
do $$ begin
  create policy "medlemmer ser sagen" on public.sager for select to authenticated
    using (public.har_rolle(id::text, 'udfoerende') or public.har_rolle(id::text, 'kontrollant'));
exception when duplicate_object then null; end $$;
do $$ begin
  create policy "udførende retter sagen" on public.sager for update to authenticated
    using (public.har_rolle(id::text, 'udfoerende')) with check (public.har_rolle(id::text, 'udfoerende'));
exception when duplicate_object then null; end $$;
do $$ begin
  create policy "udførende arbejder i versioner" on public.dokumentversioner for all to authenticated
    using (public.har_rolle(sag_id::text, 'udfoerende')) with check (public.har_rolle(sag_id::text, 'udfoerende'));
exception when duplicate_object then null; end $$;
do $$ begin
  create policy "udførende: dokumentliste" on public.dokumentliste for all to authenticated
    using (public.har_rolle(sag_id::text, 'udfoerende')) with check (public.har_rolle(sag_id::text, 'udfoerende'));
exception when duplicate_object then null; end $$;
do $$ begin
  create policy "udførende: dokumentliste_poster" on public.dokumentliste_poster for all to authenticated
    using (public.har_rolle(sag_id::text, 'udfoerende')) with check (public.har_rolle(sag_id::text, 'udfoerende'));
exception when duplicate_object then null; end $$;
do $$ begin
  create policy "udførende: dokumentliste_historik" on public.dokumentliste_historik for all to authenticated
    using (public.har_rolle(sag_id::text, 'udfoerende')) with check (public.har_rolle(sag_id::text, 'udfoerende'));
exception when duplicate_object then null; end $$;
do $$ begin
  create policy "udførende læser filer" on storage.objects for select to authenticated
    using (bucket_id = 'dokumenter' and public.har_rolle((storage.foldername(name))[1], 'udfoerende'));
exception when duplicate_object then null; end $$;
do $$ begin
  create policy "udførende gemmer filer" on storage.objects for insert to authenticated
    with check (bucket_id = 'dokumenter' and public.har_rolle((storage.foldername(name))[1], 'udfoerende'));
exception when duplicate_object then null; end $$;
do $$ begin
  create policy "udførende erstatter filer" on storage.objects for update to authenticated
    using (bucket_id = 'dokumenter' and (storage.foldername(name))[2] = 'mapper'
      and public.har_rolle((storage.foldername(name))[1], 'udfoerende'));
exception when duplicate_object then null; end $$;
do $$ begin
  create policy "udførende sletter uploadede filer" on storage.objects for delete to authenticated
    using (bucket_id = 'dokumenter' and (storage.foldername(name))[2] = 'mapper'
      and public.har_rolle((storage.foldername(name))[1], 'udfoerende'));
exception when duplicate_object then null; end $$;
