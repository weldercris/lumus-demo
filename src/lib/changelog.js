// Mais nova primeiro. Toda mudança que o casal percebe entra aqui, na linguagem deles
export const CHANGELOG = [
  { version: '2.28', date: '2026-12-26', title: 'Semáforos vistos de mais longe', items: [
    'Na rota, o aviso do próximo semáforo aparece a partir de 1 km, e os semáforos do caminho continuam no mapa quando você afasta o zoom.',
    'Os semáforos da rota agora vêm de uma lista do próprio Lumus, com o Brasil todo. Antes, o serviço que informava onde eles ficam podia recusar o pedido, e nenhum aparecia.',
  ] },
  { version: '2.27', date: '2026-12-26', title: 'Tour guiado e mapa que volta sozinho', items: [
    'O Tour agora leva você a cada tela do Lumus e destaca o botão certo, com uma explicação curta. Toque no destaque ou em Próximo para seguir.',
    'Dá para pular uma parte, sair a qualquer momento e continuar depois de onde parou. Nada é criado nem apagado durante o tour.',
    'Em cada parte da lista do Tour, use Mostrar onde tocar para ver só aquela. Abra o Tour em Mais, no celular, ou em Ajustes e Novidades.',
    'Na rota, se você mexer no mapa, ele volta sozinho para a sua posição 8 segundos depois de soltar a tela. Ao acompanhar o trajeto de alguém, volta em 15 segundos.',
  ] },
  { version: '2.26', date: '2026-12-26', title: 'Semáforos na rota', items: [
    'A rota mostra os semáforos do caminho no mapa e avisa a distância até o próximo. Onde o mapa ainda não conhece um semáforo, ele não aparece.',
    'Em Localização, ligue Anotar minhas paradas nos semáforos para o Lumus começar a aprender quanto tempo você espera em cada um. Vem desligado, só você vê e dá para apagar tudo.',
  ] },
  { version: '2.25', date: '2026-12-26', title: 'Tema escuro, rota em tela cheia e responder mensagem', items: [
    'Tema escuro: escolha em Ajustes, em Aparência, ou deixe igual ao aparelho. O mapa pode ter um tema só dele.',
    'Na rota, o botão de tela cheia deixa só o mapa, a próxima curva e o tempo que falta.',
    'Também na rota, o botão de lua ou sol troca o mapa entre escuro e claro.',
    'Em Mensagens, responda a uma mensagem específica: no celular, deslize para a direita ou toque na seta; no computador, passe o mouse e clique na seta.',
    'A resposta mostra o trecho da mensagem original. Toque nele para ir até ela, mesmo que seja antiga.',
    'Dá para responder com texto, áudio, foto, documento ou localização, em todas as conversas. Se a original for apagada, o trecho some da resposta.',
  ] },
  { version: '2.24', date: '2026-12-26', title: 'Tour do Lumus', items: [
    'O Tour mostra tudo o que dá para fazer no Lumus, uma parte por vez, com um botão para abrir cada uma.',
    'O que não está disponível para você aparece com um cadeado e o motivo, como conta convidada, falta de dupla ou licença inativa.',
    'Abra o Tour em Mais, no celular, ou em Ajustes e Novidades. Contas convidadas têm o Tour no menu.',
  ] },
  { version: '2.23', date: '2026-12-26', title: 'Relógio: alarmes, temporizador e cronômetro', items: [
    'A tela Relógio tem alarmes, temporizador e cronômetro. No computador, ela fica no topo; no celular, em Mais.',
    'Crie um alarme só para você, só para a outra pessoa ou para os dois. Quem recebe é avisado e pode desligar o seu.',
    'Escolha os dias, o som e por quanto tempo adiar. Com o Lumus aberto, o alarme toca até você responder; fechado, o aviso se repete com vibração.',
    'O temporizador também pode ser dos dois: qualquer um pausa, continua ou soma um minuto.',
    'O modo Cabeceira mostra um relógio grande e mantém a tela acesa, para o alarme tocar alto de manhã.',
  ] },
  { version: '2.22', date: '2026-12-26', title: 'Lumus para mais pessoas, cada uma no seu espaço', items: [
    'O Lumus agora pode receber outras pessoas. Cada uma tem o próprio espaço, sozinha ou em dupla, e ninguém vê nada de outro espaço.',
    'Quem quiser usar pode pedir acesso na tela de entrada. O pedido chega a quem administra o Lumus, que aprova e envia um código.',
    'Em Ajustes, a parte Dupla e licença mostra com quem você divide o espaço e até quando vale a sua licença. Quem tem vaga convida uma pessoa por ali.',
    'Para quem administra: a tela Usuários aprova pedidos, cuida das licenças e liga ou separa duas pessoas, sem ver o que elas guardam.',
    'Com a licença vencida ou suspensa, dá para consultar tudo, mas não criar nem mudar. Nada é apagado.',
  ] },
  { version: '2.21', date: '2026-12-26', title: 'Fotos, documentos e localização em todas as conversas', items: [
    'Em Mensagens, mande fotos, PDF, Word, Excel e outros documentos de até 20 MB. No computador, cole com Ctrl+V ou toque no clipe; no celular, toque no +.',
    'Guarde fotos e documentos em qualquer registro das áreas, na Agenda e em Finanças: cole com Ctrl+V em qualquer campo ou use Foto ou documento. Quem vê o registro vê o anexo, e apagar o registro apaga o anexo.',
    'Nas listas, um clipe mostra quais registros têm anexo.',
    'Localização e rota agora funcionam em todas as conversas, também com contas convidadas. A pessoa vê só o trajeto que você mandar para ela.',
    'No celular, agendar mensagem e enviar localização agora ficam no +, ao lado do campo de escrever, que ganhou espaço.',
    'Em Hoje, um evento de nome comprido não empurra mais o calendário para fora da tela. O nome agora ocupa até duas linhas.',
    'No Android, o horário agora é escolhido em duas listas, hora e minutos, no lugar do relógio que passava da tela.',
    'Se você está em uma rota e tem uma automação de chegada para o mesmo lugar, vale a rota: sai só o aviso de que você chegou, sem a mensagem da automação.',
  ] },
  { version: '2.20', date: '2026-12-25', title: 'Endereço novo, localização e rota nas mensagens', items: [
    'Em Mensagens, toque no alfinete para mandar a sua localização ou uma rota, sem sair da conversa. Na rota, escolha o destino e o trajeto já começa, com um cartão para acompanhar ao vivo.',
    'O Lumus tem um endereço novo. Quem abre o endereço antigo é levado ao novo.',
    'Na primeira vez, entre de novo com telefone e PIN e libere os avisos, o microfone e a localização. No celular, apague o ícone antigo e adicione o Lumus de novo à tela inicial.',
  ] },
  { version: '2.19', date: '2026-12-25', title: 'Áudios, mensagens agendadas e Automações', items: [
    'Mande áudios: em Mensagens, toque no microfone, grave até 5 minutos e envie. Dá para ouvir antes. Só vocês dois ouvem, e apagar a mensagem apaga o áudio também.',
    'Agende mensagens: em Mensagens, toque no relógio e escolha o dia e o horário. Sai sozinha, mesmo com o Lumus fechado, e só você vê até a hora de enviar.',
    'Automações agora têm tela própria, fora de Localização. Além das mensagens ao chegar ou sair de um lugar, dá para repetir uma mensagem por horário, nos dias que você escolher.',
  ] },
  { version: '2.18', date: '2026-12-25', title: 'Foto de perfil e janelas mais práticas', items: [
    'Coloque sua foto em Ajustes, em Você. Ela aparece nas mensagens, nos trajetos, no mapa e no menu, só para vocês dois.',
    'Em Localização, o resumo dos últimos trajetos agora some depois de 15 dias, em vez de 30.',
    'No computador, os formulários ficaram mais largos, com os campos lado a lado, para você rolar menos a tela.',
    'Toque ou clique fora de uma janela para fechar. O que você não salvou é descartado.',
    'Ao escolher o ícone de uma área ou de um evento, veja um grupo por vez ou busque pelo nome.',
    'Em Gerenciar áreas, escolha quais ficam na barra do topo do computador e no menu do celular. Cada um escolhe a sua, e a tela Áreas mostra sempre todas.',
    'Nova área agora abre direto o formulário, sem passar por Gerenciar áreas.',
    'Em Mensagens, os links agora são clicáveis e abrem em outra aba.',
    'No celular, o menu de baixo não cobre mais o campo de escrever quando há um trajeto em andamento.',
    'O assistente pode corrigir registros que já existem, se você deixar: ligue “Pode editar registros” em Ajustes, nas Permissões dele. O histórico guarda como era antes.',
  ] },
  { version: '2.17', date: '2026-12-25', title: 'Gráficos, listas de compras e tudo na própria área', items: [
    'Sobre nós saiu. Cada área agora mostra o que é seu e o que é dos dois; o que é só seu continua aparecendo só para você.',
    'O que a outra pessoa cria ou libera aparece direto na área, com o nome dela.',
    'No menu, um traço separa as partes do Lumus das suas áreas, que têm o ícone na cor de cada uma. Em Hoje, elas ficam em Suas áreas.',
    'Finanças ganhou gráficos: receitas e dívidas por mês, dívidas por tipo e o que entra e sai em cada momento do mês.',
    'Em Finanças, abra Compras para fazer listas com quantidade e preço. A soma dos itens vira uma dívida do mês, sem lançar duas vezes, e dá para copiar a lista para o mês seguinte.',
    'Em Avisos, apague os que já leu de uma vez, ou um por um.',
    'No computador, Ajustes e Novidades ficam no meio da tela.',
  ] },
  { version: '2.16', date: '2026-12-25', title: 'Finanças de cara nova', items: [
    'Toque em Finanças e o mês atual já abre, com o que falta pagar, o que sobra e quanto vocês precisam conseguir.',
    'Crie, edite e apague dívidas e receitas ali mesmo, e marque uma dívida como paga com um toque. Vencida fica em vermelho e paga fica riscada.',
    'Ao criar uma parcela, uma conta fixa ou uma receita, dá para criar os meses seguintes de uma vez.',
    'O Resumo junta todos os meses, e a Lista tem filtros por mês, situação, tipo, período e vencimento.',
    'A planilha agora é uma aba. Os tópicos e lançamentos de antes estão guardados em Planilha, em Registros antigos.',
  ] },
  { version: '2.15', date: '2026-12-25', title: 'Hoje em painel e planilha de dívidas', items: [
    'A tela Hoje virou um painel: deslize os cartões para ver os próximos dias e toque nos atalhos para abrir cada parte do Lumus.',
    'No celular, o menu de baixo agora é flutuante e translúcido.',
    'Em Finanças, abra “Dívidas e receitas: importar planilha” para trazer a planilha do Excel. Antes de gravar, o Lumus mostra o que é novo, o que mudou e o que tem erro.',
    'Depois de importar, compare os totais de cada mês com a planilha. Se algo sair errado, dá para desfazer a importação.',
  ] },
  { version: '2.14', date: '2026-12-25', title: 'Rota no mapa, menu novo e áreas sem tópico', items: [
    'Em Localização, guarde CEP, rua e número de cada lugar: o CEP preenche a rua e acha o ponto no mapa.',
    'Toque no play de um lugar para abrir a rota dentro do Lumus, com as ruas, o caminho, a distância, o tempo e a próxima curva. Compartilhar o trajeto é opcional.',
    'Registre direto na área, sem criar tópico. O kanban mostra o que já existe nela. Tópicos continuam disponíveis para quando fizerem sentido.',
    'No celular, o botão Mais abre o menu com Agenda, Localização, Avisos, Ajustes e suas áreas. No computador, os ícones voltaram ao menu.',
    'A versão do Lumus aparece no topo, ao lado de Novidades, e o menu mostra quantos avisos você não leu. Em Avisos, dá para marcar todos como lidos.',
    'O Escritório agora fica em Ajustes, em Assistentes de IA: uma lista simples das tarefas, com o status de cada uma e o que espera sua aprovação.',
  ] },
  { version: '2.13', date: '2026-12-25', title: 'Apague eventos conversando', items: [
    'Peça ao assistente para ver o que está marcado na Agenda ou para apagar um evento, como “apague o date de sexta”.',
    'Apagar tem permissão própria: “Pode apagar eventos da agenda”, em Ajustes, nas Permissões de cada assistente. Quem já cuidava da agenda começa com ela ligada.',
    'O que o assistente apaga aparece em Últimos registros por assistentes.',
  ] },
  { version: '2.12', date: '2026-12-25', title: 'Atualização automática', items: [
    'Quando sai uma versão nova, o Lumus aberto se atualiza sozinho em cerca de um minuto, ou assim que você voltar para ele.',
    'Ele espera se você estiver escrevendo, com um formulário aberto ou enviando um trajeto.',
    'Peça um compromisso com data e horário ao assistente e ele entra na Agenda, mesmo que você tenha conectado há mais tempo.',
  ] },
  { version: '2.11', date: '2026-12-25', title: 'Crie eventos conversando', items: [
    'Peça ao seu assistente para marcar um evento, como “marque um date na sexta às 20h”. Ele entra na Agenda com ícone e lembretes.',
    'A permissão “Enviar a agenda ao Google” agora se chama “Cuidar da agenda”: com ela, o assistente cria eventos e registra no Google os que faltam.',
  ] },
  { version: '2.10', date: '2026-12-25', title: 'Agenda', items: [
    'Em Agenda, veja o mês, toque em um dia e crie eventos com ícone, local, repetição e quem vê.',
    'Escolha os lembretes: na hora, 10 ou 30 minutos, 1 hora, 1 dia antes e outros. Evento dos dois avisa os dois.',
    'Cada evento mostra se já está no Google Agenda. O assistente com a permissão “Enviar a agenda ao Google” registra o que falta, ou você envia com um toque.',
    'A tela Hoje mostra os eventos dos próximos 7 dias.',
  ] },
  { version: '2.9', date: '2026-12-25', title: 'Localização entre vocês dois', items: [
    'Em Localização, escolha o destino e compartilhe o trajeto. A outra pessoa recebe um aviso, acompanha no mapa e é avisada quando você chegar.',
    'Se o sinal cair, o mapa mostra a última posição e há quanto tempo foi. Ao reabrir o Lumus, o trajeto continua ou a chegada é confirmada.',
    'Crie automações: ao chegar ou sair de um lugar, o Lumus manda a mensagem que você escreveu, nos dias e horários que escolher.',
    'O envio só funciona com o Lumus aberto na tela. O percurso é apagado no fim, e nenhum assistente de IA vê a localização.',
  ] },
  { version: '2.8', date: '2026-12-25', title: 'Suas ações em kanban', items: [
    'Veja as ações de uma área em um quadro com três colunas: A fazer, Fazendo e Concluído.',
    'Para ligar, abra Gerenciar áreas e marque Kanban na área que quiser. Vale só para a sua tela.',
    'No computador, arraste os cartões. No celular, use as setas de cada um.',
  ] },
  { version: '2.7', date: '2026-12-24', title: 'Do assistente ao agente', items: [
    'No Escritório, transforme em agente cada Claude ou Muse que você conectou.',
    'Resetar escritório apaga todos os agentes e as tarefas deles, para recomeçar. As conexões continuam.',
    'O Muse agora conecta pelo endereço curto do Lumus.',
  ] },
  { version: '2.6', date: '2026-12-24', title: 'Atalhos para o Claude e o Muse', items: [
    'No Escritório e em Ajustes, abra direto o assistente que você já conectou.',
    'Conectar mostra o passo a passo de cada um, com o texto pronto para copiar.',
    'Cada pessoa pode conectar quantas contas quiser.',
  ] },
  { version: '2.5', date: '2026-12-24', title: 'Apagar mensagens', items: [
    'Na conversa, toque na lixeira, marque as mensagens e apague. Elas somem para os dois.',
    'Em Ajustes, a seção Mensagens mostra quantas há em cada conversa e apaga a conversa inteira.',
  ] },
  { version: '2.4', date: '2026-12-24', title: 'Conta de teste nas mensagens', items: [
    'Dá para ter uma conta de teste, que conversa só com quem a criou e não vê nada de vocês dois.',
    'O código de primeiro acesso dela sai em Ajustes, em Entrada e segurança.',
  ] },
  { version: '2.3', date: '2026-12-24', title: 'Mensagens entre vocês dois', items: [
    'Conversem pelo Lumus em Mensagens. Só vocês dois veem, e nenhum assistente de IA tem acesso.',
    'Cada mensagem avisa a outra pessoa na hora, e você vê quando foi lida.',
    'Ao entrar, o app já oferece ligar os avisos no aparelho.',
    'Cada um tem o próprio escritório, com os próprios agentes.',
    'No celular, a barra de baixo tem Hoje, Chat, Nós, Áreas e Escritório. Avisos foi para o topo.',
  ] },
  { version: '2.2', date: '2026-12-24', title: 'Suas áreas, do seu jeito', items: [
    'Ao criar ou editar uma área, escolha entre mais de 180 ícones, com busca por nome.',
    'Dentro de cada área há um botão para gerenciar todas: criar, ordenar, ocultar, editar e apagar.',
    'Nenhuma área é fixa: todas podem ser editadas, ocultadas ou apagadas.',
    'Os modelos prontos, como contas e exames, podem entrar em uma área com o nome e o ícone que você quiser.',
    'Os Ajustes agora são uma lista curta: toque em uma seção para abrir.',
    'Em “O que aparece em cada área”, cada área mostra o resumo da sua escolha e abre só quando você quer mudar.',
  ] },
  { version: '2.1', date: '2026-12-24', title: 'O menu foi para o topo', items: [
    'No computador, o menu agora fica em uma linha no topo, e a página usa a largura toda.',
    'Se a janela for estreita ou houver muitas áreas, as que não couberem ficam no botão Mais.',
    'Gerenciar áreas, Avisos, Novidades e Ajustes viraram ícones à direita.',
    'Hoje e Gerenciar áreas têm ícones novos, também no celular.',
  ] },
  { version: '2.0', date: '2026-12-24', title: 'O escritório dos agentes', items: [
    'Cada assistente de IA pode ter uma mesa, com nome, persona, visual e fila de tarefas.',
    'Delegue pelo app ou peça a um agente para passar a tarefa a outro. O que pedirem ao agente de deploy espera a sua aprovação.',
    'Os bonequinhos mostram o que acontece: digitam ao trabalhar, levantam a mão com dúvida, comemoram ao entregar e dormem quando estão longe.',
    'Dúvida e entrega chegam em Avisos. O escritório é só seu.',
  ] },
  { version: '1.9', date: '2026-12-24', title: 'Apague direto na lista', items: [
    'Cada registro tem o ícone de lixeira. O app sempre pergunta antes de apagar.',
    'No computador há também o ícone de lápis para editar. No celular, toque no registro.',
  ] },
  { version: '1.8', date: '2026-12-24', title: 'Cada área na tela certa', items: [
    'Em Gerenciar áreas, escolha se cada área aparece na barra lateral do computador, nos ícones do celular ou nos dois.',
    'A escolha vale só para você. Ocultar não apaga nada, e os avisos continuam.',
  ] },
  { version: '1.7', date: '2026-12-24', title: 'Entre com telefone e PIN', items: [
    'A entrada agora é com o seu telefone e um PIN de 4 números, sem código por e-mail.',
    'O aparelho continua conectado: o PIN só é pedido se você sair ou se a sessão acabar.',
    'Depois de 5 erros seguidos a entrada fica bloqueada por um tempo.',
    'Em Ajustes você troca o telefone ou o PIN e gera o código de primeiro acesso da outra pessoa.',
  ] },
  { version: '1.6', date: '2026-12-24', title: 'Cada assistente no seu espaço', items: [
    'Em Ajustes, escolha para cada assistente quais áreas ele acessa e se ele só lê ou também registra.',
    'Dá para liberar só um tópico, sem abrir a área inteira.',
    'Dê um apelido a cada assistente, como “Agente do trabalho”. Ele aparece nos últimos registros.',
    'Os assistentes já conectados continuam com o acesso que tinham.',
  ] },
  { version: '1.5', date: '2026-12-24', title: 'Tópicos por conversa', items: [
    'Peça ao assistente para criar um tópico em uma área, por exemplo: “crie o tópico Viagem em Casa”.',
    'Vale para assistentes com permissão de registrar. Renomear e apagar tópicos continua só no app.',
  ] },
  { version: '1.4', date: '2026-12-24', title: 'Registre conversando', items: [
    'Peça ao assistente para criar uma compra ou tarefa, lançar um gasto ou marcar algo como concluído.',
    'Vem desligado: permita em Ajustes, para cada assistente. Ele não edita nem apaga nada.',
    'Em Ajustes aparecem os últimos registros feitos por assistentes.',
  ] },
  { version: '1.3', date: '2026-12-24', title: 'Lumus no seu assistente', items: [
    'Conecte o Claude ou outro assistente de IA e pergunte sobre o dia, as contas ou qualquer registro. O endereço está em Ajustes.',
    'O assistente só lê. Terapia nunca entra, e Saúde só se você permitir.',
    'Em Ajustes você vê quem está conectado e desconecta quando quiser.',
  ] },
  { version: '1.2', date: '2026-12-24', title: 'Áreas do seu jeito', items: [
    'Crie áreas novas, com nome, cor e ícone, para os dois ou só para você.',
    'Edite, mude a ordem e oculte áreas da sua tela, inclusive as que já existiam.',
    'Ao apagar uma área com registros, baixe antes um backup em JSON, com os anexos.',
    'Esta tela de novidades.',
  ] },
  { version: '1.1', date: '2026-12-24', title: 'Lumus no ar', items: [
    'O app agora funciona pela internet, no computador e no celular.',
    'Botão “Já tenho um código” na tela de entrada.',
  ] },
  { version: '1.0', date: '2026-12-23', title: 'Primeira versão', items: [
    'Hoje, com um painel do que vence nos próximos 7 dias.',
    'Áreas com os tópicos que vocês criam e modelos prontos.',
    'Sobre nós, com o que é dos dois.',
    'Categorias em Finanças.',
  ] },
];

// Guardado no aparelho: só serve para mostrar o selo "novo"
const KEY = 'lumus-novidades';
export const hasNews = () => { try { return localStorage.getItem(KEY) !== CHANGELOG[0].version; } catch { return false; } };
export const markSeen = () => { try { localStorage.setItem(KEY, CHANGELOG[0].version); } catch { /* sem armazenamento: o selo continua */ } };
