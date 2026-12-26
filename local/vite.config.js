// Igual ao projeto, mais o repasse para os serviços locais (faz o papel do endereço do Supabase)
import { createClient } from '@supabase/supabase-js';
import { loadEnv, mergeConfig } from 'vite';
import base from '../vite.config.js';
import { loginHandler } from '../supabase/functions/login/handler.ts';

const to = (path, port) => ({ [path]: { target: `http://127.0.0.1:${port}`, rewrite: (p) => p.slice(path.length) || '/' } });

// A Edge Function login, aqui dentro do Vite: é o mesmo handler.ts que vai para produção
const login = {
  name: 'login-local',
  configureServer(server) {
    const env = loadEnv('development', process.cwd(), '');
    const names = { SUPABASE_URL: 'VITE_SUPABASE_URL', SUPABASE_ANON_KEY: 'VITE_SUPABASE_ANON_KEY', SUPABASE_SERVICE_ROLE_KEY: 'LOCAL_SERVICE_KEY', PIN_PEPPER: 'LOCAL_JWT_SECRET' };
    const handler = loginHandler(createClient, (k) => env[names[k]] ?? '');
    server.middlewares.use('/functions/v1/login', async (req, res) => {
      const chunks = [];
      for await (const c of req) chunks.push(c);
      const r = await handler(new Request('http://localhost/login', { method: req.method, headers: req.headers, body: chunks.length ? Buffer.concat(chunks) : undefined }));
      res.writeHead(r.status, Object.fromEntries(r.headers)).end(Buffer.from(await r.arrayBuffer()));
    });
  },
};

export default mergeConfig(base({ mode: 'development' }), {
  plugins: [login],
  server: { port: 5173, strictPort: true, proxy: { ...to('/auth/v1', 54331), ...to('/rest/v1', 54332), ...to('/storage/v1', 54333) } },
});
