-- Sagens uploadede filer i ét kald i stedet for ét storage-kald pr. mappe (ca. 15).
-- security invoker: RLS på storage.objects gælder, så brugeren kun ser filer i egne sager.
-- Kør i Supabase: SQL Editor → New query → indsæt hele filen → Run. Kan køres flere gange.
create or replace function public.sagsfiler(p_sag uuid)
returns table (name text, stoerrelse bigint, aendret timestamptz)
language sql stable security invoker set search_path = ''
as $$
  select o.name, coalesce((o.metadata->>'size')::bigint, 0), coalesce(o.updated_at, o.created_at)
  from storage.objects o
  where o.bucket_id = 'dokumenter' and o.name like p_sag::text || '/mapper/%'
$$;

grant execute on function public.sagsfiler(uuid) to authenticated;
