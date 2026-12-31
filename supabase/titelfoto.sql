-- Privater Speicher für das Titelfoto im Leiterbereich.
-- Auf dem Foto sind Kinder: es liegt nur hier, nie im öffentlichen Repository.
-- Lesen dürfen alle angemeldeten Leitenden, hochladen und ersetzen nur die Abteilungsleitung.
-- Mehrfach ausführbar.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('intern', 'intern', false, 5242880, array['image/jpeg'])
on conflict (id) do update
  set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists intern_lesen on storage.objects;
create policy intern_lesen on storage.objects for select to authenticated
  using (bucket_id = 'intern' and (select public.ist_leiter()));

drop policy if exists intern_anlegen on storage.objects;
create policy intern_anlegen on storage.objects for insert to authenticated
  with check (bucket_id = 'intern' and (select public.ist_al()));

drop policy if exists intern_aendern on storage.objects;
create policy intern_aendern on storage.objects for update to authenticated
  using (bucket_id = 'intern' and (select public.ist_al()))
  with check (bucket_id = 'intern' and (select public.ist_al()));

drop policy if exists intern_loeschen on storage.objects;
create policy intern_loeschen on storage.objects for delete to authenticated
  using (bucket_id = 'intern' and (select public.ist_al()));
