-- Papéis e esquemas que o Supabase já traz prontos e um Postgres comum não tem
create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;
create role authenticator login noinherit password 'morada_local';
grant anon, authenticated, service_role to authenticator;
create role supabase_auth_admin login createrole noinherit password 'morada_local';
create role supabase_storage_admin login createrole noinherit password 'morada_local';
grant anon, authenticated, service_role, authenticator to supabase_storage_admin;
create schema auth authorization supabase_auth_admin;
create schema storage authorization supabase_storage_admin;
alter role supabase_auth_admin set search_path = 'auth';
alter role supabase_storage_admin set search_path = 'storage';
grant create on database postgres to supabase_auth_admin, supabase_storage_admin;
grant usage on schema auth, storage, public to anon, authenticated, service_role;
