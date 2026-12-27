// Tour do Lumus: o que existe e o que esta pessoa pode usar. Tela nova entra aqui (tests/tour.test.js confere)
// need: 'member' (não é convidado), 'partner' (divide o espaço), 'talk' (tem com quem conversar), 'invite' (vaga para convidar), 'admin' (só aparece para ele)
// Item da lista: texto, ou [texto, need]. write: muda alguma coisa, então a licença inativa limita
export const STEPS = [
  { id: 'hoje', icon: 'hoje', color: '#3B3491', to: '/', need: 'member', title: 'Hoje', text: 'O resumo do seu dia, para abrir de manhã e saber o que vem pela frente.',
    points: ['Deslize os cartões para ver os próximos dias.', 'Conclua tarefas dos próximos 7 dias ali mesmo.', 'Use os atalhos para abrir cada parte do Lumus.'] },
  { id: 'agenda', icon: 'agenda', color: '#17684B', to: '/agenda', need: 'member', write: true, title: 'Agenda', text: 'Seus compromissos no calendário do mês, com lembretes.',
    points: ['Crie eventos com ícone, local e repetição.', 'Escolha quando ser lembrado: na hora, minutos ou dias antes.', ['Marque um evento como dos dois, e os dois são avisados.', 'partner']] },
  { id: 'mensagens', icon: 'mensagens', color: '#1F5FA8', to: '/mensagens', need: 'talk', write: true, title: 'Mensagens', text: 'Uma conversa só de vocês. Nenhum assistente de IA tem acesso.',
    points: ['Mande áudios, fotos e documentos.', 'Responda a uma mensagem específica: deslize para a direita ou use a seta ao lado dela.', 'Mande a sua localização.', ['Mande uma rota, para a pessoa acompanhar você até o destino.', 'member'], ['Agende uma mensagem para sair sozinha.', 'member'], ['Apague mensagens para os dois.', 'member']] },
  { id: 'relogio', icon: 'relogio', color: '#1B1840', to: '/relogio', need: 'member', write: true, title: 'Relógio', text: 'Alarmes, temporizador e cronômetro.',
    points: ['Escolha os dias, o som e por quanto tempo adiar.', 'Use o modo Cabeceira para acordar com a tela acesa.', ['Crie um alarme só para a outra pessoa ou para os dois.', 'partner']] },
  { id: 'localizacao', icon: 'localizacao', color: '#A3361F', to: '/localizacao', need: 'member', write: true, title: 'Localização', text: 'Rotas e trajetos no mapa, sem sair do Lumus.',
    points: ['Guarde seus lugares, com o endereço preenchido pelo CEP.', 'Abra a rota com o caminho, a distância, o tempo, os semáforos e os radares fixos, com aviso e som.', 'Marque buracos, obras e perigos na rota, para serem avisados quando passarem por ali.', 'Deixe o seu veículo fixo e troque a seta do mapa por uma figura.', ['Compartilhe o trajeto ao vivo. A outra pessoa vê a mesma rota que você e é avisada quando você chega.', 'partner']] },
  { id: 'automacoes', icon: 'automacoes', color: '#5B3FA8', to: '/automacoes', need: 'partner', write: true, title: 'Automações', text: 'Mensagens que o Lumus manda por você.',
    points: ['Por horário, nos dias que você escolher.', 'Por lugar, ao chegar ou sair.'] },
  { id: 'areas', icon: 'areas', color: '#8A5A00', to: '/areas', need: 'member', write: true, title: 'Áreas', text: 'Cada parte da sua vida em um lugar: saúde, casa, trabalho, leituras e o que mais você criar.',
    points: ['Crie, ordene e escolha o ícone de cada área.', 'Separe por tópicos ou registre direto na área.', 'Veja as ações em um quadro: a fazer, fazendo e concluído.', 'Guarde fotos e documentos em qualquer registro.', ['Escolha, em cada registro, se é só seu ou dos dois.', 'partner']] },
  { id: 'financas', icon: 'financas', color: '#0F6B6B', to: '/area/financas', need: 'member', write: true, title: 'Finanças', text: 'Dívidas e receitas mês a mês, com o que falta pagar e o que sobra.',
    points: ['Marque uma conta como paga com um toque.', 'Na Carteira, cadastre suas contas de banco e acompanhe o saldo e o extrato.', 'Dê uma categoria a cada dívida e receita.', 'Veja gráficos por mês, por tipo e por categoria.', 'Faça listas de compras: a soma vira uma dívida do mês.', 'Traga sua planilha do Excel, com conferência antes de gravar.', ['As finanças são sempre dos dois: os dois veem e editam.', 'partner']] },
  { id: 'avisos', icon: 'avisos', color: '#8E1F4F', to: '/avisos', need: 'member', title: 'Avisos', text: 'Tudo o que o Lumus avisou: contas vencendo, lembretes e novidades da sua dupla.',
    points: ['Ligue os avisos em cada aparelho, em Ajustes.', 'Marque todos como lidos ou apague os que já leu.'] },
  { id: 'ia', icon: 'escritorio', color: '#4A4580', to: '/ajustes#ia', need: 'member', write: true, title: 'Assistentes de IA', text: 'Converse com o Claude ou o Muse sobre o que está no Lumus.',
    points: ['Você escolhe o que cada assistente vê. Tudo começa fechado.', 'Se você permitir, ele também registra, corrige e cuida da agenda.', 'Mensagens, terapia, localização e relógio ele nunca vê.', 'Sem conectar nada, gere um resumo para colar em qualquer IA.'] },
  { id: 'dupla', icon: 'casal', color: '#7A2E7A', to: '/ajustes#dupla', need: 'member', title: 'Dupla e licença', text: 'Use o Lumus só ou divida o espaço com uma pessoa.',
    points: [['Convide alguém pelo telefone. A pessoa entra com um código.', 'invite'], 'O que é só seu continua só seu, mesmo em dupla.', 'Veja até quando vale a sua licença.'] },
  { id: 'ajustes', icon: 'ajustes', color: '#3D3A5C', to: '/ajustes', title: 'Ajustes', text: 'Sua conta, do seu jeito, no tema claro ou escuro.',
    points: ['Troque o seu telefone e o seu PIN.', 'Ligue os avisos neste aparelho.', ['Coloque sua foto.', 'member'], ['Ative o segundo fator, para mais segurança.', 'member']] },
  { id: 'usuarios', icon: 'usuarios', color: '#1B1840', to: '/usuarios', need: 'admin', title: 'Usuários', text: 'Só para você, que administra o Lumus.',
    points: ['Aprove pedidos de acesso e convide pessoas.', 'Cuide da licença de cada um: prazo, suspensão e vaga para convidar.', 'Ligue duas pessoas ou separe uma dupla.', 'Você nunca vê o que elas guardam.'] },
  { id: 'novidades', icon: 'novidades', color: '#5C6B12', to: '/novidades', need: 'member', title: 'Novidades', text: 'O Lumus muda sempre e se atualiza sozinho.',
    points: ['Veja aqui o que mudou em cada versão.', 'Volte a este tour quando quiser, por esta tela ou por Ajustes.'] },
];

// session: { user, partner, guests, pin }. Devolve os passos com status: ok, part (algo bloqueado), read (só consulta) ou off
export function tourFor({ user, partner, guests = [], pin }) {
  const guest = Boolean(user.guest_of);
  const why = (need) => {
    if (!need) return '';
    if (guest) return need === 'talk' ? '' : `Não disponível na sua conta. Ela é convidada e só conversa com ${partner?.name || 'quem a criou'}.`;
    if (need === 'talk') return partner || guests.length ? '' : 'Precisa de alguém dividindo o espaço com você.';
    if (need === 'partner') return partner ? '' : 'Precisa de alguém dividindo o espaço com você.';
    if (need === 'invite') return partner || pin?.can_invite ? '' : 'Sua licença não tem vaga para convidar. Peça a quem administra o Lumus.';
    return '';
  };
  return STEPS.filter((s) => s.need !== 'admin' || pin?.admin).map((s) => {
    const off = why(s.need);
    const points = s.points.map((p) => { const [text, need] = [p].flat(); return { text, why: off || why(need) }; });
    const status = off ? 'off' : s.write && pin && !pin.licensed ? 'read' : points.some((p) => p.why) ? 'part' : 'ok';
    return { ...s, points, status, why: off };
  }).sort((a, b) => (guest ? (a.status === 'off') - (b.status === 'off') : 0)); // convidado: primeiro o que ele pode usar
}

const key = (id) => `lumus-tour-${id}`;
export const tourSeen = (id) => { try { return Boolean(localStorage.getItem(key(id))); } catch { return true; } };
export const markTour = (id) => { try { localStorage.setItem(key(id), '1'); } catch { /* navegação privada */ } };
