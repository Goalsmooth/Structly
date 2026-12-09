-- Revisioner, AI-udkast og adgangsnøgler til AI-agenten (MCP).

alter table public.dokumentversioner
  add column revision text,            -- null = arbejdsversion; '-' = første udgivelse; derefter A, B, C ...
  add column revisionsdato date,
  add column kilde text not null default 'bruger' check (kilde in ('bruger', 'ai')),
  add column note text;

-- Agentnøgler: kun en hash gemmes. Selve nøglen vises én gang for brugeren.
create table public.agentnoegler (
  id uuid primary key default gen_random_uuid(),
  ejer uuid not null default auth.uid() references auth.users on delete cascade,
  navn text not null,
  hash text not null unique,
  oprettet timestamptz not null default now(),
  sidst_brugt timestamptz
);
alter table public.agentnoegler enable row level security;
grant select, insert, delete on public.agentnoegler to authenticated;
create policy "egne nøgler" on public.agentnoegler for all to authenticated
  using (ejer = auth.uid()) with check (ejer = auth.uid());

-- AI-agentens server-API (service role) skal kunne læse og skrive. Den filtrerer selv på ejer.
grant select, insert, update, delete on public.sager, public.dokumentversioner, public.agentnoegler to service_role;
