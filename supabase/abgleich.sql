-- Vorbereitung für den automatischen Abgleich mit der cevi.db. NOCH NICHT AUSFÜHREN.
-- Erst wenn ein Zugang der cevi.db vorliegt (nach schema.sql und kurse.sql; kann gefahrlos mehrmals laufen).

-- Personennummer in der cevi.db. Leitende können sie nicht selbst ändern (profiles ist für sie nur lesbar).
alter table public.profiles add column if not exists cevidb_id int unique;

-- Die Funktion «cevidb-abgleich» liest und ergänzt die Kurse. Löschen darf sie nicht.
grant select, insert, update on public.leiter_kurse to service_role;
grant select on public.profiles to service_role;

-- Die Nummern je Konto werden direkt im SQL Editor eingetragen, nie im Repository:
--   update public.profiles set cevidb_id = <Nummer> where username = '<vorname.ceviname>';
