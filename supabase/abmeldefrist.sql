-- Abmeldefrist: Abmelden nur bis Dienstag 23:59 Uhr der Programmwoche.
-- Einmal im Supabase SQL Editor ausführen (bestehende Datenbank). Gleiche Regeln stehen in schema.sql.

create or replace function public.abmeldeschluss(p_datum date)
returns date
language sql immutable set search_path = ''
as $$ select least(p_datum, (date_trunc('week', p_datum::timestamp)::date + 1)); $$;

revoke all on function public.abmeldeschluss(date) from public, anon;
grant execute on function public.abmeldeschluss(date) to authenticated;

drop policy if exists abmeldungen_anlegen on public.abmeldungen;
create policy abmeldungen_anlegen on public.abmeldungen for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and exists (select 1 from public.programme p
                where p.id = programm_id
                  and (select public.heute_ch()) <= public.abmeldeschluss(p.datum))
  );

drop policy if exists abmeldungen_aendern on public.abmeldungen;
create policy abmeldungen_aendern on public.abmeldungen for update to authenticated
  using (
    user_id = (select auth.uid())
    and exists (select 1 from public.programme p
                where p.id = programm_id
                  and (select public.heute_ch()) <= public.abmeldeschluss(p.datum))
  )
  with check (user_id = (select auth.uid()));
