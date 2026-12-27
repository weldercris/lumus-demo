# Lumus Demo

App de organização para um casal: agenda, finanças, áreas da vida, mensagens, localização e assistentes de IA por MCP. Projeto de estudos, livre para usar e copiar.

A demonstração abre sem cadastro. Ana, Leo e todos os dados são inventados, e o que você criar ou apagar fica só no seu navegador. Em **Ajustes**, troque entre Ana e Leo para ver o que cada um enxerga, ou volte ao começo.

Para ver a arquitetura, o banco, as permissões e o servidor MCP em uma página interativa, abra [Lumus por dentro](https://lumus-demo.vercel.app/por-dentro.html).

## Rodar

Precisa do Node 22 ou mais novo.

```bash
npm install
npm run demo   # http://localhost:5174
```

Não precisa de banco, conta nem chave. Mapa e rota usam serviços públicos e gratuitos (OpenFreeMap, OSRM, ViaCEP e Nominatim).

## O que tem

- **Hoje:** painel com os próximos dias.
- **Áreas:** crie as suas, com ícone, tópicos opcionais e kanban.
- **Finanças:** mês, resumo, gráficos, listas de compras e importação de planilha.
- **Agenda:** eventos com ícone, repetição e lembretes.
- **Mensagens e Localização:** conversa e trajeto ao vivo entre os dois. Na demo, a outra pessoa é simulada.
- **Privacidade por registro:** só meu, o outro vê ou os dois editam.

## Como foi feito

- React 19, Vite e JavaScript, instalável no celular (PWA).
- Supabase: Postgres com regras de acesso por linha (RLS), Auth e Edge Functions.
- Servidor MCP em `supabase/functions/mcp`, com entrada por OAuth e permissão por assistente.

| Pasta | O que tem |
|---|---|
| `src/` | O app. `src/lib/demo.js` faz o papel do banco na demo e `src/lib/demoData.js` traz os exemplos |
| `supabase/migrations/` | Tabelas, regras de acesso e funções |
| `supabase/functions/` | Entrada por PIN, avisos, Telegram e MCP |
| `supabase/tests/` | Testes das regras de acesso |
| `local/` | Ambiente completo no Docker |
| `tests/` | Testes das contas de Finanças (`npm test`) |

Na demo, avisos, Telegram e GPS são simulados, e o servidor MCP ainda não responde: o código dele está aqui, mas precisa do banco.

## Usar de verdade

Com banco local, no Windows com WSL e Docker: `npm run local`. As contas de exemplo aparecem no terminal.

Para publicar o seu:

1. Crie um projeto no Supabase, rode `npx supabase link --project-ref SEU_REF` e `npx supabase db push`.
2. Copie `supabase/.env.example` para `supabase/.env`, preencha, envie com `npx supabase secrets set --env-file supabase/.env` e rode `npx supabase functions deploy`.
3. Crie os dois usuários no painel do Supabase, sem cadastro aberto, e inclua cada um em `public.profiles` (`id` e `name`). Sem isso, ninguém vê nada.
4. Copie `.env.example` para `.env`, preencha e rode `npm run build`. O resultado fica em `dist`.
5. Troque `https://seu-app.vercel.app` pelo seu endereço em `src/lib/ai.js` e em `supabase/`. O `vercel.json` daqui publica a demo; para o app com banco, use `npm run build` e a pasta `dist`.

Nunca coloque chave secreta em variável `VITE_`: ela vai para o navegador.

## Licença

MIT. Veja [LICENSE](LICENSE).

A lista de semáforos em `public/sinais` não é MIT: vem do OpenStreetMap (© colaboradores do OpenStreetMap, por Geofabrik), com licença [ODbL](https://opendatacommons.org/licenses/odbl/1-0/).
