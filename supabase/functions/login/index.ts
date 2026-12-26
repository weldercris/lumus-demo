// Entrada por telefone e PIN. A regra fica em handler.ts, que o npm run local também usa.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { loginHandler } from './handler.ts';

Deno.serve(loginHandler(createClient, (k) => Deno.env.get(k) ?? ''));
