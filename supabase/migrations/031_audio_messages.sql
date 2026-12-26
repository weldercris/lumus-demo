-- Áudio nas mensagens. O arquivo fica em um espaço privado, em <quem enviou>/<quem recebe>/<id>.<formato>:
-- o endereço diz quem pode ouvir. Assistente nunca (is_member() e is_guest() são falsas para ele)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('chat-audio', 'chat-audio', false, 10485760, array['audio/mp4', 'audio/webm', 'audio/ogg']) on conflict (id) do nothing;

create policy audio_enviar on storage.objects for insert to authenticated with check (
  case when bucket_id = 'chat-audio' and name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}/[0-9a-f-]{36}\.(m4a|webm|ogg)$'
    then (storage.foldername(name))[1] = auth.uid()::text and public.can_chat(((storage.foldername(name))[2])::uuid) else false end);
create policy audio_ouvir on storage.objects for select to authenticated using (
  bucket_id = 'chat-audio' and (public.is_member() or public.is_guest()) and auth.uid()::text in ((storage.foldername(name))[1], (storage.foldername(name))[2]));
-- Como nas mensagens: os dois lados apagam, convidado não
create policy audio_apagar on storage.objects for delete to authenticated using (
  bucket_id = 'chat-audio' and public.is_member() and auth.uid()::text in ((storage.foldername(name))[1], (storage.foldername(name))[2]));

-- body leva "Áudio (0:12)", que é o que o aviso mostra
alter table public.messages add column audio_path text, add column audio_seconds int,
  add constraint messages_audio check ((audio_path is null and audio_seconds is null) or (audio_path is not null and audio_seconds is not null and audio_seconds between 1 and 300
    and audio_path ~ ('^' || sender_id || '/' || recipient_id || '/[0-9a-f-]{36}\.(m4a|webm|ogg)$')));
grant insert (audio_path, audio_seconds) on public.messages to authenticated;
