-- A rota tem prioridade sobre a automação: quem está em rota para um lugar gera só o aviso de chegada da rota.
-- É o mesmo lugar quando o destino fica a até 150 m dele (ou dentro do raio, se for menor). Automação de saída e de outros lugares não muda.
-- Igual à 018, com going e came a mais
create or replace function public.send_position(p_lat double precision, p_lng double precision, p_accuracy real, p_trip uuid default null)
returns text language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  who text; t public.trips; prev public.trip_points; r record; ru record; was boolean; is_in boolean; going boolean; came boolean; gap timestamptz;
  local timestamp := now() at time zone 'America/Sao_Paulo';
  result text := 'none';
begin
  if not public.is_member() then raise exception 'Sem acesso'; end if;
  if p_lat is null or p_lng is null or p_accuracy is null or p_lat not between -90 and 90 or p_lng not between -180 and 180 or p_accuracy < 0 then raise exception 'Posição inválida'; end if;
  perform pg_advisory_xact_lock(hashtext('local:' || me));
  select name into who from public.profiles where id = me;

  if p_trip is not null then
    select * into t from public.trips where id = p_trip and owner_id = me;
    result := coalesce(t.status, 'none');
    if t.status = 'active' then
      -- Leitura precisa e dentro do raio = chegou
      if p_accuracy <= 150 and public.meters(p_lat, p_lng, t.dest_lat, t.dest_lng) <= t.dest_radius then
        if t.last_at < now() - interval '5 minutes' then gap := t.last_at; end if;
        perform public.close_trip(t.id, 'arrived', gap);
        perform public.notify(array_remove(public.everyone(), me), who || ' chegou',
          case when gap is null then 'Chegou em ' || t.dest_name || ' às ' || to_char(local, 'HH24:MI') || '.'
            else 'Já está em ' || t.dest_name || '. Confirmado às ' || to_char(local, 'HH24:MI') || ', depois de um tempo sem sinal.' end,
          '/localizacao?trajeto=' || t.id);
        perform public.dispatch_now();
        result := 'arrived';
      else
        update public.trips set lat = p_lat, lng = p_lng, accuracy = p_accuracy, last_at = now() where id = t.id;
        select * into prev from public.trip_points where trip_id = t.id order by id desc limit 1;
        if p_accuracy <= 150 and (prev.id is null or public.meters(prev.lat, prev.lng, p_lat, p_lng) > 20) then
          insert into public.trip_points (trip_id, lat, lng) values (t.id, p_lat, p_lng);
        end if;
      end if;
    end if;
  end if;

  if p_accuracy <= 150 then
    for r in select p.*, public.meters(p_lat, p_lng, p.lat, p.lng) as dist from public.places p
      where (p.owner_id = me or p.visibility = 'couple') and exists (select 1 from public.place_rules x where x.place_id = p.id and x.owner_id = me and x.active)
    loop
      -- A folga na saída evita entrar e sair repetido na borda
      is_in := case when r.dist <= r.radius then true when r.dist > r.radius + greatest(50, p_accuracy) then false end;
      continue when is_in is null;
      select coalesce(bool_or(x.status = 'active'), false), coalesce(bool_or(x.status = 'arrived'), false) into going, came from public.trips x
        where x.owner_id = me and (x.status = 'active' or x.status = 'arrived' and x.ended_at > now() - interval '10 minutes')
        and public.meters(x.dest_lat, x.dest_lng, r.lat, r.lng) <= least(r.radius, 150);
      -- Em rota para cá: quem avisa é a rota. Nada é guardado, para a automação valer se a rota for encerrada antes de chegar
      continue when is_in and going;
      select inside into was from public.place_states where user_id = me and place_id = r.id;
      insert into public.place_states (user_id, place_id, inside) values (me, r.id, is_in) on conflict (user_id, place_id) do update set inside = excluded.inside;
      -- A primeira leitura só registra onde a pessoa está
      continue when was is null or was = is_in;
      -- A rota acabou de avisar esta chegada
      continue when is_in and came;
      for ru in select * from public.place_rules where place_id = r.id and owner_id = me and active
        and event = case when is_in then 'arrive' else 'leave' end
        and extract(dow from local)::int = any (days)
        and (from_time is null or case when from_time <= to_time then local::time between from_time and to_time else local::time >= from_time or local::time <= to_time end)
        and (last_fired_at is null or last_fired_at < now() - interval '10 minutes')
      loop
        update public.place_rules set last_fired_at = now() where id = ru.id;
        -- Vai como mensagem da conversa, e o gatilho de messages avisa a outra pessoa
        if public.chat_partner() is not null then
          insert into public.messages (sender_id, body) values (me, trim(ru.message));
        end if;
      end loop;
    end loop;
  end if;
  return result;
end $$;
