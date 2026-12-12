-- Sikkerhed: luk for kald udefra af Supabase' interne event trigger-funktion, og lås search_path i saet_opdateret.
-- Kør i Supabase: SQL Editor → New query → indsæt hele filen → Run. Kan køres flere gange.
revoke execute on function public.rls_auto_enable() from public, anon, authenticated;
alter function public.saet_opdateret() set search_path = '';
