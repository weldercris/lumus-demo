// npm run local: sobe Postgres e serviços no Docker do WSL, prepara o banco na primeira vez e abre o app
import { spawnSync } from 'node:child_process';
import { createHmac, randomBytes } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createServer, loadEnv } from 'vite';

const root = fileURLToPath(new URL('..', import.meta.url));
process.chdir(root);

function jwt(role, secret) {
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const now = Math.floor(Date.now() / 1000);
  const body = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ role, iss: 'morada-local', iat: now, exp: now + 10 * 365 * 86400 })}`;
  return `${body}.${createHmac('sha256', secret).update(body).digest('base64url')}`;
}

if (!existsSync('.env')) {
  const secret = randomBytes(32).toString('hex');
  writeFileSync('.env', `# Criado por npm run local. Só serve para esta máquina.
VITE_SUPABASE_URL=http://localhost:5173
VITE_SUPABASE_ANON_KEY=${jwt('anon', secret)}
# Sem push no ambiente local
VITE_VAPID_PUBLIC_KEY=

# Usados só pelos serviços locais (sem VITE_, não vão para o navegador)
LOCAL_JWT_SECRET=${secret}
LOCAL_SERVICE_KEY=${jwt('service_role', secret)}
`);
  console.log('.env criado.');
}
const env = loadEnv('development', root, '');
if (env.VITE_SUPABASE_URL !== 'http://localhost:5173' || !env.LOCAL_JWT_SECRET || !env.LOCAL_SERVICE_KEY) {
  console.error('O .env não é o do ambiente local. Guarde-o com outro nome e rode de novo.');
  process.exit(1);
}

function compose(args, input) {
  const cmd = ['docker', 'compose', '-f', 'local/docker-compose.yml', '--env-file', '.env', ...args];
  if (process.platform === 'win32') cmd.unshift('wsl', '--cd', root.replace(/\\$/, ''), '--');
  const r = spawnSync(cmd[0], cmd.slice(1), { input, encoding: 'utf8', stdio: [input === undefined ? 'ignore' : 'pipe', 'pipe', 'inherit'] });
  if (r.status !== 0) { console.error(r.error?.message || `Falhou: docker compose ${args[0]}`); process.exit(1); }
  return r.stdout.trim();
}
const psql = (sql) => compose(['exec', '-T', 'db', 'psql', '-U', 'postgres', '-qAt', '-1', '-v', 'ON_ERROR_STOP=1'], sql);

async function ready(name, url) {
  for (let i = 0; i < 60; i++) {
    if (await fetch(url).then((r) => r.ok, () => false)) return;
    await new Promise((r) => setTimeout(r, 1000));
  }
  console.error(`${name} não respondeu. Veja: docker logs morada-${name}-1 (dentro do WSL)`);
  process.exit(1);
}

console.log('Subindo os serviços no WSL...');
compose(['up', '-d']);
await Promise.all([ready('auth', 'http://127.0.0.1:54331/health'), ready('storage', 'http://127.0.0.1:54333/status'), ready('mail', 'http://127.0.0.1:8025/livez')]);

if (psql("select to_regclass('public.profiles') is null") === 't') {
  console.log('Primeira vez: criando usuários, tabelas e dados de exemplo...');
  // O terceiro existe no login, mas não é membro: serve para conferir que não vê nada
  const users = { a: 'leo@lumus.local', b: 'ana@lumus.local', c: 'terceiro@lumus.local' };
  for (const [k, email] of Object.entries(users)) {
    const r = await fetch('http://127.0.0.1:54331/admin/users', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${env.LOCAL_SERVICE_KEY}` },
      body: JSON.stringify({ id: `00000000-0000-4000-8000-00000000000${k}`, email, email_confirm: true }),
    });
    if (!r.ok && r.status !== 422) { console.error('Criar usuário:', await r.text()); process.exit(1); }
  }
  psql(`${readFileSync('supabase/migrations/001_schema.sql', 'utf8')}\n${readFileSync('local/seed.sql', 'utf8')}\nnotify pgrst, 'reload schema';`);
}
// Migrações posteriores à 001, também em bancos locais que já existiam
if (psql("select to_regclass('public.topics') is null") === 't') {
  psql(`${readFileSync('supabase/migrations/003_customization.sql', 'utf8')}\nnotify pgrst, 'reload schema';`);
}
if (psql("select not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'preferences' and column_name = 'joined_areas')") === 't') {
  psql(`${readFileSync('supabase/migrations/004_area_preferences.sql', 'utf8')}\nnotify pgrst, 'reload schema';`);
}
if (psql("select to_regclass('public.active_tabs') is null") === 't') {
  psql(`${readFileSync('supabase/migrations/005_active_tabs.sql', 'utf8')}\nnotify pgrst, 'reload schema';`);
}
if (psql("select to_regclass('public.areas') is null") === 't') {
  psql(`${readFileSync('supabase/migrations/006_areas.sql', 'utf8')}\nnotify pgrst, 'reload schema';`);
}
if (psql("select to_regclass('public.assistants') is null") === 't') {
  psql(`${readFileSync('supabase/migrations/007_assistants.sql', 'utf8')}\nnotify pgrst, 'reload schema';`);
}
if (psql("select to_regclass('public.assistant_log') is null") === 't') {
  psql(`${readFileSync('supabase/migrations/008_assistant_writes.sql', 'utf8')}\nnotify pgrst, 'reload schema';`);
}
if (psql("select to_regprocedure('public.assistant_create_topic(text,text,text)') is null") === 't') {
  psql(`${readFileSync('supabase/migrations/009_assistant_topics.sql', 'utf8')}\nnotify pgrst, 'reload schema';`);
}
if (psql("select to_regclass('public.assistant_access') is null") === 't') {
  psql(`${readFileSync('supabase/migrations/010_assistant_access.sql', 'utf8')}\nnotify pgrst, 'reload schema';`);
}
if (psql("select to_regclass('public.pin_logins') is null") === 't') {
  psql(`${readFileSync('supabase/migrations/011_pin_login.sql', 'utf8')}\nnotify pgrst, 'reload schema';`);
}
if (psql("select to_regprocedure('public.forget_area_screen()') is null") === 't') {
  psql(`${readFileSync('supabase/migrations/012_area_screens.sql', 'utf8')}\nnotify pgrst, 'reload schema';`);
}
if (psql("select to_regclass('public.office_agents') is null") === 't') {
  psql(`${readFileSync('supabase/migrations/013_office.sql', 'utf8')}\nnotify pgrst, 'reload schema';`);
}
if (psql("select to_regclass('public.messages') is null") === 't') {
  psql(`${readFileSync('supabase/migrations/014_chat.sql', 'utf8')}\nnotify pgrst, 'reload schema';`);
}
if (psql("select to_regprocedure('public.is_guest()') is null") === 't') {
  psql(`${readFileSync('supabase/migrations/015_guests.sql', 'utf8')}\nnotify pgrst, 'reload schema';`);
}
if (psql("select to_regprocedure('public.on_message_deleted()') is null") === 't') {
  psql(`${readFileSync('supabase/migrations/016_delete_messages.sql', 'utf8')}\nnotify pgrst, 'reload schema';`);
}
if (psql("select to_regprocedure('public.forget_kanban_area()') is null") === 't') {
  psql(`${readFileSync('supabase/migrations/017_kanban.sql', 'utf8')}\nnotify pgrst, 'reload schema';`);
}
if (psql("select to_regclass('public.trips') is null") === 't') {
  psql(`${readFileSync('supabase/migrations/018_location.sql', 'utf8')}\nnotify pgrst, 'reload schema';`);
}
if (psql("select to_regclass('public.events') is null") === 't') {
  psql(`${readFileSync('supabase/migrations/019_calendar.sql', 'utf8')}\nnotify pgrst, 'reload schema';`);
}
if (psql("select to_regprocedure('public.calendar_create(text,timestamp,timestamp,boolean,text,text,text,text,date,int[],text,boolean)') is null") === 't') {
  psql(`${readFileSync('supabase/migrations/020_calendar_create.sql', 'utf8')}\nnotify pgrst, 'reload schema';`);
}
if (psql("select to_regprocedure('public.calendar_delete(uuid,int)') is null") === 't') {
  psql(`${readFileSync('supabase/migrations/021_calendar_delete.sql', 'utf8')}\nnotify pgrst, 'reload schema';`);
}
if (psql("select not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'places' and column_name = 'cep')") === 't') {
  psql(`${readFileSync('supabase/migrations/022_place_address.sql', 'utf8')}\nnotify pgrst, 'reload schema';`);
}
if (psql("select not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'topic_items' and column_name = 'area')") === 't') {
  psql(`${readFileSync('supabase/migrations/023_optional_topics.sql', 'utf8')}\nnotify pgrst, 'reload schema';`);
}
if (psql("select to_regclass('public.debts') is null") === 't') {
  psql(`${readFileSync('supabase/migrations/024_finance.sql', 'utf8')}\nnotify pgrst, 'reload schema';`);
}
if (psql("select to_regprocedure('public.clear_notices(uuid)') is null") === 't') {
  psql(`${readFileSync('supabase/migrations/025_clear_notices.sql', 'utf8')}\nnotify pgrst, 'reload schema';`);
}
if (psql("select to_regclass('public.debt_items') is null") === 't') {
  psql(`${readFileSync('supabase/migrations/026_shopping.sql', 'utf8')}\nnotify pgrst, 'reload schema';`);
}
if (psql("select position('15 days' in pg_get_functiondef('public.tidy_trips()'::regprocedure)) = 0") === 't') {
  psql(readFileSync('supabase/migrations/027_trip_retention.sql', 'utf8'));
}
if (psql("select to_regclass('public.avatars') is null") === 't') {
  psql(`${readFileSync('supabase/migrations/028_avatars.sql', 'utf8')}\nnotify pgrst, 'reload schema';`);
}
if (psql("select to_regprocedure('public.assistant_edit(text,uuid,jsonb)') is null") === 't') {
  psql(`${readFileSync('supabase/migrations/029_assistant_edit.sql', 'utf8')}\nnotify pgrst, 'reload schema';`);
}
if (psql("select to_regclass('public.scheduled_messages') is null") === 't') {
  psql(`${readFileSync('supabase/migrations/030_scheduled_messages.sql', 'utf8')}\nnotify pgrst, 'reload schema';`);
}
if (psql("select not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'messages' and column_name = 'audio_path')") === 't') {
  psql(`${readFileSync('supabase/migrations/031_audio_messages.sql', 'utf8')}\nnotify pgrst, 'reload schema';`);
}
if (psql("select not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'messages' and column_name = 'trip_id')") === 't') {
  psql(`${readFileSync('supabase/migrations/032_chat_location.sql', 'utf8')}\nnotify pgrst, 'reload schema';`);
}
if (psql("select to_regclass('public.attachments') is null") === 't') {
  psql(`${readFileSync('supabase/migrations/033_files.sql', 'utf8')}\nnotify pgrst, 'reload schema';`);
}
if (psql("select exists (select 1 from pg_policies where schemaname = 'public' and policyname = 'local_do_casal')") === 't') {
  psql(`${readFileSync('supabase/migrations/034_chat_everyone.sql', 'utf8')}\nnotify pgrst, 'reload schema';`);
}
if (psql("select prosrc not like '%going%' from pg_proc where oid = 'public.send_position(double precision, double precision, real, uuid)'::regprocedure") === 't') {
  psql(`${readFileSync('supabase/migrations/035_route_priority.sql', 'utf8')}\nnotify pgrst, 'reload schema';`);
}
if (psql("select to_regclass('public.spaces') is null") === 't') {
  psql(`${readFileSync('supabase/migrations/036_spaces.sql', 'utf8')}\ninsert into public.admins values ('00000000-0000-4000-8000-00000000000a');\nnotify pgrst, 'reload schema';`);
}
if (psql("select to_regclass('public.alarms') is null") === 't') {
  psql(`${readFileSync('supabase/migrations/037_clock.sql', 'utf8')}\nnotify pgrst, 'reload schema';`);
}
if (psql("select not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'messages' and column_name = 'reply_to')") === 't') {
  psql(`${readFileSync('supabase/migrations/038_reply.sql', 'utf8')}\nnotify pgrst, 'reload schema';`);
}
if (psql("select to_regclass('public.signal_stops') is null") === 't') {
  psql(`${readFileSync('supabase/migrations/039_signals.sql', 'utf8')}\nnotify pgrst, 'reload schema';`);
}
if (psql("select to_regclass('public.wallets') is null") === 't') {
  psql(`${readFileSync('supabase/migrations/040_wallet.sql', 'utf8')}\nnotify pgrst, 'reload schema';`);
}
if (psql("select to_regclass('public.road_reports') is null") === 't') {
  psql(`${readFileSync('supabase/migrations/041_road_reports.sql', 'utf8')}\nnotify pgrst, 'reload schema';`);
}
// PIN de exemplo para quem ainda não tem, conferido como na função login (o segredo local é o LOCAL_JWT_SECRET)
const pins = { a: ['+5511900000001', '4826'], b: ['+5511900000002', '5937'] };
for (const [k, [phone, pin]] of Object.entries(pins)) {
  const id = `00000000-0000-4000-8000-00000000000${k}`;
  const sealed = createHmac('sha256', env.LOCAL_JWT_SECRET).update(pin).digest('hex');
  psql(`select public.pin_set(id, '${phone}', '${sealed}', null) from public.profiles p where id = '${id}' and not exists (select 1 from public.pin_logins where user_id = p.id)`);
}
// No lugar do cron de hora em hora (002_cron.sql, que não roda aqui)
psql('select public.enqueue_reminders()');
await ready('rest', 'http://127.0.0.1:54332/');

const server = await createServer({ configFile: 'local/vite.config.js' });
await server.listen();
server.printUrls();
// No lugar do cron de um minuto
setInterval(() => psql('select public.send_scheduled()'), 60000);
console.log(`
  Entre com   (11) 90000-0001, PIN 4826 (Leo)  ou  (11) 90000-0002, PIN 5937 (Ana)
`);
