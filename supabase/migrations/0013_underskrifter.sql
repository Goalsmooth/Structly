-- Digital underskrift (trin 1): en underskrift af en udgivet revision med genindtastet adgangskode,
-- SHA-256 af den underskrevne PDF og en kontrolkode, som alle kan tjekke på /verificer.
-- Kun tilføjelser (ingen DROP), så filen kan køres flere gange.
--
-- Sporbarhed: en underskrift kan aldrig ændres eller slettes (trigger nedenfor). Slettes sagen eller brugeren,
-- bliver underskriften stående med navn, dokument og fingeraftryk, så den stadig kan verificeres.
-- Adgang: kun serveren (service role) læser og skriver, efter rolletjek i src/lib/underskrift.ts.

create table if not exists public.underskrifter (
  id uuid primary key default gen_random_uuid(),
  sag_id uuid references public.sager on delete set null,
  sag_navn text not null,
  sagsnummer text,
  kode text not null,                 -- dokumentet, fx A1.1 eller B3.1.1.1
  dokument_navn text not null,
  version integer not null,           -- den udgivne version (dokumentversioner.version)
  revision text not null,             -- '-', A, B …
  verifikation text not null,         -- kontrolkode, fælles for alle underskrifter af samme version
  rolle text not null check (rolle in ('udfoerende', 'kontrollant')),
  bruger uuid references auth.users on delete set null,
  navn text not null,
  email text not null,
  metode text not null default 'adgangskode',
  sha256 text not null,               -- fingeraftryk af PDF'en, som den så ud lige efter denne underskrift
  pdf_sti text not null,
  ip text,
  browser text,
  oprettet timestamptz not null default now(),
  unique (verifikation, email)
);
create index if not exists underskrifter_sag_idx on public.underskrifter (sag_id, kode, version);
create index if not exists underskrifter_verifikation_idx on public.underskrifter (verifikation);
create index if not exists underskrifter_sha_idx on public.underskrifter (sha256);

alter table public.underskrifter enable row level security;
grant select, insert on public.underskrifter to service_role;

-- Underskrifter kan ikke ændres eller slettes. Eneste tilladte ændring er, at sag_id eller bruger
-- sættes til null, når sagen eller kontoen slettes.
create or replace function public.underskrifter_laast()
returns trigger language plpgsql set search_path = ''
as $$
begin
  if tg_op = 'UPDATE'
    and (new.id, new.sag_navn, new.sagsnummer, new.kode, new.dokument_navn, new.version, new.revision, new.verifikation,
         new.rolle, new.navn, new.email, new.metode, new.sha256, new.pdf_sti, new.ip, new.browser, new.oprettet)
      is not distinct from
        (old.id, old.sag_navn, old.sagsnummer, old.kode, old.dokument_navn, old.version, old.revision, old.verifikation,
         old.rolle, old.navn, old.email, old.metode, old.sha256, old.pdf_sti, old.ip, old.browser, old.oprettet)
    and (new.sag_id is null or new.sag_id is not distinct from old.sag_id)
    and (new.bruger is null or new.bruger is not distinct from old.bruger)
  then
    return new;
  end if;
  raise exception 'En underskrift kan ikke ændres eller slettes';
end $$;
revoke execute on function public.underskrifter_laast() from public, anon, authenticated;

create or replace trigger underskrifter_laast
  before update or delete on public.underskrifter
  for each row execute function public.underskrifter_laast();
