-- Avisos do caminho (041). Roda depois de wallet_test.sql. Ana (c) e Leo (d) são uma dupla; Bia (e) está sozinha
\set c '00000000-0000-0000-0000-0000000000ac'
\set d '00000000-0000-0000-0000-0000000000ad'
\set e '00000000-0000-0000-0000-0000000000ae'
\set r1 '00000000-0000-0000-0000-00000000e001'
\set r2 '00000000-0000-0000-0000-00000000e002'
\set r3 '00000000-0000-0000-0000-00000000e003'
reset role; reset test.client; reset test.aal; delete from road_reports; set role authenticated; set test.uid = :'c';
insert into road_reports (id, kind, note, lat, lng) values (:'r1', 'buraco', '  fundo, à direita ', -10, -20);
insert into road_reports (id, kind, lat, lng, seen_at) values (:'r2', 'acidente', -10, -20, now() - interval '1 hour');
select ok((select note = 'fundo, à direita' and expires_at is null and owner_id = :'c' from road_reports where id = :'r1'), 'buraco fica até alguém resolver');
select ok((select expires_at = seen_at + interval '3 hours' and seen_at < created_at from road_reports where id = :'r2'), 'acidente tem prazo, contado de quando foi visto');
insert into road_reports (id, kind, lat, lng, seen_at, note) values (:'r3', 'radar', 0, 0, now() + interval '2 days', ' ');
select ok((select seen_at <= now() and expires_at = seen_at + interval '4 hours' and note is null from road_reports where id = :'r3'), 'relógio adiantado não estica o prazo');
insert into road_reports (kind, lat, lng) values ('alagamento', 0, 0);
select ok((select expires_at = seen_at + interval '1 day' from road_reports where kind = 'alagamento'), 'alagamento dura um dia');
select pg_temp.recusa(format('insert into road_reports (id, kind, lat, lng) values (%L, %L, 0, 0)', :'r1', 'obra'), 'reenviar o mesmo não repete', 'duplicate key');
select pg_temp.recusa($$insert into road_reports (kind, lat, lng) values ('x', 0, 0)$$, 'tipo desconhecido não entra', 'check');
select pg_temp.recusa($$insert into road_reports (kind, lat, lng) values ('obra', 91, 0)$$, 'nem ponto impossível', 'check');
select pg_temp.recusa($$insert into road_reports (kind, lat, lng, note) values ('obra', 0, 0, repeat('a', 201))$$, 'nem observação comprida', 'check');
select pg_temp.recusa(format('insert into road_reports (kind, lat, lng, owner_id) values (%L, 0, 0, %L)', 'obra', :'d'), 'ninguém marca em nome do outro', 'permission denied');
select pg_temp.recusa($$insert into road_reports (kind, lat, lng, expires_at) values ('acidente', 0, 0, null)$$, 'nem escolhe o prazo', 'permission denied');
select pg_temp.recusa($$update road_reports set lat = 1$$, 'o ponto não muda depois', 'permission denied');

set test.uid = :'d';
select ok((select count(*) from road_reports) = 4, 'a outra pessoa da dupla vê');
update road_reports set note = 'tampado em parte' where id = :'r1';
update road_reports set resolved_at = '2001-01-01' where id = :'r1';
select ok((select resolved_at > now() - interval '1 minute' and note = 'tampado em parte' and owner_id = :'c' from road_reports where id = :'r1'), 'anota e resolve, com a hora do banco');
update road_reports set resolved_at = null where id = :'r1'; select ok((select resolved_at is null from road_reports where id = :'r1'), 'e reabre');
delete from road_reports where id = :'r3'; select ok((select count(*) from road_reports) = 3, 'e apaga');

create function pg_temp.fora(who text) returns void language plpgsql as $$ declare n int; begin
  select count(*) into n from road_reports; if n > 0 then raise exception 'FALHOU: % vê os avisos do caminho', who; end if;
  update road_reports set resolved_at = now(); get diagnostics n = row_count; if n > 0 then raise exception 'FALHOU: % resolve', who; end if;
  delete from road_reports; get diagnostics n = row_count; if n > 0 then raise exception 'FALHOU: % apaga', who; end if;
  raise notice 'ok: % não vê, não resolve nem apaga', who;
end $$;
set test.uid = :'e'; select pg_temp.fora('outro espaço');
set test.uid = :'c'; set test.client = 'conv'; select pg_temp.fora('assistente');
select pg_temp.recusa($$insert into road_reports (kind, lat, lng) values ('obra', 0, 0)$$, 'nem marca', 'row-level security'); reset test.client;
reset role; update profiles set guest_of = :'c' where id = :'e'; set role authenticated; set test.uid = :'e';
select pg_temp.fora('convidado'); select pg_temp.recusa($$insert into road_reports (kind, lat, lng) values ('obra', 0, 0)$$, 'nem marca', 'row-level security');
reset role; update profiles set guest_of = null where id = :'e'; update licenses set active = false where user_id = :'d'; set role authenticated; set test.uid = :'d';
select ok((select count(*) from road_reports) = 3, 'com a licença suspensa, dá para consultar');
select pg_temp.recusa($$insert into road_reports (kind, lat, lng) values ('obra', 0, 0)$$, 'mas não marcar', 'licença');
select pg_temp.recusa($$update road_reports set resolved_at = now()$$, 'nem resolver', 'licença'); select pg_temp.recusa($$delete from road_reports$$, 'nem apagar', 'licença');
select pg_temp.recusa($$select tidy_reports()$$, 'ninguém chama a limpeza', 'permission denied');
reset role; update licenses set active = true where user_id = :'d'; set role anon;
select pg_temp.recusa($$select * from road_reports$$, 'visitante não vê', 'permission denied');

-- Separar e juntar: cada um leva o que marcou, e o que já tinha antes não passa a ser dos dois
reset role; set role authenticated; set test.uid = :'d'; insert into road_reports (kind, note, lat, lng) values ('obra', 'do Leo', 0, 0);
reset role; reset test.uid; select set_config('test.par', (select space_id::text from profiles where id = :'c'), false), set_config('test.leo', (select home_id::text from profiles where id = :'d'), false);
select move_person(:'d', current_setting('test.leo')::uuid, false);
set role authenticated; set test.uid = :'d'; select ok((select string_agg(note, ',') from road_reports) = 'do Leo', 'ao separar, leva o que marcou');
set test.uid = :'c'; select ok((select count(*) from road_reports) = 3 and not exists (select 1 from road_reports where note = 'do Leo'), 'e o resto fica com quem marcou');
reset role; reset test.uid; select move_person(:'d', current_setting('test.par')::uuid, true);
set role authenticated; set test.uid = :'c'; select ok(not exists (select 1 from road_reports where note = 'do Leo'), 'ao entrar na dupla, o que já tinha não é mostrado à outra pessoa');

reset role; reset test.uid; update road_reports set resolved_at = now() where id = :'r1';
select tidy_reports(); select ok((select count(*) from road_reports where space_id = current_setting('test.par')::uuid) = 3, 'a limpeza poupa o que ainda vale');
alter table road_reports disable trigger user; update road_reports set resolved_at = now() - interval '31 days' where id = :'r1'; update road_reports set expires_at = now() - interval '1 minute' where id = :'r2'; alter table road_reports enable trigger user;
select tidy_reports(); select ok((select count(*) from road_reports where id in (:'r1', :'r2')) = 0, 'e leva os vencidos e os resolvidos há mais de 30 dias');
