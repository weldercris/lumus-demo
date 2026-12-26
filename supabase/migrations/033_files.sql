-- Fotos e documentos: nas mensagens e em qualquer registro. Assistente e quem é de fora nunca veem.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
select b, b, false, 20971520, array['image/jpeg', 'image/gif', 'application/pdf', 'text/plain', 'text/csv', 'application/msword', 'application/vnd.ms-excel', 'application/vnd.ms-powerpoint',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'application/vnd.oasis.opendocument.text', 'application/vnd.oasis.opendocument.spreadsheet']
from unnest(array['chat-files', 'anexos']) b on conflict (id) do nothing;

-- ---------- Mensagens: <quem enviou>/<quem recebe>/<id>.<formato>, com as mesmas regras do áudio (031) ----------
create policy arquivo_enviar on storage.objects for insert to authenticated with check (
  case when bucket_id = 'chat-files' and name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}/[0-9a-f-]{36}\.(jpg|gif|pdf|txt|csv|docx?|xlsx?|pptx?|odt|ods)$'
    then (storage.foldername(name))[1] = auth.uid()::text and public.can_chat(((storage.foldername(name))[2])::uuid) else false end);
create policy arquivo_ver on storage.objects for select to authenticated using (
  bucket_id = 'chat-files' and (public.is_member() or public.is_guest()) and auth.uid()::text in ((storage.foldername(name))[1], (storage.foldername(name))[2]));
create policy arquivo_apagar on storage.objects for delete to authenticated using (
  bucket_id = 'chat-files' and public.is_member() and auth.uid()::text in ((storage.foldername(name))[1], (storage.foldername(name))[2]));

-- body leva a legenda ou "Foto" / "Documento: nome", que é o que o aviso mostra
alter table public.messages add column file_path text, add column file_name text, add column file_size int,
  add constraint messages_file check (num_nonnulls(file_path, file_name, file_size) in (0, 3)
    and num_nonnulls(file_path, audio_path, lat, trip_id) <= 1
    and (file_path is null or (length(trim(file_name)) between 1 and 200 and file_size between 1 and 20971520
      and file_path ~ ('^' || sender_id || '/' || recipient_id || '/[0-9a-f-]{36}\.(jpg|gif|pdf|txt|csv|docx?|xlsx?|pptx?|odt|ods)$'))));
grant insert (file_path, file_name, file_size) on public.messages to authenticated;

-- ---------- Anexos dos registros: quem vê o registro vê o anexo, e quem edita o registro anexa e apaga ----------
create function public.attach_tables() returns text[] language sql immutable set search_path = '' as $$
  select array['exams','appointments','workouts','therapy_notes','goals','tasks','pdi_actions','books','reading_notes','people','important_dates','meetups','devotionals','prayers','chores','shopping_items',
    'topic_items','events','accounts','transactions','bills','finance_checkups','finance_categories','debts','incomes']
$$;
create table public.attachments (
  id uuid primary key default gen_random_uuid(),
  table_name text not null check (table_name = any (public.attach_tables())),
  record_id uuid not null,
  path text not null unique,
  name text not null check (length(trim(name)) between 1 and 200),
  size int not null check (size between 1 and 20971520),
  created_by uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  check (path ~ ('^' || created_by || '/[0-9a-f-]{36}\.(jpg|gif|pdf|txt|csv|docx?|xlsx?|pptx?|odt|ods)$'))
);
create index on public.attachments (table_name, record_id);

-- Sem security definer de propósito: a consulta passa pelas regras de acesso do próprio registro
create function public.attach_ok(p_table text, p_record uuid, p_edit boolean) returns boolean language plpgsql stable set search_path = '' as $$
declare found_it boolean;
begin
  if p_table is null or not p_table = any (public.attach_tables()) then return false; end if;
  execute format('select exists (select 1 from public.%I where id = $1 %s)', p_table,
    case when p_edit and not p_table = any (array['accounts','transactions','bills','finance_checkups','finance_categories','debts','incomes'])
      then 'and (owner_id = auth.uid() or visibility = ''couple'')' else '' end) into found_it using p_record;
  return found_it;
end $$;

alter table public.attachments enable row level security;
create policy ver on public.attachments for select to authenticated using ((select public.is_member()) and public.attach_ok(table_name, record_id, false));
create policy criar on public.attachments for insert to authenticated with check ((select public.is_member()) and created_by = auth.uid() and public.attach_ok(table_name, record_id, true));
create policy apagar on public.attachments for delete to authenticated using ((select public.is_member()) and public.attach_ok(table_name, record_id, true));
revoke all on public.attachments from anon, authenticated;
grant select, delete, insert (table_name, record_id, path, name, size) on public.attachments to authenticated;
grant all on public.attachments to service_role;

-- O registro sumiu, por qualquer caminho: o anexo vai junto. Confere no fim da transação, porque desfazer
-- uma importação de finanças apaga e recria o mesmo registro
create function public.forget_attachments() returns trigger language plpgsql security definer set search_path = '' as $$
declare alive boolean;
begin
  execute format('select exists (select 1 from public.%I where id = $1)', tg_table_name) into alive using old.id;
  if not alive then delete from public.attachments where table_name = tg_table_name and record_id = old.id; end if;
  return null;
end $$;
do $$ declare t text; begin
  foreach t in array public.attach_tables() loop
    execute format('create constraint trigger anexos after delete on public.%I deferrable initially deferred for each row execute function public.forget_attachments()', t);
  end loop;
end $$;

-- ---------- Arquivos dos anexos: <quem enviou>/<id>.<formato> ----------
create function public.attachment_free(p_path text) returns boolean language sql stable security definer set search_path = '' as $$
  select not exists (select 1 from public.attachments where path = p_path)
$$;
create policy anexo_enviar on storage.objects for insert to authenticated with check (
  bucket_id = 'anexos' and public.is_member() and name ~ ('^' || auth.uid() || '/[0-9a-f-]{36}\.(jpg|gif|pdf|txt|csv|docx?|xlsx?|pptx?|odt|ods)$'));
create policy anexo_ver on storage.objects for select to authenticated using (
  bucket_id = 'anexos' and public.is_member() and ((storage.foldername(name))[1] = auth.uid()::text or exists (select 1 from public.attachments a where a.path = objects.name)));
-- Só o que não está mais preso a nenhum registro
create policy anexo_apagar on storage.objects for delete to authenticated using (
  bucket_id = 'anexos' and public.is_member() and (storage.foldername(name))[1] = auth.uid()::text and public.attachment_free(name));

-- O banco não apaga arquivo: ao abrir, o app de quem enviou busca aqui o que sobrou e apaga. A hora de folga é para o envio em andamento
create function public.orphan_files() returns setof text language sql stable security definer set search_path = '' as $$
  select o.name from storage.objects o where public.is_member() and o.bucket_id = 'anexos' and o.name like auth.uid() || '/%'
    and o.created_at < now() - interval '1 hour' and public.attachment_free(o.name) limit 500
$$;

revoke execute on function public.attach_tables(), public.attach_ok(text, uuid, boolean), public.forget_attachments(), public.attachment_free(text), public.orphan_files() from public, anon, authenticated;
grant execute on function public.attach_tables(), public.attach_ok(text, uuid, boolean), public.attachment_free(text), public.orphan_files() to authenticated;
