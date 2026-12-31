-- Kursübersicht im Leiterbereich: wer hat welchen Kurs.
-- Einmal im Supabase-Dashboard ausführen: SQL Editor → New query → einfügen → Run (nach schema.sql).
-- Das Skript kann gefahrlos mehrmals laufen. Die ausgeschriebenen Kurse stehen in js/kursangebot.js.
-- Personendaten (wer hat was besucht) gehören nur in die Datenbank, nie ins Repository.

create table if not exists public.leiter_kurse (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references public.profiles (id) on delete cascade,
  stufe       text not null check (stufe in ('gk', 'lt', 'glk', 'js_leiter', 'js_lager')),
  jahr        int check (jahr between 2000 and 2100),
  gueltig_bis date,                                                          -- nur J+S-Anerkennungen
  created_at  timestamptz not null default now(),
  unique (user_id, stufe)
);

alter table public.leiter_kurse enable row level security;
revoke all on public.leiter_kurse from anon, authenticated;
grant select, insert, update, delete on public.leiter_kurse to authenticated;

-- Lesen: die eigenen; AL und Gruppenleitung alle. Schreiben: nur die AL.
drop policy if exists leiter_kurse_lesen on public.leiter_kurse;
create policy leiter_kurse_lesen on public.leiter_kurse for select to authenticated
  using (user_id = (select auth.uid()) or (select public.ist_fuehrung()));

drop policy if exists leiter_kurse_anlegen on public.leiter_kurse;
create policy leiter_kurse_anlegen on public.leiter_kurse for insert to authenticated
  with check ((select public.ist_al()));

drop policy if exists leiter_kurse_aendern on public.leiter_kurse;
create policy leiter_kurse_aendern on public.leiter_kurse for update to authenticated
  using ((select public.ist_al())) with check ((select public.ist_al()));

drop policy if exists leiter_kurse_loeschen on public.leiter_kurse;
create policy leiter_kurse_loeschen on public.leiter_kurse for delete to authenticated
  using ((select public.ist_al()));
