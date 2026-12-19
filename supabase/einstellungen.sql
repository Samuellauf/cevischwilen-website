-- Einstellungen, die nur eingeloggte Leitende sehen dürfen (z. B. der Link zum Formular für neue Eltern).
-- Einmal im Supabase-Dashboard ausführen: SQL Editor → New query → einfügen → Run.
-- Das Skript kann gefahrlos mehrmals laufen.

create table if not exists public.einstellungen (
  schluessel text primary key,
  wert       text not null,
  geaendert  timestamptz not null default now()
);

alter table public.einstellungen enable row level security;

-- Lesen: nur eingeloggte Leitende. Schreiben: niemand über die Webseite (nur im SQL Editor).
revoke all on public.einstellungen from anon, authenticated;
grant select on public.einstellungen to authenticated;

drop policy if exists einstellungen_lesen on public.einstellungen;
create policy einstellungen_lesen on public.einstellungen for select to authenticated
  using (public.ist_leiter());

-- ---------- Link zum neuen Formular eintragen (oder später ändern) ----------
-- Den Link zwischen den Anführungszeichen ersetzen, dann diesen Block ausführen:
--
-- insert into public.einstellungen (schluessel, wert)
-- values ('eltern_formular', 'https://forms.gle/DEIN-NEUER-LINK')
-- on conflict (schluessel) do update set wert = excluded.wert, geaendert = now();
