-- Henvendelser fra kontaktformularen på den offentlige side (/pris).
-- Kun tilføjelser (ingen DROP), så filen kan køres flere gange.
-- Kør i Supabase: SQL Editor → New query → indsæt hele filen → Run.
--
-- Adgang: formularen skriver med service role fra serveren (src/app/(offentlig)/pris/actions.ts).
-- RLS er slået til uden regler, så hverken anon eller loggede brugere kan læse eller skrive direkte.
create table if not exists public.henvendelser (
  id uuid primary key default gen_random_uuid(),
  navn text not null,
  email text not null,
  firma text,
  telefon text,
  emne text not null default 'proeve' check (emne in ('proeve', 'firmaaftale', 'spoergsmaal')),
  besked text,
  oprettet timestamptz not null default now()
);
alter table public.henvendelser enable row level security;
