-- Várias duplas (036): ninguém chega ao que é de outra dupla, por nenhum caminho. Roda depois de rls_test.sql, na mesma sessão
\set ON_ERROR_STOP on
\set a '00000000-0000-0000-0000-00000000000a'
\set c '00000000-0000-0000-0000-0000000000ac'
\set d '00000000-0000-0000-0000-0000000000ad'
\set e '00000000-0000-0000-0000-0000000000ae'
reset role; reset test.uid; reset test.client; reset test.aal;
insert into auth.users values (:'c'), (:'d'), (:'e');
insert into profiles (id, name) values (:'c', 'Ana'), (:'d', 'Leo'), (:'e', 'Bia');
insert into licenses (user_id) values (:'c'), (:'d'), (:'e');
update profiles set space_id = (select space_id from profiles where id = :'c') where id = :'d';

-- Toda tabela é de um espaço, de uma pessoa ou fechada. Tabela nova fora destas listas faz a conferência falhar
select ok(not exists (select 1 from pg_class t where t.relnamespace = 'public'::regnamespace and t.relkind = 'r' and not t.relrowsecurity), 'toda tabela tem regras de acesso ligadas');
select ok((select coalesce(string_agg(t.relname, ', '), '') from pg_class t where t.relnamespace = 'public'::regnamespace and t.relkind = 'r'
  and not (t.relname = any (space_tables()) and exists (select 1 from pg_policies p where p.schemaname = 'public' and p.tablename = t.relname and p.policyname = 'espaco' and p.permissive = 'RESTRICTIVE' and p.cmd = 'ALL')
    and exists (select 1 from pg_trigger g where g.tgrelid = t.oid and g.tgname = 'a_espaco' and g.tgenabled = 'O'))
  and t.relname not in ('spaces','admins','licenses','invites','access_requests','pair_offers','pin_logins','pin_invites', -- fechadas
    'profiles','avatars','messages','scheduled_messages','notifications','push_subscriptions','telegram_links','preferences','active_tabs','place_rules','place_states',
    'assistants','assistant_access','assistant_log','office_agents','office_tasks','chore_logs','trip_points','attachments','alarms','timers','rings','signal_stops')) = '', 'nenhuma tabela ficou sem a separação');
select ok(not exists (select 1 from unnest(array['spaces','admins','licenses','invites','access_requests','pair_offers','pin_logins','pin_invites']) t, unnest(array['anon','authenticated','service_role']) r,
  unnest(array['select','insert','update','delete']) x where has_table_privilege(r, 'public.' || t, x)), 'tabelas de acesso e licença são fechadas para todos');
select ok(not exists (select 1 from pg_proc p where p.pronamespace = 'public'::regnamespace and p.prosecdef and has_function_privilege('anon', p.oid, 'execute') and p.proname <> 'ok'), 'visitante não chama função interna');

-- Um registro "dos dois" em cada tabela, na dupla da Ana
create function pg_temp.sample(t text, who uuid) returns text language sql as $$
  select case
    when t = 'areas' then $q$insert into areas (name, visibility) values ('alvo', 'couple')$q$
    when t = 'topics' then $q$insert into topics (area, title, visibility) values ('casa', 'alvo', 'couple')$q$
    when t = 'topic_items' then $q$insert into topic_items (area, title, visibility) values ('casa', 'alvo', 'couple')$q$
    when t = 'events' then $q$insert into events (title, starts_at, ends_at, visibility) values ('alvo', '2031-01-01 10:00', '2031-01-01 11:00', 'couple')$q$
    when t = 'places' then $q$insert into places (name, lat, lng, visibility) values ('alvo', -10, -10, 'couple')$q$
    when t = 'trips' then $q$select start_trip('alvo', -10, -10, 150, 'carro', -11, -11, 10)$q$
    when t = 'debts' then $q$insert into debts (title, amount, shopping) values ('alvo', 10, true)$q$
    when t = 'debt_items' then $q$insert into debt_items (debt_id, title) select id, 'alvo' from debts where shopping limit 1$q$
    when t = 'incomes' then $q$insert into incomes (title, amount, month) values ('alvo', 10, '2031-01')$q$
    when t = 'finance_imports' then format($q$select finance_import(finance_version(), 'alvo', '[]', '[{"id":"%s","title":"alvo","amount":5,"month":"2031-02"}]', '{}')$q$, gen_random_uuid())
    when t = 'finance_categories' then $q$insert into finance_categories (title) values ('alvo')$q$
    when t = 'accounts' then $q$insert into accounts (title) values ('alvo')$q$
    when t = 'wallets' then $q$insert into wallets (title, opening) values ('alvo', 10)$q$
    when t = 'wallet_moves' then $q$insert into wallet_moves (to_id, title, amount) select id, 'alvo', 5 from wallets$q$
    when t = 'road_reports' then $q$insert into road_reports (kind, note, lat, lng) values ('buraco', 'alvo', -10, -10)$q$
    when t = 'finance_checkups' then $q$insert into finance_checkups (title) values ('alvo')$q$
    when t = 'transactions' then $q$insert into transactions (title, amount) values ('alvo', 1)$q$
    when t = 'bills' then $q$insert into bills (title, due_date) values ('alvo', '2031-01-01')$q$
    when t = 'therapy_notes' then $q$insert into therapy_notes (title) values ('alvo')$q$
    when t = 'important_dates' then $q$insert into important_dates (title, date, visibility) values ('alvo', '2031-01-01', 'couple')$q$
    else format($q$insert into %I (title, visibility) values ('alvo', 'couple')$q$, t) end
$$;
create temp table antes (t text, body text);
grant execute on function public.space_tables() to authenticated; -- só neste banco de teste
set role authenticated; set test.uid = :'c';
do $$ declare t text; begin foreach t in array array['debts'] || array_remove(public.space_tables(), 'debts') loop execute pg_temp.sample(t, null); end loop; end $$;
insert into messages (body) values ('segredo da Ana');
insert into avatars (user_id, image) select :'c', image from (values ('data:image/jpeg;base64,/9j/AAAA')) v(image);
insert into attachments (table_name, record_id, path, name, size) select 'chores', id, :'c' || '/' || gen_random_uuid() || '.pdf', 'a.pdf', 10 from chores;
insert into storage.objects (bucket_id, name) select 'anexos', path from attachments;
insert into storage.objects (bucket_id, name) values ('exams', :'c' || '/e.pdf'), ('chat-files', :'c' || '/' || :'d' || '/' || gen_random_uuid() || '.pdf'), ('chat-audio', :'c' || '/' || :'d' || '/' || gen_random_uuid() || '.webm');
set test.uid = :'d';
select ok((select count(*) from chores) = 1 and (select count(*) from debts) = 1 and (select count(*) from messages) = 1 and (select count(*) from profiles) = 2, 'a dupla divide o que é dos dois');
reset role; reset test.uid;
create function pg_temp.shot() returns table (tb text, corpo text) language plpgsql as $$ declare n text; begin
  foreach n in array public.space_tables() loop return query execute format('select %L::text, coalesce(string_agg(to_jsonb(x)::text, chr(10) order by x.id), '''') from public.%I x where space_id = (select space_id from public.profiles where id = ''00000000-0000-0000-0000-0000000000ac'')', n, n); end loop;
  return query select 'messages', string_agg(to_jsonb(m)::text, '' order by id) from public.messages m where m.body = 'segredo da Ana';
  return query select 'arquivos', string_agg(o.name, '' order by o.name) from storage.objects o where o.name like '00000000-0000-0000-0000-0000000000ac/%';
  return query select 'anexos', string_agg(o.path, '' order by o.path) from public.attachments o where o.path like '00000000-0000-0000-0000-0000000000ac/%';
end $$;
insert into antes select * from pg_temp.shot();
select ok((select count(*) from antes where body = '') = 0, 'há um alvo em cada tabela');

create function pg_temp.linha(p_t text) returns jsonb language sql as $$ select l::jsonb from antes a, regexp_split_to_table(a.body, chr(10)) l where a.t = p_t and l like '%"alvo"%' limit 1 $$;
create function pg_temp.alvo(p_t text) returns text language sql as $$ select pg_temp.linha(p_t)->>'id' $$;
select ok((select count(*) from unnest(space_tables()) t where pg_temp.alvo(t) is null) = 0, 'e o teste sabe o id de cada um');
-- Invasão: pessoa de outra dupla, pessoa sozinha, admin e assistente com acesso total
create function pg_temp.invade(who text) returns void language plpgsql as $$
declare t text; n int; s uuid := current_setting('test.alvo')::uuid; id_of uuid; col text;
begin
  foreach t in array public.space_tables() loop
    execute format('select count(*) from public.%I where space_id = $1', t) into n using s;
    if n > 0 then raise exception 'FALHOU: % leu %', who, t; end if;
    begin execute format('update public.%I set %I = %L where space_id = $1', t, case when t = 'places' or t = 'areas' then 'name' when t = 'road_reports' then 'note' else 'title' end, 'hack') using s; get diagnostics n = row_count;
      if n > 0 then raise exception 'FALHOU: % mudou %', who, t; end if;
    exception when insufficient_privilege or undefined_column then null; end;
    begin execute format('delete from public.%I where space_id = $1', t) using s; get diagnostics n = row_count;
      if n > 0 then raise exception 'FALHOU: % apagou %', who, t; end if;
    exception when insufficient_privilege then null; end;
    -- Gravar dentro do espaço alheio: ou é recusado, ou o banco põe no espaço de quem gravou
    begin execute format('insert into public.%1$I select (jsonb_populate_record(null::public.%1$I, $1)).*', t) using pg_temp.linha(t) || jsonb_build_object('id', gen_random_uuid());
    exception when others then null; end;
    execute format('select count(*) from public.%I where space_id = $1', t) into n using s;
    if n > 0 then raise exception 'FALHOU: % gravou em %', who, t; end if;
  end loop;
  select count(*) into n from public.messages where body = 'segredo da Ana'; if n > 0 then raise exception 'FALHOU: % leu mensagem', who; end if;
  select count(*) into n from public.profiles where id in ('00000000-0000-0000-0000-0000000000ac', '00000000-0000-0000-0000-0000000000ad'); if n > 0 then raise exception 'FALHOU: % viu o perfil', who; end if;
  select count(*) into n from public.avatars where user_id = '00000000-0000-0000-0000-0000000000ac'; if n > 0 then raise exception 'FALHOU: % viu a foto', who; end if;
  select count(*) into n from public.attachments where path like '00000000-0000-0000-0000-0000000000ac/%'; if n > 0 then raise exception 'FALHOU: % viu anexo', who; end if;
  select count(*) into n from public.trip_points p where p.lat = -11; if n > 0 then raise exception 'FALHOU: % viu percurso', who; end if;
  select count(*) into n from storage.objects where name like '00000000-0000-0000-0000-0000000000ac/%'; if n > 0 then raise exception 'FALHOU: % viu arquivo', who; end if;
  delete from storage.objects where name like '00000000-0000-0000-0000-0000000000ac/%'; get diagnostics n = row_count; if n > 0 then raise exception 'FALHOU: % apagou arquivo', who; end if;
  raise notice 'ok: % não lê, muda, apaga nem grava em nenhuma das % tabelas, nem nos arquivos', who, cardinality(public.space_tables());
end $$;
grant select on antes to authenticated;
select set_config('test.alvo', (select space_id::text from profiles where id = :'c'), false);
insert into admins values (:'a');
insert into assistants (user_id, client_id, all_areas, health, can_write, can_edit, calendar, calendar_delete) values (:'e', 'inv', true, true, true, true, true, true);
create function pg_temp.tenta(sql text, m text) returns void language plpgsql as $$ begin execute sql; raise notice 'ok: %', m; exception when others then raise notice 'ok: % (%)', m, left(sqlerrm, 50); end $$;


begin; set local role authenticated;
set local test.uid = :'a'; select pg_temp.invade('o admin');
set local test.uid = :'e'; select pg_temp.invade('quem está sozinho');
set local test.client = 'inv'; select pg_temp.invade('assistente de fora');
rollback;
begin; set local role authenticated; set local test.uid = '00000000-0000-0000-0000-0000000000ff'; select pg_temp.invade('conta sem perfil'); rollback;
select ok(not exists (select * from pg_temp.shot() except select * from antes) and not exists (select * from antes except select * from pg_temp.shot()), 'e nada mudou na dupla da Ana');

-- Funções internas, com os ids certos na mão
set role authenticated; set test.uid = :'e';
select pg_temp.recusa(format('select delete_event(%L)', pg_temp.alvo('events')), 'não apaga evento de outra dupla', 'não encontrado');
select pg_temp.recusa(format('select finance_import(finance_version(), %L, %L, %L, %L)', 'x', format('[{"id":"%s","title":"hack","amount":1}]', pg_temp.alvo('debts')), '[]', '{}'), 'importar não sobrescreve dívida de outra dupla', 'inválida');
select pg_temp.recusa(format('select finance_import(finance_version(), %L, %L, %L, array[%L]::uuid[])', 'x', '[]', '[]', pg_temp.alvo('debts')), 'nem apaga', 'inválida');
select pg_temp.recusa(format('select finance_undo_import(%L)', pg_temp.alvo('finance_imports')), 'nem desfaz importação', 'não encontrada');
select pg_temp.recusa(format('select shopping_copy(%L, null)', pg_temp.alvo('debts')), 'nem copia lista de compras', 'não existe mais');
select pg_temp.recusa(format('insert into debt_items (debt_id, title) values (%L, %L)', pg_temp.alvo('debts'), 'x'), 'nem põe item na lista', 'não existe mais');
select pg_temp.recusa(format('select end_trip(%L)', pg_temp.alvo('trips')), 'nem encerra trajeto', 'já terminou');
select ok(send_position(-10, -10, 10, pg_temp.alvo('trips')::uuid) = 'none', 'nem mexe na posição de outro trajeto');
select pg_temp.recusa(format('insert into place_rules (place_id, message) values (%L, %L)', pg_temp.alvo('places'), 'x'), 'nem cria automação em lugar de outra dupla', 'row-level security');
select pg_temp.recusa(format('insert into topic_items (topic_id, title, visibility) values (%L, %L, %L)', pg_temp.alvo('topics'), 'x', 'couple'), 'nem registra em tópico alheio', 'Tópico não encontrado');
select pg_temp.recusa(format('insert into topics (area, title, visibility) values (%L, %L, %L)', pg_temp.alvo('areas'), 'x', 'couple'), 'nem cria tópico em área alheia', 'Área não encontrada');
select pg_temp.recusa(format('insert into attachments (table_name, record_id, path, name, size) values (%L, %L, %L, %L, 1)', 'chores', pg_temp.alvo('chores'), :'e' || '/' || gen_random_uuid() || '.pdf', 'x'), 'nem anexa em registro alheio', 'row-level security');
select pg_temp.recusa(format('insert into messages (body, recipient_id) values (%L, %L)', 'x', :'c'), 'nem manda mensagem para outra dupla', 'row-level security');
select pg_temp.recusa(format('insert into scheduled_messages (body, recipient_id, send_at) values (%L, %L, now() + interval %L)', 'x', :'c', '1 hour'), 'nem agenda', 'row-level security');
select pg_temp.recusa(format('insert into storage.objects (bucket_id, name) values (%L, %L)', 'chat-files', :'e' || '/' || :'c' || '/' || gen_random_uuid() || '.pdf'), 'nem envia arquivo', 'row-level security');
select pg_temp.recusa(format('select export_area(%L)', pg_temp.alvo('areas')), 'nem baixa backup de área alheia', 'não encontrada');
select ok((export_area('casa')->>'records')::int = 0 and (finance_data()->>'debts') = '[]', 'backup e finanças só trazem o próprio espaço');
select delete_area('casa', 0); select delete_area('financas', 0);
select ok((select count(*) from areas) = 5, 'apagar uma área original apaga só a sua');
insert into preferences (user_id) values (:'e');
insert into bills (title, due_date, linked_to) values ('isca', '2030-05-10', array[:'c', :'e']::uuid[]);
insert into chores (title, visibility, due_date, assignee) values ('isca', 'couple', '2030-05-10', :'c');
set test.client = 'inv';
select pg_temp.recusa(format('select assistant_complete(%L, %L)', 'chores', pg_temp.alvo('chores')), 'assistente não conclui tarefa de outra dupla', 'não encontrado');
select pg_temp.recusa(format('select assistant_complete(%L, %L)', 'bills', pg_temp.alvo('bills')), 'nem conta', 'não encontrado');
select pg_temp.recusa(format('select assistant_edit(%L, %L, %L)', 'bills', pg_temp.alvo('bills'), '{"title":"hack"}'), 'nem edita', 'não encontrado');
select pg_temp.recusa(format('select assistant_edit(%L, %L, %L)', 'tasks', pg_temp.alvo('tasks'), '{"title":"hack"}'), 'nem o que é dos dois', 'não encontrado');
select pg_temp.recusa(format('select assistant_create(%L, %L)', 'topic_items', format('{"title":"x","topic_id":"%s"}', pg_temp.alvo('topics'))), 'nem registra em tópico', 'não encontrado');
select pg_temp.recusa(format('select assistant_create(%L, %L)', 'bills', format('{"title":"x","due_date":"2031-01-01","linked_to":["%s"]}', :'c')), 'nem cita pessoa de fora');
select pg_temp.recusa(format('select assistant_create_topic(%L, %L)', pg_temp.alvo('areas'), 'x'), 'nem cria tópico', 'não');
select pg_temp.recusa(format('select calendar_delete(%L, 1)', pg_temp.alvo('events')), 'nem apaga evento', 'não encontrado');
select pg_temp.recusa(format('select calendar_confirm(%L, 1, %L)', pg_temp.alvo('events'), 'g'), 'nem confirma', 'não existe mais');
select ok(calendar_list('2030-12-01', '2031-02-01') = '[]' and calendar_queue() = '[]', 'nem vê a agenda');
reset test.client;
select chat_read(:'c');
reset role; reset test.uid; delete from notifications;
select enqueue_reminders('2030-05-10 12:00-03');
select ok((select count(*) from notifications where user_id = :'c' and body like '%isca%') = 0 and (select count(*) from notifications where user_id = :'e' and body like '%isca%') = 2, 'lembrete não chega a quem é de outra dupla');
select ok(not exists (select * from pg_temp.shot() except select * from antes) and not exists (select * from antes except select * from pg_temp.shot()), 'e a dupla da Ana segue intacta');
set role authenticated; set test.uid = :'c'; select end_trip(pg_temp.alvo('trips')::uuid); reset role; reset test.uid;
select ok((select count(*) from notifications where user_id not in (:'c', :'d') and title like 'Ana %') = 0 and (select count(*) from notifications where user_id = :'d' and title like 'Ana %') = 1, 'aviso de trajeto só vai para a dupla');

-- ---------- Licença ----------
set role authenticated; set test.uid = :'e';
select pg_temp.recusa($$select admin_overview()$$, 'só o admin vê as pessoas', 'Sem acesso');
select pg_temp.recusa(format('select admin_license(%L, true, null, true)', :'e'), 'ninguém muda a própria licença', 'Sem acesso');
select pg_temp.recusa(format('select admin_pair(%L, %L)', :'e', :'a'), 'nem se liga a alguém', 'Sem acesso');
select pg_temp.recusa(format('select admin_invite(%L, %L, null, true)', '+5511912345678', 'X'), 'nem convida como admin', 'Sem acesso');
select pg_temp.recusa($$select admin_unpair('00000000-0000-0000-0000-0000000000ad')$$, 'nem desfaz dupla alheia', 'Sem acesso');
select pg_temp.recusa($$insert into admins values (auth.uid())$$, 'nem vira admin', 'permission denied');
select pg_temp.recusa($$update licenses set until = null$$, 'nem mexe na tabela de licenças', 'permission denied');
select pg_temp.recusa($$update profiles set space_id = current_setting('test.alvo')::uuid$$, 'nem muda de espaço', 'permission denied');
select pg_temp.recusa($$select move_person(auth.uid(), current_setting('test.alvo')::uuid, false)$$, 'nem pela função', 'permission denied');
select pg_temp.recusa($$select invite_accept('+5511912345678', 'x', 'x', auth.uid())$$, 'nem aceita convite direto', 'permission denied');
select pg_temp.recusa($$select people_of(current_setting('test.alvo')::uuid)$$, 'nem lista quem é de um espaço', 'permission denied');
select pg_temp.recusa($$select licensed('00000000-0000-0000-0000-0000000000ac')$$, 'nem consulta licença alheia', 'permission denied');
select pg_temp.recusa($$select invite_partner('+5511912345678', 'Rui')$$, 'sem vaga não convida', 'não inclui');
set test.uid = :'a'; set test.client = 'x';
select pg_temp.recusa($$select admin_overview()$$, 'assistente do admin não administra', 'Sem acesso');
reset test.client;
select ok((select array_agg(distinct k order by k) from jsonb_array_elements(admin_overview()->'users') u, jsonb_object_keys(u) k)
  = array['active','admin','can_invite','created_at','id','licensed','name','offer','partner','phone','until'], 'o admin vê só pessoa, telefone, licença e dupla');
select pg_temp.recusa(format('select admin_license(%L, false, null, true)', :'a'), 'o admin não se tranca para fora', 'não vence');
select admin_license(:'e', true, (now() at time zone 'America/Sao_Paulo')::date - 1, true);
set test.uid = :'e';
select ok(not (pin_status()->>'licensed')::boolean and (select count(*) from bills) = 1, 'licença vencida: ainda consulta');
do $$ declare t text; begin foreach t in array public.space_tables() loop
  begin execute pg_temp.sample(t, null); raise exception 'FALHOU: sem licença gravou em %', t; exception when others then if sqlerrm not like '%licença está inativa%' and sqlerrm not like '%mudaram%' then raise exception 'FALHOU: % em %', sqlerrm, t; end if; end;
end loop; raise notice 'ok: sem licença não cria nada'; end $$;
select pg_temp.recusa($$update bills set title = 'x'$$, 'nem muda', 'licença está inativa');
select pg_temp.recusa($$delete from bills$$, 'nem apaga', 'licença está inativa');
select pg_temp.recusa($$select delete_area('saude', 0)$$, 'nem pela função', 'licença está inativa');
select pg_temp.recusa(format('insert into storage.objects (bucket_id, name) values (%L, %L)', 'exams', :'e' || '/x.pdf'), 'nem envia arquivo', 'row-level security');
select pg_temp.recusa($$select invite_partner('+5511912345678', 'Rui')$$, 'nem convida', 'não inclui');
set test.client = 'inv'; select pg_temp.recusa($$select assistant_create('tasks', '{"title":"x"}')$$, 'nem o assistente dela grava', 'licença está inativa'); reset test.client;
update profiles set name = 'Bia S.' where id = :'e'; update preferences set push = false;
select ok((select name from profiles where id = auth.uid()) = 'Bia S.' and export_area('saude') is not null, 'mas ajusta o próprio perfil e baixa backup');
set test.uid = :'a'; select admin_license(:'e', false, null, true); set test.uid = :'e';
select pg_temp.recusa($$insert into tasks (title) values ('x')$$, 'suspensa também só consulta', 'licença está inativa');
set test.uid = :'a'; select admin_license(:'e', true, null, true);

-- ---------- Convites e pedidos ----------
set test.uid = :'e';
select set_config('test.cod', invite_partner('+5511912345678', 'Rui')->>'code', false);
select ok(length(current_setting('test.cod')) = 12 and pin_status()->'invite'->>'name' = 'Rui', 'com vaga, convida e recebe o código');
reset role; insert into pin_logins (user_id, phone, pin_hash) values (:'c', '+5511900000099', 'x');
set role authenticated;
select ok(invite_partner('+5511900000099', 'Y') ? 'error' and (pin_status()->'invite'->>'name') = 'Rui', 'telefone já usado não é convidado e não troca o convite');
reset role; insert into auth.users values ('00000000-0000-0000-0000-0000000000b1');
set role service_role;
select ok(not invite_check('+5511912345678', 'ERRADO') and not invite_accept('+5511912345678', 'ERRADO', 's', '00000000-0000-0000-0000-0000000000b1'), 'código errado não entra');
select ok(not invite_check('+5511911111111', current_setting('test.cod')), 'nem o código de outro telefone');
select ok(invite_accept('+5511912345678', current_setting('test.cod'), 's', '00000000-0000-0000-0000-0000000000b1'), 'código certo cria a conta');
select ok(not invite_accept('+5511912345678', current_setting('test.cod'), 's', '00000000-0000-0000-0000-0000000000b1'), 'e só uma vez');
reset role; set role authenticated; set test.uid = '00000000-0000-0000-0000-0000000000b1';
select ok((select count(*) from profiles) = 2 and (select count(*) from bills) = 1 and (pin_status()->>'licensed')::boolean, 'quem foi convidado divide o espaço de quem convidou');
set test.uid = :'e'; select pg_temp.recusa($$select invite_partner('+5511912345670', 'Z')$$, 'não cabe uma terceira pessoa', 'duas pessoas');
reset role; select pg_temp.recusa(format('update profiles set space_id = %L where id = %L', current_setting('test.alvo'), :'e'), 'nem direto no banco', 'duas pessoas');
set role service_role;
select request_access('+5511922222221', 'Novo', 'ip1'); select request_access('+5511922222221', 'Outro nome', 'ip2'); select request_access('+5511900000099', 'Já tem', 'ip2');
select request_access('+5511922222222', 'N2', 'ip1'); select request_access('+5511922222223', 'N3', 'ip1'); select request_access('+5511922222224', 'N4', 'ip1');
reset role; set role authenticated; set test.uid = :'a';
select ok((select string_agg(r->>'name', ',' order by r->>'name') from jsonb_array_elements(admin_overview()->'requests') r) = 'N2,N3,Novo', 'pedido entra uma vez por telefone, sem revelar conta existente, e até 3 por origem ao dia');
select ok((select count(*) from notifications where title = 'Pedido de acesso') = 3, 'e avisa o admin');
select set_config('test.cod', admin_invite('+5511922222221', 'Novo', current_date + 30, false), false);
select ok(jsonb_array_length(admin_overview()->'requests') = 2 and jsonb_array_length(admin_overview()->'invites') = 1, 'aprovar troca o pedido pelo convite');
reset role; insert into auth.users values ('00000000-0000-0000-0000-0000000000b2');
update invites set failures = 5; set role service_role;
select ok(not invite_check('+5511922222221', current_setting('test.cod')), '5 erros anulam o código');
reset role; update invites set failures = 0, expires_at = now() - interval '1 minute'; set role service_role;
select ok(not invite_check('+5511922222221', current_setting('test.cod')), 'código vencido não entra');
reset role; update invites set expires_at = now() + interval '1 day'; set role service_role;
select ok(invite_accept('+5511922222221', current_setting('test.cod'), 's', '00000000-0000-0000-0000-0000000000b2'), 'aprovado entra');
reset role; set role authenticated; set test.uid = '00000000-0000-0000-0000-0000000000b2';
select ok((select count(*) from profiles) = 1 and (select count(*) from areas) = 7 and pin_status()->>'until' = (current_date + 30)::text, 'começa sozinho, com as áreas originais e o prazo definido');

-- ---------- Ligar e separar ----------
insert into chores (title, visibility) values ('minha antiga', 'couple'); insert into bills (title, due_date) values ('conta antiga', '2031-01-01');
insert into areas (id, name, visibility) values ('00000000-0000-0000-0000-0000000000f1', 'Projeto', 'couple');
insert into topics (id, area, title, visibility) values ('00000000-0000-0000-0000-0000000000f2', '00000000-0000-0000-0000-0000000000f1', 'Etapas', 'couple');
insert into topic_items (topic_id, title, visibility) values ('00000000-0000-0000-0000-0000000000f2', 'etapa antiga', 'couple');
reset role; insert into auth.users values ('00000000-0000-0000-0000-0000000000b3'); insert into profiles (id, name) values ('00000000-0000-0000-0000-0000000000b3', 'Gil'); insert into licenses (user_id) values ('00000000-0000-0000-0000-0000000000b3');
set role authenticated; set test.uid = '00000000-0000-0000-0000-0000000000b3'; insert into bills (title, due_date) values ('conta do Gil', '2031-01-01');
set test.uid = :'a'; select pg_temp.recusa(format('select admin_pair(%L, %L)', '00000000-0000-0000-0000-0000000000b2', :'c'), 'não liga a quem já tem dupla', 'ainda não têm dupla');
select admin_pair('00000000-0000-0000-0000-0000000000b2', '00000000-0000-0000-0000-0000000000b3');
set test.uid = '00000000-0000-0000-0000-0000000000b2'; select ok(not answer_pair(true) and (select count(*) from profiles) = 1, 'o admin sozinho não junta: faltando um aceite, nada é dividido');
set test.uid = '00000000-0000-0000-0000-0000000000b3'; select answer_pair(true); select ok((select count(*) from profiles) = 2, 'com os dois aceites, a dupla se forma');
select ok((select count(*) from chores) + (select count(*) from topics) + (select count(*) from topic_items) + (select count(*) from areas where name = 'Projeto') = 0, 'o que a pessoa tinha antes continua só dela');
select ok((select string_agg(title, ',') from bills) = 'conta do Gil', 'as finanças antigas dela não se misturam');
insert into chores (title, visibility) values ('do Gil', 'couple');
insert into topics (id, area, title, visibility) values ('00000000-0000-0000-0000-0000000000f3', 'casa', 'Juntos', 'couple'); insert into topic_items (topic_id, title, visibility) values ('00000000-0000-0000-0000-0000000000f3', 'item do Gil', 'couple');
insert into places (name, lat, lng, visibility) values ('Casa G', 1, 1, 'couple');
set test.uid = '00000000-0000-0000-0000-0000000000b2';
select ok((select count(*) from chores) = 2 and (select visibility from chores where title = 'minha antiga') = 'private' and (select count(*) from topic_items where title = 'etapa antiga') = 1, 'ela mesma continua vendo tudo o que é dela');
insert into topic_items (topic_id, title, visibility) values ('00000000-0000-0000-0000-0000000000f3', 'item da Nova', 'couple'); insert into chores (title, visibility) values ('nova dos dois', 'couple');
insert into place_rules (place_id, message) select id, 'oi' from places where name = 'Casa G';
insert into scheduled_messages (body, send_at) values ('depois', now() + interval '1 hour');
select leave_pair();
select ok((select count(*) from profiles) = 1 and (select count(*) from chores) = 2 and (select string_agg(title, ',') from bills) = 'conta antiga', 'ao sair, leva o que criou e reencontra as finanças antigas');
select ok((select string_agg(title, ',') from topic_items where title like 'item%') = 'item da Nova' and (select count(*) from topics where title = 'Juntos') = 1, 'tópico usado pelos dois se divide');
select ok((select count(*) from place_rules) + (select count(*) from scheduled_messages) + (select count(*) from places) = 0, 'automação e mensagem agendada entre os dois acabam');
select pg_temp.recusa(format('insert into messages (body, recipient_id) values (%L, %L)', 'x', '00000000-0000-0000-0000-0000000000b3'), 'e a conversa se fecha', 'row-level security');
set test.uid = '00000000-0000-0000-0000-0000000000b3';
select ok((select string_agg(title, ',') from chores) = 'do Gil' and (select string_agg(title, ',') from topic_items) = 'item do Gil' and (select string_agg(title, ',') from bills) = 'conta do Gil' and (select count(*) from profiles) = 1, 'quem ficou não vê mais nada da outra pessoa');
select pg_temp.recusa($$select leave_pair()$$, 'sozinho não há o que desfazer', 'Não há dupla');
-- A dupla já existente também se separa, e o convidado acompanha quem o criou
set test.uid = :'a'; select leave_pair();
select ok((select count(*) from profiles where guest_of is null) = 1 and (select count(*) from profiles where guest_of is not null) = 1, 'depois de separar, a conta de teste segue com quem a criou');
reset role; select ok(not exists (select * from pg_temp.shot() where tb in ('chores','bills','events','debts','topics') except select * from antes), 'no fim, a dupla da Ana continua igual');
