-- Hastighed: indeks til sagslisten og RLS-regler, der kun slår brugeren op én gang pr. forespørgsel.
-- Kør i Supabase: SQL Editor → New query → indsæt hele filen → Run. Kan køres flere gange.

-- Sagslisten: "mine sager, nyeste først" læses direkte fra indekset.
create index if not exists sager_ejer_opdateret_idx on public.sager (ejer, opdateret desc);

-- (select auth.uid()) beregnes én gang pr. forespørgsel i stedet for én gang pr. række (Supabase' anbefaling).
drop policy if exists "egne sager" on public.sager;
create policy "egne sager" on public.sager
  for all to authenticated
  using (ejer = (select auth.uid()))
  with check (ejer = (select auth.uid()));

drop policy if exists "versioner på egne sager" on public.dokumentversioner;
create policy "versioner på egne sager" on public.dokumentversioner
  for all to authenticated
  using (exists (select 1 from public.sager s where s.id = sag_id and s.ejer = (select auth.uid())))
  with check (exists (select 1 from public.sager s where s.id = sag_id and s.ejer = (select auth.uid())));
