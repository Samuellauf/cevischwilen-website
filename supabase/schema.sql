-- =====================================================================
-- Leiterbereich Cevi Schönholzerswilen-Wuppenau: Datenbank und Zugriffsregeln
--
-- Einmalig im Supabase-Dashboard ausführen: SQL Editor → New query →
-- ganzen Inhalt einfügen → Run. Mehrfaches Ausführen ist unschädlich.
--
-- Sicherheit: Jede Tabelle hat Row Level Security (RLS). Die Regeln unten
-- werden von der Datenbank erzwungen, nicht von der Webseite. Auch wer den
-- (öffentlichen) API-Schlüssel kennt, sieht nur, was die Regeln erlauben.
-- =====================================================================

-- ---------- Tabellen ----------------------------------------------------

create table if not exists public.profiles (
  id          uuid primary key references auth.users (id) on delete cascade,
  username    text not null unique check (username = lower(username)),
  vorname     text not null,
  nachname    text,                -- freiwillig; der Login läuft über Vorname.Ceviname
  cevi_name   text,
  rolle       text not null default 'leiter'
              check (rolle in ('leiter', 'gruppenleiter', 'al')),
  gruppe      text,
  pw_gesetzt  boolean not null default false,
  created_at  timestamptz not null default now()
);

-- Bestehende Datenbanken: Nachname ist nicht mehr Pflicht
alter table public.profiles alter column nachname drop not null;

create table if not exists public.programme (
  id           uuid primary key default gen_random_uuid(),
  datum        date not null,
  titel        text not null check (char_length(btrim(titel)) between 2 and 120),
  beschreibung text check (char_length(beschreibung) <= 500),
  created_by   uuid references auth.users (id) on delete set null default auth.uid(),
  created_at   timestamptz not null default now()
);

create table if not exists public.abmeldungen (
  id          uuid primary key default gen_random_uuid(),
  programm_id uuid not null references public.programme (id) on delete cascade,
  user_id     uuid not null references public.profiles (id) on delete cascade default auth.uid(),
  grund       text not null check (char_length(btrim(grund)) between 3 and 500),
  created_at  timestamptz not null default now(),
  unique (programm_id, user_id)
);

create index if not exists abmeldungen_programm_idx on public.abmeldungen (programm_id);

-- ---------- Hilfsfunktionen (für die Regeln) -----------------------------
-- security definer, damit die Regeln nicht in eine Endlosschleife laufen.

create or replace function public.ist_leiter()
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.profiles where id = (select auth.uid()));
$$;

create or replace function public.ist_fuehrung()
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.profiles
    where id = (select auth.uid()) and rolle in ('gruppenleiter', 'al')
  );
$$;

-- Heutiges Datum in der Schweiz (Abmelden ist bis und mit Programmtag möglich)
create or replace function public.heute_ch()
returns date
language sql stable set search_path = ''
as $$ select (now() at time zone 'Europe/Zurich')::date; $$;

-- Eigenes Passwort wurde gesetzt (nur der eigene Eintrag, nur auf true)
create or replace function public.passwort_gesetzt()
returns void
language sql security definer set search_path = ''
as $$
  update public.profiles set pw_gesetzt = true where id = (select auth.uid());
$$;

revoke all on function public.ist_leiter()        from public, anon;
revoke all on function public.ist_fuehrung()      from public, anon;
revoke all on function public.heute_ch()          from public, anon;
revoke all on function public.passwort_gesetzt()  from public, anon;
grant execute on function public.ist_leiter()       to authenticated;
grant execute on function public.ist_fuehrung()     to authenticated;
grant execute on function public.heute_ch()         to authenticated;
grant execute on function public.passwort_gesetzt() to authenticated;

-- ---------- Zugriffsregeln (RLS) ------------------------------------------

alter table public.profiles    enable row level security;
alter table public.programme   enable row level security;
alter table public.abmeldungen enable row level security;

-- Rechte auf Tabellenebene: nur eingeloggte Nutzer, und nur das Nötigste.
-- (Die Rolle «anon» = nicht eingeloggt hat gar nichts.)
revoke all on public.profiles, public.programme, public.abmeldungen from anon, authenticated;
grant select                          on public.profiles    to authenticated;
grant select, insert, update, delete  on public.programme   to authenticated;
grant select, insert, delete          on public.abmeldungen to authenticated;
grant update (grund)                  on public.abmeldungen to authenticated;  -- nur der Grund ist änderbar

-- profiles: Man sieht nur sich selbst. AL und Gruppenleitung sehen alle.
-- Niemand kann Profile über die Webseite ändern (auch nicht die eigene Rolle).
drop policy if exists profiles_lesen on public.profiles;
create policy profiles_lesen on public.profiles for select to authenticated
  using (id = (select auth.uid()) or (select public.ist_fuehrung()));

-- programme: Alle Leitenden sehen sie. Nur AL und Gruppenleitung verwalten sie.
drop policy if exists programme_lesen on public.programme;
create policy programme_lesen on public.programme for select to authenticated
  using ((select public.ist_leiter()));

drop policy if exists programme_anlegen on public.programme;
create policy programme_anlegen on public.programme for insert to authenticated
  with check ((select public.ist_fuehrung()));

drop policy if exists programme_aendern on public.programme;
create policy programme_aendern on public.programme for update to authenticated
  using ((select public.ist_fuehrung()))
  with check ((select public.ist_fuehrung()));

drop policy if exists programme_loeschen on public.programme;
create policy programme_loeschen on public.programme for delete to authenticated
  using ((select public.ist_fuehrung()));

-- abmeldungen: Man sieht, ändert und löscht nur die eigenen, und nur für
-- Programme, die heute oder später stattfinden. AL und Gruppenleitung sehen alle.
drop policy if exists abmeldungen_lesen on public.abmeldungen;
create policy abmeldungen_lesen on public.abmeldungen for select to authenticated
  using (user_id = (select auth.uid()) or (select public.ist_fuehrung()));

drop policy if exists abmeldungen_anlegen on public.abmeldungen;
create policy abmeldungen_anlegen on public.abmeldungen for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and exists (select 1 from public.programme p
                where p.id = programm_id and p.datum >= (select public.heute_ch()))
  );

drop policy if exists abmeldungen_aendern on public.abmeldungen;
create policy abmeldungen_aendern on public.abmeldungen for update to authenticated
  using (
    user_id = (select auth.uid())
    and exists (select 1 from public.programme p
                where p.id = programm_id and p.datum >= (select public.heute_ch()))
  )
  with check (user_id = (select auth.uid()));

drop policy if exists abmeldungen_loeschen on public.abmeldungen;
create policy abmeldungen_loeschen on public.abmeldungen for delete to authenticated
  using (
    user_id = (select auth.uid())
    and exists (select 1 from public.programme p
                where p.id = programm_id and p.datum >= (select public.heute_ch()))
  );

-- ---------- Aufräumen (bei Bedarf von Hand ausführen) ---------------------
-- Löscht Programme (samt Abmeldungen), die über ein Jahr zurückliegen:
--   delete from public.programme where datum < public.heute_ch() - interval '1 year';
