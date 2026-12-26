// Os dois assistentes oferecidos na tela. Cada pessoa conecta quantas contas quiser de cada um
// No ar, o endereço curto do site (vercel.json); o antigo, do Supabase, continua valendo para quem já conectou
export const MCP_URL = import.meta.env.VITE_DEMO === '1' ? `${location.origin}/mcp` : import.meta.env.PROD ? 'https://seu-app.vercel.app/mcp' : `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/mcp`;
export const AIS = [
  {
    id: 'claude', name: 'Claude', url: 'https://claude.ai/new', match: /claude/i,
    setup: 'https://claude.ai/customize/connectors', setupLabel: 'Abrir conectores do Claude', copy: MCP_URL, copyLabel: 'Copiar endereço',
    steps: ['Copie o endereço abaixo.', 'No Claude, abra Personalizar e depois Conectores.', 'Toque em Adicionar e em Adicionar conector personalizado. Dê o nome Lumus e cole o endereço.', 'O Claude abre o Lumus: entre com a sua conta, escolha o que ele pode ver e permita.'],
  },
  {
    id: 'muse', name: 'Muse', url: 'https://muse.ai/', match: /muse|\bmeta\b/i,
    setup: 'https://muse.ai/', setupLabel: 'Abrir o Muse', copyLabel: 'Copiar pedido',
    copy: `Crie um conector personalizado chamado Lumus usando este servidor MCP remoto (HTTP com streaming, entrada por OAuth): ${MCP_URL} . Quando precisar entrar, me mostre o link. Depois de conectar, liste as ferramentas disponíveis.`,
    steps: ['Copie o pedido abaixo.', 'Cole em uma conversa nova no aplicativo do Muse.', 'Quando ele mostrar o link, entre no Lumus com a sua conta, escolha o que ele pode ver e permita.'],
    note: 'Nem toda conta do Muse aceita esse tipo de conexão. Se ele recusar, tente mais tarde ou use o Claude.',
  },
];
// Quem é o assistente vem do nome com que ele se registrou; o apelido dado pela pessoa só serve na falta dele
export const aiOf = (client) => AIS.find((a) => a.match.test(client.original || client.name))?.id;
