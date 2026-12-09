-- Egne filer i sagens mapper: <sag_id>/mapper/<mappe>/<fil>. Brugeren må slette sine uploadede filer (ikke dokumentversioner).
create policy "slet egne uploadede filer" on storage.objects
  for delete to authenticated
  using (bucket_id = 'dokumenter' and (storage.foldername(name))[2] = 'mapper' and exists (
    select 1 from public.sager s where s.id::text = (storage.foldername(name))[1] and s.ejer = auth.uid()));

-- Upload med samme navn erstatter filen (upsert kræver update-ret).
create policy "erstat egne uploadede filer" on storage.objects
  for update to authenticated
  using (bucket_id = 'dokumenter' and (storage.foldername(name))[2] = 'mapper' and exists (
    select 1 from public.sager s where s.id::text = (storage.foldername(name))[1] and s.ejer = auth.uid()));
