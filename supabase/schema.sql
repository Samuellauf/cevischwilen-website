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
  -- Kontaktdaten (Vorlage: Leiterliste). Jede Person pflegt ihre eigenen, AL und Gruppenleitung sehen alle.
  email       text check (email is null or char_length(email) <= 120),
  telefon     text check (telefon is null or char_length(telefon) <= 40),
  handy       text check (handy is null or char_length(handy) <= 40),
  strasse     text check (strasse is null or char_length(strasse) <= 100),
  ort         text check (ort is null or char_length(ort) <= 100),
  geburtsdatum date,
  pw_gesetzt  boolean not null default false,
  created_at  timestamptz not null default now()
);

-- Bestehende Datenbanken: Nachname ist nicht mehr Pflicht, Kontaktfelder nachrüsten
alter table public.profiles alter column nachname drop not null;
alter table public.profiles add column if not exists email text check (email is null or char_length(email) <= 120);
alter table public.profiles add column if not exists telefon text check (telefon is null or char_length(telefon) <= 40);
alter table public.profiles add column if not exists handy text check (handy is null or char_length(handy) <= 40);
alter table public.profiles add column if not exists strasse text check (strasse is null or char_length(strasse) <= 100);
alter table public.profiles add column if not exists ort text check (ort is null or char_length(ort) <= 100);
alter table public.profiles add column if not exists geburtsdatum date;

create table if not exists public.programme (
  id           uuid primary key default gen_random_uuid(),
  datum        date not null,
  titel        text not null check (char_length(btrim(titel)) between 2 and 120),
  beschreibung text check (char_length(beschreibung) <= 500),
  -- Wer das Programm sieht: leer = alle Leitenden, 'al' = nur die AL,
  -- sonst der Name einer Gruppe (z. B. 'Fröschli') = nur Leitende dieser Gruppe und die AL.
  sichtbar_fuer text check (sichtbar_fuer is null or char_length(btrim(sichtbar_fuer)) between 2 and 60),
  created_by   uuid references auth.users (id) on delete set null default auth.uid(),
  created_at   timestamptz not null default now()
);

-- Bestehende Datenbanken: Spalte «sichtbar_fuer» nachrüsten
alter table public.programme add column if not exists sichtbar_fuer text
  check (sichtbar_fuer is null or char_length(btrim(sichtbar_fuer)) between 2 and 60);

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

-- Darf die eingeloggte Person ein Programm mit dieser Sichtbarkeit sehen?
-- AL: alles. Alle anderen: Programme ohne Einschränkung und Programme der eigenen Gruppe.
create or replace function public.darf_programm_sehen(sichtbar text)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.profiles pr
    where pr.id = (select auth.uid())
      and (
        pr.rolle = 'al'
        or sichtbar is null
        or (sichtbar <> 'al' and pr.gruppe is not null and pr.gruppe = sichtbar)
      )
  );
$$;

-- Eigene Nachmittagsgruppe wählen (nur der eigene Eintrag, nur bekannte Gruppen).
-- Neue Gruppe? Namen hier und in leiterbereich.html (beide Auswahllisten) ergänzen.
create or replace function public.gruppe_waehlen(neue_gruppe text)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if neue_gruppe is not null
     and neue_gruppe not in ('Füürlibuebe', 'Bad Boys', 'Mädchen (Die Wilden 7)', 'Fröschli') then
    raise exception 'Unbekannte Gruppe';
  end if;
  update public.profiles set gruppe = neue_gruppe where id = (select auth.uid());
end;
$$;

-- Eigene Daten ändern (nur die eigene Zeile, nur diese Felder). Benutzername, Rolle,
-- Gruppe und Passwort-Status lassen sich damit nicht ändern. Leere Eingabe = Feld leeren.
create or replace function public.profil_speichern(
  p_vorname text, p_nachname text, p_cevi_name text, p_email text, p_telefon text,
  p_handy text, p_strasse text, p_ort text, p_geburtsdatum date)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_vorname text := btrim(coalesce(p_vorname, ''));
  v_email   text := nullif(btrim(coalesce(p_email, '')), '');
begin
  if char_length(v_vorname) < 2 or char_length(v_vorname) > 60 then
    raise exception 'Bitte gib deinen Vornamen an.';
  end if;
  if char_length(btrim(coalesce(p_nachname, ''))) > 60 or char_length(btrim(coalesce(p_cevi_name, ''))) > 60 then
    raise exception 'Name oder Ceviname ist zu lang.';
  end if;
  if v_email is not null and (char_length(v_email) > 120 or v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$') then
    raise exception 'Bitte gib eine gültige E-Mail-Adresse an.';
  end if;
  if char_length(btrim(coalesce(p_telefon, ''))) > 40 or char_length(btrim(coalesce(p_handy, ''))) > 40
     or char_length(btrim(coalesce(p_strasse, ''))) > 100 or char_length(btrim(coalesce(p_ort, ''))) > 100 then
    raise exception 'Eine Angabe ist zu lang.';
  end if;
  if p_geburtsdatum is not null
     and (p_geburtsdatum < date '1930-01-01' or p_geburtsdatum > (now() at time zone 'Europe/Zurich')::date) then
    raise exception 'Bitte gib ein gültiges Geburtsdatum an.';
  end if;

  update public.profiles set
    vorname      = v_vorname,
    nachname     = nullif(btrim(coalesce(p_nachname, '')), ''),
    cevi_name    = nullif(btrim(coalesce(p_cevi_name, '')), ''),
    email        = v_email,
    telefon      = nullif(btrim(coalesce(p_telefon, '')), ''),
    handy        = nullif(btrim(coalesce(p_handy, '')), ''),
    strasse      = nullif(btrim(coalesce(p_strasse, '')), ''),
    ort          = nullif(btrim(coalesce(p_ort, '')), ''),
    geburtsdatum = p_geburtsdatum
  where id = (select auth.uid());
end;
$$;

-- Heutiges Datum in der Schweiz (Abmelden ist bis und mit Programmtag möglich)
create or replace function public.heute_ch()
returns date
language sql stable set search_path = ''
as $$ select (now() at time zone 'Europe/Zurich')::date; $$;

-- Abmeldeschluss: Dienstag 23:59 Uhr der Woche, in der das Programm (Samstagprogramm oder Höck) stattfindet.
-- Liegt das Programm selbst auf Montag oder Dienstag, gilt dessen Datum. Rückgabe: letzter Tag zum Abmelden.
create or replace function public.abmeldeschluss(p_datum date)
returns date
language sql immutable set search_path = ''
as $$ select least(p_datum, (date_trunc('week', p_datum::timestamp)::date + 1)); $$;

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
revoke all on function public.abmeldeschluss(date) from public, anon;
revoke all on function public.gruppe_waehlen(text) from public, anon;
revoke all on function public.darf_programm_sehen(text) from public, anon;
revoke all on function public.passwort_gesetzt()  from public, anon;
revoke all on function public.profil_speichern(text, text, text, text, text, text, text, text, date) from public, anon;
grant execute on function public.ist_leiter()       to authenticated;
grant execute on function public.ist_fuehrung()     to authenticated;
grant execute on function public.heute_ch()         to authenticated;
grant execute on function public.abmeldeschluss(date) to authenticated;
grant execute on function public.gruppe_waehlen(text) to authenticated;
grant execute on function public.darf_programm_sehen(text) to authenticated;
grant execute on function public.passwort_gesetzt() to authenticated;
grant execute on function public.profil_speichern(text, text, text, text, text, text, text, text, date) to authenticated;

-- ---------- Zugriffsregeln (RLS) ------------------------------------------

alter table public.profiles    enable row level security;
alter table public.programme   enable row level security;
alter table public.abmeldungen enable row level security;

-- Rechte auf Tabellenebene: nur eingeloggte Nutzer, und nur das Nötigste.
-- (Die Rolle «anon» = nicht eingeloggt hat gar nichts.)
revoke all on public.profiles, public.programme, public.abmeldungen from anon, authenticated;
grant select                          on public.profiles    to authenticated;
grant select                          on public.profiles    to service_role;  -- Edge Function «einladung» prüft, wer sendet
grant select, insert, update, delete  on public.programme   to authenticated;
grant select, insert, delete          on public.abmeldungen to authenticated;
grant update (grund)                  on public.abmeldungen to authenticated;  -- nur der Grund ist änderbar

-- profiles: Man sieht nur sich selbst. AL und Gruppenleitung sehen alle.
-- Niemand kann Profile über die Webseite ändern (auch nicht die eigene Rolle).
drop policy if exists profiles_lesen on public.profiles;
create policy profiles_lesen on public.profiles for select to authenticated
  using (id = (select auth.uid()) or (select public.ist_fuehrung()));

-- programme: Leitende sehen die Programme, die für sie bestimmt sind (siehe
-- «sichtbar_fuer»). Nur AL und Gruppenleitung verwalten sie, und nur solche,
-- die sie auch sehen dürfen.
drop policy if exists programme_lesen on public.programme;
create policy programme_lesen on public.programme for select to authenticated
  using ((select public.ist_leiter()) and (select public.darf_programm_sehen(sichtbar_fuer)));

drop policy if exists programme_anlegen on public.programme;
create policy programme_anlegen on public.programme for insert to authenticated
  with check ((select public.ist_fuehrung()) and (select public.darf_programm_sehen(sichtbar_fuer)));

drop policy if exists programme_aendern on public.programme;
create policy programme_aendern on public.programme for update to authenticated
  using ((select public.ist_fuehrung()) and (select public.darf_programm_sehen(sichtbar_fuer)))
  with check ((select public.ist_fuehrung()) and (select public.darf_programm_sehen(sichtbar_fuer)));

drop policy if exists programme_loeschen on public.programme;
create policy programme_loeschen on public.programme for delete to authenticated
  using ((select public.ist_fuehrung()) and (select public.darf_programm_sehen(sichtbar_fuer)));

-- abmeldungen: Man sieht, ändert und löscht nur die eigenen. Neu abmelden und den Grund ändern
-- geht nur bis zum Abmeldeschluss (Dienstag 23:59 der Programmwoche), wieder anmelden (löschen)
-- bis und mit Programmtag. AL und Gruppenleitung sehen alle.
drop policy if exists abmeldungen_lesen on public.abmeldungen;
create policy abmeldungen_lesen on public.abmeldungen for select to authenticated
  using (
    user_id = (select auth.uid())
    or ((select public.ist_fuehrung())
        and exists (select 1 from public.programme p where p.id = programm_id))  -- nur sichtbare Programme
  );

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

drop policy if exists abmeldungen_loeschen on public.abmeldungen;
create policy abmeldungen_loeschen on public.abmeldungen for delete to authenticated
  using (
    user_id = (select auth.uid())
    and exists (select 1 from public.programme p
                where p.id = programm_id and p.datum >= (select public.heute_ch()))
  );

-- ---------- Anwesenheit ---------------------------------------------------
-- Pro Programm kreuzen Leitende an, wer da war. Die AL sieht, wer wie oft ohne Abmeldung
-- gefehlt hat. Die Tabellen sind für die Webseite gesperrt; alles läuft über die Funktionen unten.

create table if not exists public.anwesenheit (
  programm_id uuid not null references public.programme (id) on delete cascade,
  user_id     uuid not null references public.profiles (id) on delete cascade,
  angekreuzt_von uuid references auth.users (id) on delete set null,
  angekreuzt_am  timestamptz not null default now(),
  primary key (programm_id, user_id)
);

-- Eine Liste zählt in der Auswertung erst, wenn sie «abgeschlossen» wurde.
create table if not exists public.anwesenheit_erfasst (
  programm_id uuid primary key references public.programme (id) on delete cascade,
  erfasst_von uuid references auth.users (id) on delete set null,
  erfasst_am  timestamptz not null default now()
);

alter table public.anwesenheit        enable row level security;
alter table public.anwesenheit_erfasst enable row level security;
revoke all on public.anwesenheit, public.anwesenheit_erfasst from anon, authenticated;

create or replace function public.ist_al()
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.profiles where id = (select auth.uid()) and rolle = 'al');
$$;

-- Wer wird bei einem Programm erwartet? (nur intern, für die Funktionen unten)
--   ohne Einschränkung: alle Leitenden; «al»: nur die AL; sonst: die Leitenden dieser Gruppe.
-- Wer erst nach dem Programmtag ein Konto bekam, wird nicht erwartet.
create or replace function public.profil_erwartet(p_user uuid, p_sichtbar text, p_datum date)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = p_user
      and (p.created_at at time zone 'Europe/Zurich')::date <= p_datum
      and (
        p_sichtbar is null
        or (p_sichtbar = 'al' and p.rolle = 'al')
        or (p_sichtbar <> 'al' and p.gruppe = p_sichtbar)
      )
  );
$$;

-- Prüft Rechte und Datum, gibt Sichtbarkeit und Datum des Programms zurück.
-- Ankreuzen: nur für Programme, die man sehen darf, nicht in der Zukunft,
-- und (ausser die AL) höchstens 14 Tage rückwirkend.
create or replace function public.anwesenheit_pruefen(p_programm uuid, p_aendern boolean)
returns table (sichtbar text, datum date)
language plpgsql stable security definer set search_path = ''
as $$
#variable_conflict use_column
declare
  v_sichtbar text; v_datum date;
begin
  select pr.sichtbar_fuer, pr.datum into v_sichtbar, v_datum from public.programme pr where pr.id = p_programm;
  if not found or not (select public.ist_leiter()) or not (select public.darf_programm_sehen(v_sichtbar)) then
    raise exception 'Dieses Programm gibt es nicht.';
  end if;
  if p_aendern then
    if v_datum > (select public.heute_ch()) then
      raise exception 'Die Anwesenheit kann erst am Programmtag erfasst werden.';
    end if;
    if v_datum < (select public.heute_ch()) - 14 and not (select public.ist_al()) then
      raise exception 'Dieses Programm liegt zu lange zurück. Melde dich bei der AL.';
    end if;
  end if;
  return query select v_sichtbar, v_datum;
end;
$$;

-- Liste der Erwarteten für ein Programm (Namen sehen alle Leitenden, Abmeldegründe nur die Führung)
create or replace function public.anwesenheit_liste(p_programm uuid)
returns table (user_id uuid, vorname text, cevi_name text, gruppe text, abgemeldet boolean, grund text, anwesend boolean)
language plpgsql stable security definer set search_path = ''
as $$
#variable_conflict use_column
declare
  v_sichtbar text; v_datum date;
begin
  select a.sichtbar, a.datum into v_sichtbar, v_datum from public.anwesenheit_pruefen(p_programm, false) a;
  return query
    select p.id, p.vorname, p.cevi_name, p.gruppe,
           exists (select 1 from public.abmeldungen ab where ab.programm_id = p_programm and ab.user_id = p.id),
           case when (select public.ist_fuehrung())
                then (select ab.grund from public.abmeldungen ab where ab.programm_id = p_programm and ab.user_id = p.id) end,
           exists (select 1 from public.anwesenheit w where w.programm_id = p_programm and w.user_id = p.id)
    from public.profiles p
    where public.profil_erwartet(p.id, v_sichtbar, v_datum)
    order by lower(coalesce(nullif(p.cevi_name, ''), p.vorname));
end;
$$;

-- Ist die Liste abgeschlossen? Von wem, wann?
create or replace function public.anwesenheit_status(p_programm uuid)
returns table (abgeschlossen boolean, von text, am timestamptz)
language plpgsql stable security definer set search_path = ''
as $$
#variable_conflict use_column
begin
  perform 1 from public.anwesenheit_pruefen(p_programm, false);
  return query
    select e.programm_id is not null,
           coalesce(nullif(pr.cevi_name, ''), pr.vorname),
           e.erfasst_am
    from (select 1) x
    left join public.anwesenheit_erfasst e on e.programm_id = p_programm
    left join public.profiles pr on pr.id = e.erfasst_von;
end;
$$;

-- Einen Haken setzen oder entfernen (wird sofort gespeichert)
create or replace function public.anwesenheit_setzen(p_programm uuid, p_user uuid, p_da boolean)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_sichtbar text; v_datum date;
begin
  select a.sichtbar, a.datum into v_sichtbar, v_datum from public.anwesenheit_pruefen(p_programm, true) a;
  if not public.profil_erwartet(p_user, v_sichtbar, v_datum) then
    raise exception 'Diese Person wird bei diesem Programm nicht erwartet.';
  end if;
  if p_da then
    insert into public.anwesenheit (programm_id, user_id, angekreuzt_von)
    values (p_programm, p_user, (select auth.uid()))
    on conflict (programm_id, user_id) do nothing;
  else
    delete from public.anwesenheit where programm_id = p_programm and user_id = p_user;
  end if;
end;
$$;

-- Liste abschliessen: ab jetzt zählt sie in der Auswertung
create or replace function public.anwesenheit_abschliessen(p_programm uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  perform 1 from public.anwesenheit_pruefen(p_programm, true);
  insert into public.anwesenheit_erfasst (programm_id, erfasst_von)
  values (p_programm, (select auth.uid()))
  on conflict (programm_id) do nothing;
end;
$$;

-- Auswertung (nur AL): pro Person für ein Jahr, nur abgeschlossene Programme
create or replace function public.anwesenheit_auswertung(p_jahr int)
returns table (user_id uuid, vorname text, nachname text, cevi_name text, gruppe text,
               erwartet int, anwesend int, abgemeldet int, ohne_abmeldung int)
language plpgsql stable security definer set search_path = ''
as $$
#variable_conflict use_column
begin
  if not (select public.ist_al()) then raise exception 'Nur die Abteilungsleitung sieht die Auswertung.'; end if;
  return query
    select p.id, p.vorname, p.nachname, p.cevi_name, p.gruppe,
           count(*)::int,
           (count(*) filter (where w.user_id is not null))::int,
           (count(*) filter (where w.user_id is null and a.user_id is not null))::int,
           (count(*) filter (where w.user_id is null and a.user_id is null))::int
    from public.programme pr
    join public.anwesenheit_erfasst e on e.programm_id = pr.id
    join public.profiles p on public.profil_erwartet(p.id, pr.sichtbar_fuer, pr.datum)
    left join public.anwesenheit w on w.programm_id = pr.id and w.user_id = p.id
    left join public.abmeldungen a on a.programm_id = pr.id and a.user_id = p.id
    where extract(year from pr.datum) = p_jahr
    group by p.id, p.vorname, p.nachname, p.cevi_name, p.gruppe
    order by 9 desc, lower(coalesce(nullif(p.cevi_name, ''), p.vorname));
end;
$$;

-- Auswertung (nur AL): die Programme, bei denen jemand ohne Abmeldung fehlte
create or replace function public.anwesenheit_fehlt(p_jahr int)
returns table (user_id uuid, programm_id uuid, datum date, titel text)
language plpgsql stable security definer set search_path = ''
as $$
#variable_conflict use_column
begin
  if not (select public.ist_al()) then raise exception 'Nur die Abteilungsleitung sieht die Auswertung.'; end if;
  return query
    select p.id, pr.id, pr.datum, pr.titel
    from public.programme pr
    join public.anwesenheit_erfasst e on e.programm_id = pr.id
    join public.profiles p on public.profil_erwartet(p.id, pr.sichtbar_fuer, pr.datum)
    where extract(year from pr.datum) = p_jahr
      and not exists (select 1 from public.anwesenheit w where w.programm_id = pr.id and w.user_id = p.id)
      and not exists (select 1 from public.abmeldungen a where a.programm_id = pr.id and a.user_id = p.id)
    order by pr.datum, p.id;
end;
$$;

-- Auswertung (nur AL): vergangene Programme, deren Liste noch nicht abgeschlossen wurde
create or replace function public.anwesenheit_offen(p_jahr int)
returns table (programm_id uuid, datum date, titel text)
language plpgsql stable security definer set search_path = ''
as $$
#variable_conflict use_column
begin
  if not (select public.ist_al()) then raise exception 'Nur die Abteilungsleitung sieht die Auswertung.'; end if;
  return query
    select pr.id, pr.datum, pr.titel
    from public.programme pr
    where extract(year from pr.datum) = p_jahr
      and pr.datum <= (select public.heute_ch())
      and not exists (select 1 from public.anwesenheit_erfasst e where e.programm_id = pr.id)
    order by pr.datum;
end;
$$;

revoke all on function public.ist_al() from public, anon;
revoke all on function public.profil_erwartet(uuid, text, date) from public, anon, authenticated;
revoke all on function public.anwesenheit_pruefen(uuid, boolean) from public, anon, authenticated;
revoke all on function public.anwesenheit_liste(uuid) from public, anon;
revoke all on function public.anwesenheit_status(uuid) from public, anon;
revoke all on function public.anwesenheit_setzen(uuid, uuid, boolean) from public, anon;
revoke all on function public.anwesenheit_abschliessen(uuid) from public, anon;
revoke all on function public.anwesenheit_auswertung(int) from public, anon;
revoke all on function public.anwesenheit_fehlt(int) from public, anon;
revoke all on function public.anwesenheit_offen(int) from public, anon;
grant execute on function public.ist_al() to authenticated;
grant execute on function public.anwesenheit_liste(uuid) to authenticated;
grant execute on function public.anwesenheit_status(uuid) to authenticated;
grant execute on function public.anwesenheit_setzen(uuid, uuid, boolean) to authenticated;
grant execute on function public.anwesenheit_abschliessen(uuid) to authenticated;
grant execute on function public.anwesenheit_auswertung(int) to authenticated;
grant execute on function public.anwesenheit_fehlt(int) to authenticated;
grant execute on function public.anwesenheit_offen(int) to authenticated;

-- ---------- Wach-Ping (gegen die Pause des Gratis-Projekts) ---------------
-- Supabase pausiert Gratis-Projekte nach ca. 7 Tagen ohne Aktivität. Eine GitHub-Action
-- (.github/workflows/supabase-wachhalten.yml) ruft diese Funktion wöchentlich auf.
-- Sie liest nichts aus den Tabellen und gibt nur die Serverzeit zurück.
create or replace function public.ping()
returns timestamptz
language sql stable security definer set search_path = ''
as $$ select now(); $$;
revoke all on function public.ping() from public;
grant execute on function public.ping() to anon, authenticated;

-- ---------- Aufräumen (bei Bedarf von Hand ausführen) ---------------------
-- Löscht Programme (samt Abmeldungen), die über ein Jahr zurückliegen:
--   delete from public.programme where datum < public.heute_ch() - interval '1 year';
