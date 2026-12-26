-- Como cada pessoa organiza a própria tela. Só muda o que aparece onde: quem pode ver continua nas regras de acesso
alter table public.preferences
  -- Áreas que mostram as coisas dos dois na própria aba; as outras mostram só as minhas e o resto fica em "Sobre nós"
  add column joined_areas text[] not null default '{financas}'
    check (joined_areas <@ array['saude','financas','profissional','social','espiritual','leituras','casa']),
  -- Privacidade sugerida ao criar um registro, por área (private | shared | couple). Área ausente = shared
  add column area_visibility jsonb not null default '{"saude":"private","casa":"couple"}' check (jsonb_typeof(area_visibility) = 'object');
