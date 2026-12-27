import { createContext, useContext } from 'react';
import { areaHref } from './areas.js';
import { tourFor } from './tour.js';

// Tour guiado: leva a cada tela e destaca onde tocar. As partes são as de STEPS (tour.js); aqui fica o que mostrar em cada tela.
// at: data-guide do elemento (o primeiro visível). need: como em tour.js. only: 'mobile' ou 'desktop'.
// press: toca neste antes (troca de aba). open: abre esta seção de Ajustes. inArea: dentro da primeira área.
// guest: o texto para a conta convidada, quando muda. miss: o texto quando o elemento não está na tela; sem miss, a parada é pulada
export const GUIDE = {
  hoje: [
    { at: 'menu', title: 'Este é o menu', text: 'Por aqui você vai para as partes principais do Lumus.' },
    { at: 'dias', title: 'Seus próximos dias', text: 'Um cartão para cada dia que tem algo marcado. Deslize para o lado para ver os outros.' },
    { at: 'atalhos', title: 'Atalhos', text: 'Cada um abre uma parte do Lumus e já mostra se há novidade nela.' },
    { at: 'semana', title: 'Próximos 7 dias', text: 'As tarefas e contas da semana ficam aqui. Toque no quadrado para concluir, sem sair da tela.', miss: 'As tarefas e contas da semana aparecem nesta tela. Dá para concluir cada uma pelo quadrado ao lado dela.' },
    { at: 'mais', only: 'mobile', title: 'O resto fica em Mais', text: 'Toque aqui para abrir o menu completo, com a agenda, o relógio, os ajustes e as suas áreas.' },
  ],
  agenda: [
    { at: 'mes', title: 'O mês inteiro', text: 'Toque em um dia para ver o que está marcado nele. As setas trocam o mês.' },
    { at: 'novo-evento', title: 'Criar um evento', text: 'Toque aqui, dê um nome, escolha o dia e o horário e quando quer ser lembrado.' },
  ],
  mensagens: [
    { at: 'chat-campo', title: 'Escreva aqui', text: 'No computador, você também pode colar uma foto ou um documento neste campo.' },
    { at: 'chat-mais', only: 'mobile', title: 'Fotos, documentos e mais', text: 'O + guarda o resto: foto, documento, localização, rota e agendar uma mensagem.', guest: 'O + guarda o resto: foto, documento e localização.' },
    { at: 'chat-opcoes', only: 'desktop', title: 'Fotos, documentos e mais', text: 'Estes botões mandam foto, documento, localização ou rota e agendam uma mensagem.', guest: 'Estes botões mandam foto, documento e localização.' },
    { at: 'chat-audio', title: 'Gravar um áudio', text: 'Toque para gravar, com até 5 minutos. Dá para ouvir antes de enviar.' },
    { at: 'mensagem', last: true, title: 'Responder a uma mensagem', text: 'Use a seta ao lado da mensagem. No celular, também dá para deslizar a mensagem para a direita.' },
    { at: 'chat-apagar', need: 'member', title: 'Apagar mensagens', text: 'Toque aqui, marque as mensagens e confirme. Elas somem para os dois.' },
  ],
  relogio: [
    { at: 'relogio-abas', title: 'Três em um', text: 'Escolha entre alarmes, temporizador e cronômetro.' },
    { at: 'novo-alarme', press: 'aba-alarmes', title: 'Criar um alarme', text: 'Toque aqui e escolha o horário, os dias e o som.' },
    { at: 'cabeceira', title: 'Modo Cabeceira', text: 'Mostra um relógio grande e deixa a tela acesa, para o alarme tocar alto de manhã.' },
  ],
  localizacao: [
    { at: 'novo-lugar', title: 'Guardar um lugar', text: 'Comece por aqui: salve casa, trabalho ou outro lugar. O CEP preenche o endereço.' },
    { at: 'abrir-rota', title: 'Abrir a rota', text: 'Toque neste botão para ver o caminho até o lugar, com distância, tempo, semáforos e radares.', miss: 'Quando você salvar um lugar, aparece um botão ao lado do nome dele. Ele abre a rota com o caminho, a distância, o tempo, os semáforos e os radares.' },
    { at: 'trajeto', need: 'partner', title: 'Compartilhar o trajeto', text: 'A outra pessoa acompanha você no mapa e é avisada quando você chega.' },
    { at: 'minha-rota', title: 'Do seu jeito', text: 'Deixe o seu veículo fixo e escolha a figura que mostra você no mapa: Papai Noel, raio, foguete e outras.' },
    { at: 'avisos-caminho', title: 'Buracos e perigos', text: 'O que vocês marcam durante a rota fica nesta lista. Marque como resolvido quando o problema acabar.' },
    { at: 'semaforos', title: 'Aprender os semáforos', text: 'Se quiser, ligue aqui para o Lumus anotar quanto tempo você espera em cada um. Só você vê.' },
  ],
  automacoes: [
    { at: 'automacao-horario', title: 'Mensagem por horário', text: 'Escreva a mensagem, o horário e os dias. Ela sai sozinha, mesmo com o Lumus fechado.' },
    { at: 'automacao-lugar', title: 'Mensagem por lugar', text: 'Para avisar ao chegar ou sair de um lugar, ligue esta opção no celular que anda com você.' },
  ],
  areas: [
    { at: 'nova-area', title: 'Criar uma área', text: 'Toque aqui para criar uma parte nova, como Saúde ou Estudos, com ícone e cor.' },
    { at: 'gerenciar-areas', title: 'Organizar', text: 'Aqui você muda a ordem, edita e escolhe quais áreas aparecem no menu.' },
    { at: 'novo-registro', inArea: true, title: 'Dentro de uma área', text: 'Toque aqui para guardar algo: uma tarefa, uma anotação, uma data. Dá para anexar foto e documento.' },
    { at: 'novo-topico', inArea: true, title: 'Separar por tópicos', text: 'Se a área crescer, crie tópicos para dividir os assuntos. Eles viram abas aqui em cima.' },
  ],
  financas: [
    { at: 'fin-mes', title: 'Um mês por vez', text: 'Use as setas para mudar de mês. Os totais logo abaixo acompanham.' },
    { at: 'fin-nova', title: 'Lançar', text: 'Toque em Dívida para o que você paga e em Receita para o que você recebe.' },
    { at: 'fin-pagar', title: 'Marcar como paga', text: 'Pagou? Toque no quadrado. O que falta pagar se ajusta na hora.' },
    { at: 'fin-carteira', title: 'Carteira', text: 'Cadastre aqui seus bancos, com o saldo. Ao pagar uma dívida, escolha a conta e o saldo se ajusta.' },
    { at: 'fin-compras', title: 'Lista de compras', text: 'Monte a lista nesta aba. A soma dela entra sozinha nas dívidas do mês.' },
    { at: 'fin-planilha', title: 'Trazer do Excel', text: 'Já tem uma planilha? Traga por aqui. Você confere tudo antes de gravar.' },
  ],
  avisos: [
    { at: 'avisos-acoes', title: 'Limpar os avisos', text: 'Estes botões marcam os avisos como lidos ou apagam os que você já leu. Tocar em um aviso leva ao assunto dele.', miss: 'Os avisos aparecem aqui. Tocar em um deles leva ao assunto, e dá para apagar os que você já leu.' },
  ],
  ia: [
    { at: 'ajustes-ia', title: 'Assistentes de IA', text: 'Toque aqui para abrir tudo o que é dos assistentes: conexões, permissões e tarefas.' },
    { at: 'ia-conectar', open: 'ia', title: 'Conectar um assistente', text: 'Siga por aqui para ligar o Claude ou o Muse. Depois você escolhe o que ele pode ver.' },
    { at: 'ia-resumo', open: 'ia', title: 'Sem conectar nada', text: 'Este botão gera um resumo em texto, para você colar em qualquer IA.' },
  ],
  dupla: [
    { at: 'ajustes-dupla', title: 'Dupla e licença', text: 'Aqui você vê com quem divide o espaço e até quando vale a sua licença.' },
    { at: 'dupla-convidar', open: 'dupla', need: 'invite', title: 'Convidar alguém', text: 'Preencha o nome e o telefone. O Lumus gera um código para a pessoa entrar.' },
  ],
  ajustes: [
    { at: 'ajustes-voce', need: 'member', title: 'Sua foto e seu nome', text: 'Toque aqui para trocar a foto e o nome que aparecem no Lumus.' },
    { at: 'ajustes-aparencia', title: 'Tema claro ou escuro', text: 'Escolha o tema do Lumus e, se quiser, um só para o mapa.' },
    { at: 'ativar-avisos', open: 'avisos', title: 'Ligar os avisos', text: 'Toque neste botão em cada celular ou computador em que você quer receber avisos.' },
    { at: 'trocar-pin', open: 'seguranca', title: 'Trocar telefone ou PIN', text: 'É por aqui que você muda como entra no Lumus.' },
  ],
  usuarios: [
    { at: 'convidar-pessoa', title: 'Convidar uma pessoa', text: 'Gera o código de entrada e já define a licença dela.' },
    { at: 'pedidos', title: 'Pedidos de acesso', text: 'Quem pediu para entrar aparece aqui. Aprove ou recuse.' },
    { at: 'licenca', title: 'Licença de cada um', text: 'O lápis muda o prazo, suspende ou libera a vaga para convidar.' },
  ],
  novidades: [
    { at: 'novidade', title: 'O que mudou', text: 'A versão mais nova fica no alto. O Lumus se atualiza sozinho.' },
    { at: 'refazer-tour', title: 'Volte quando quiser', text: 'Este botão abre o tour de novo. Ele também fica em Ajustes.' },
  ],
};

const PLACE = { '/ajustes': 'Ajustes', '/areas': 'Áreas' };
const path = (to) => to.split(/[?#]/)[0];

// As paradas desta pessoa, em ordem. only: uma parte só, pedida no Tour
export function guideFor(session, only) {
  const parts = tourFor(session);
  const { user, partner, pin, areas = {} } = session;
  const guest = Boolean(user.guest_of);
  const has = { member: !guest, partner: Boolean(partner) && !guest, invite: !guest && !partner && Boolean(pin?.can_invite) };
  const area = Object.values(areas).find((a) => a.id !== 'financas' && !a.hidden);
  const open = parts.filter((p) => p.status !== 'off' && (p.id !== 'financas' || areas.financas) && (!only || p.id === only));
  const stops = [];
  let before = '';
  for (const p of open) {
    const to = path(p.to);
    // Partes que moram na mesma tela mostram o caminho uma vez só
    if (to !== before) stops.push({ key: `${p.id}:ir`, part: p, nav: to, place: PLACE[to] || p.title, title: p.title, text: p.text });
    before = to;
    for (const s of GUIDE[p.id]) {
      if ((s.need && !has[s.need]) || (s.inArea && !area)) continue;
      stops.push({ ...s, text: (guest && s.guest) || s.text, key: `${p.id}:${s.at}`, part: p, to: s.inArea ? path(areaHref(area.id)) : to });
    }
    if (GUIDE[p.id].some((s) => s.inArea) && area) before = '';
  }
  const locked = parts.filter((p) => p.status === 'off');
  if (only) return [...stops, { key: 'fim', end: true, title: 'Foi essa parte', text: 'Agora é com você. Para ver outra, volte ao tour.' }];
  return [
    { key: 'inicio', title: `Oi, ${user.name}! Vamos dar uma volta?`, text: 'Eu levo você a cada tela e destaco onde tocar. Nada é criado nem apagado durante o tour, e dá para sair a qualquer momento e continuar depois.' },
    ...stops,
    { key: 'fim', end: true, title: 'Pronto, você conhece o Lumus', text: 'Para rever uma parte, abra o Tour quando quiser.',
      ...(locked.length > 0 && { locked: locked.map((p) => p.title), why: [...new Set(locked.map((p) => p.why))] }) },
  ];
}

const key = (id) => `lumus-guia-${id}`;
export const savedGuide = (id) => { try { return localStorage.getItem(key(id)) || ''; } catch { return ''; } };
export const saveGuide = (id, stop) => { try { if (stop) localStorage.setItem(key(id), stop); else localStorage.removeItem(key(id)); } catch { /* navegação privada */ } };

// start({ only }) mostra uma parte; start({ resume: true }) continua de onde parou
export const GuideContext = createContext({ start: () => {} });
export const useGuide = () => useContext(GuideContext);
