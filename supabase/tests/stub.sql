-- Simula o mínimo do Supabase num Postgres comum, só para testar as regras
do $$ begin create role anon; create role authenticated; create role service_role bypassrls; exception when duplicate_object then null; end $$;
create schema auth; create schema storage;
create table auth.users (id uuid primary key);
create table auth.mfa_factors (user_id uuid, status text);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
create function auth.jwt() returns jsonb language sql stable as $$ select jsonb_strip_nulls(jsonb_build_object('aal', coalesce(nullif(current_setting('test.aal', true), ''), 'aal1'), 'client_id', nullif(current_setting('test.client', true), ''))) $$;
create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
create table storage.objects (bucket_id text, name text, created_at timestamptz default now());
alter table storage.objects enable row level security;
create function storage.foldername(n text) returns text[] language sql immutable as $$ select (string_to_array(n, '/'))[1:array_length(string_to_array(n, '/'),1)-1] $$;
grant usage on schema auth, storage, public to authenticated, anon, service_role;
grant select, insert, delete on storage.objects to authenticated;
