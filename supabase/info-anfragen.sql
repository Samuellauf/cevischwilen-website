-- Missbrauchsschutz für das Infoformular (Edge Function info-mail).
-- Gespeichert wird nur ein Hashwert der E-Mail-Adresse, nie die Adresse selbst.
-- Bereits in Supabase ausgeführt; hier für eine neue Datenbank.
create table if not exists public.info_anfragen (
  id bigint generated always as identity primary key,
  hash text not null,
  am timestamptz not null default now()
);
-- RLS ohne Regeln: nur die Edge Function (Service-Schlüssel) kommt an die Tabelle.
alter table public.info_anfragen enable row level security;
-- Ohne dieses Recht kann die Funktion nicht zählen, und die Spam-Bremse greift nicht.
grant select, insert, delete on public.info_anfragen to service_role;
