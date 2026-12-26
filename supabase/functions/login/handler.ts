// Nunca registre o corpo do pedido, o PIN ou o código em log.
// deno-lint-ignore-file no-explicit-any
const ORIGINS = ['https://seu-app-novo.vercel.app', 'https://seu-app.vercel.app', 'http://localhost:5173'];

const WRONG = 'Telefone ou PIN incorreto. Depois de 5 erros a entrada fica bloqueada por 15 minutos, depois 1 hora, depois 24 horas.';
const CHANGE: Record<string, string> = {
  errado: 'O PIN atual não confere. Depois de 5 erros ele fica bloqueado por um tempo.',
  bloqueado: 'Muitos erros seguidos. O bloqueio é de 15 minutos, depois 1 hora, depois 24 horas.',
  telefone_em_uso: 'Este telefone já está em uso.',
  ja_existe: 'Você já tem um PIN. Recarregue a página e troque em Ajustes.',
};

class Refused extends Error { status: number; constructor(message: string, status = 400) { super(message); this.status = status; } }

// Os primeiros que alguém tentaria: iguais, em sequência, par repetido, coluna do teclado e o fim do próprio telefone
export function weakPin(pin: string, phone: string) {
  const [a, b, c, d] = [...pin].map(Number);
  const step = (b - a + 10) % 10;
  return ((step === 0 || step === 1 || step === 9) && (c - b + 10) % 10 === step && (d - c + 10) % 10 === step)
    || (a === c && b === d) || ['2580', '0852'].includes(pin) || phone.endsWith(pin);
}

export function loginHandler(createClient: (...args: any[]) => any, env: (k: string) => string) {
  const client = (key: string, headers = {}) => createClient(env('SUPABASE_URL'), key, { auth: { persistSession: false, autoRefreshToken: false }, global: { headers } });

  // O banco só recebe isto. Sem o segredo, uma cópia do banco não basta para testar os 10 mil PINs
  async function seal(text: string) {
    const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(env('PIN_PEPPER')), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
    const mac = new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(text)));
    return Array.from(mac, (x) => x.toString(16).padStart(2, '0')).join('');
  }
  const text = (v: unknown) => (typeof v === 'string' ? v.slice(0, 100) : '');
  const phoneOf = (v: unknown) => { const p = text(v); if (!/^\+55[1-9]\d{9,10}$/.test(p)) throw new Refused('Confira o telefone, com DDD.'); return p; };
  const pinOf = (v: unknown) => { const p = text(v); if (!/^\d{4}$/.test(p)) throw new Refused('O PIN tem 4 números.'); return p; };
  const newPin = (v: unknown, phone: string) => { const p = pinOf(v); if (weakPin(p, phone)) throw new Refused('Esse PIN é fácil de adivinhar. Escolha outro.'); return p; };

  async function rpc(db: any, fn: string, args = {}) {
    const { data, error } = await db.rpc(fn, args);
    if (error) throw new Error(`${fn}: ${error.code}`);
    return data;
  }
  // Sessão comum do Supabase Auth, sem enviar e-mail
  async function session(db: any, userId: string) {
    const { data: found, error } = await db.auth.admin.getUserById(userId);
    if (error) throw new Error(`usuário: ${error.code}`);
    // Duas entradas da mesma pessoa no mesmo instante: a segunda anula o link da primeira, que então tenta de novo
    for (let left = 4; ; left--) {
      const link = await db.auth.admin.generateLink({ type: 'magiclink', email: found.user.email });
      if (link.error) throw new Error(`link: ${link.error.code}`);
      // Outro cliente: o verifyOtp troca a identidade de quem o chama
      const { data, error: failed } = await client(env('SUPABASE_ANON_KEY')).auth.verifyOtp({ type: 'email', token_hash: link.data.properties.hashed_token });
      if (data?.session) return { access_token: data.session.access_token, refresh_token: data.session.refresh_token };
      if (!left) throw new Error(`sessão: ${failed?.code}`);
      await new Promise((resolve) => setTimeout(resolve, 50 + Math.random() * 250));
    }
  }

  // Convite de quem ainda não tem conta: ela só nasce depois de o código conferir
  async function newcomer(db: any, phone: string, code: string, secret: string) {
    if (!await rpc(db, 'invite_check', { p_phone: phone, p_code: code })) return null;
    const { data, error } = await db.auth.admin.createUser({ email: `${crypto.randomUUID()}@conta.lumus.invalid`, email_confirm: true });
    if (error) throw new Error(`criar: ${error.code}`);
    try {
      if (await rpc(db, 'invite_accept', { p_phone: phone, p_code: code, p_secret: secret, p_user: data.user.id })) return data.user.id;
    } catch (e) { await db.auth.admin.deleteUser(data.user.id); throw e; }
    await db.auth.admin.deleteUser(data.user.id);
    return null;
  }

  async function run(req: Request) {
    if (env('PIN_PEPPER').length < 32) throw new Error('PIN_PEPPER ausente ou curto');
    const body = await req.json().catch(() => null) ?? {};
    const db = client(env('SUPABASE_SERVICE_ROLE_KEY'));
    const phone = phoneOf(body.phone);

    if (body.action === 'entrar') {
      const user = await rpc(db, 'pin_login', { p_phone: phone, p_secret: await seal(pinOf(body.pin)) });
      if (!user) throw new Refused(WRONG, 401);
      return session(db, user);
    }
    if (body.action === 'primeiro_acesso') {
      const pin = newPin(body.pin, phone);
      const code = text(body.code).toUpperCase().replace(/[^0-9A-F]/g, '');
      const secret = await seal(pin);
      const user = await rpc(db, 'pin_first_access', { p_phone: phone, p_code: code, p_secret: secret }) ?? await newcomer(db, phone, code, secret);
      if (!user) throw new Refused('Telefone ou código incorreto, ou código vencido. Depois de 5 erros, peça outro código.', 401);
      return session(db, user);
    }
    if (body.action === 'pedir') {
      const name = text(body.name).trim();
      if (!name || name.length > 40) throw new Refused('Escreva o seu nome, com até 40 letras.');
      // O endereço de quem pede só serve para limitar os pedidos, e nem ele é guardado: só o HMAC
      const from = req.headers.get('cf-connecting-ip') ?? req.headers.get('x-forwarded-for')?.split(',')[0].trim() ?? '';
      await rpc(db, 'request_access', { p_phone: phone, p_name: name, p_origin: await seal(`pedido:${from}`) });
      return { ok: true }; // a mesma resposta sempre: não revela quem já tem conta
    }
    if (body.action === 'salvar') {
      // Quem pede é quem o banco reconhece pelo token: só sessão do app, nunca assistente
      const me = await client(env('SUPABASE_ANON_KEY'), { Authorization: req.headers.get('authorization') ?? '' }).rpc('pin_status');
      if (me.error || !me.data?.user_id) throw new Refused('Entre de novo para continuar.', 401);
      const st = await rpc(db, 'pin_set', {
        p_user: me.data.user_id, p_phone: phone,
        p_secret: body.pin ? await seal(newPin(body.pin, phone)) : null,
        p_current: body.current ? await seal(pinOf(body.current)) : null,
      });
      if (st !== 'ok') throw new Refused(CHANGE[st] ?? 'Não deu certo. Tente de novo.');
      return { ok: true };
    }
    throw new Refused('Pedido inválido.');
  }

  return async (req: Request) => {
    const origin = req.headers.get('origin') ?? '';
    const headers = {
      'Access-Control-Allow-Origin': ORIGINS.includes(origin) ? origin : ORIGINS[0],
      'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-retry-count, traceparent, tracestate, baggage',
      'Access-Control-Allow-Methods': 'POST',
      'Cache-Control': 'no-store', Vary: 'Origin',
    };
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers });
    if (req.method !== 'POST') return Response.json({ error: 'Pedido inválido.' }, { status: 405, headers });
    try { return Response.json(await run(req), { headers }); }
    catch (e) {
      if (e instanceof Refused) return Response.json({ error: e.message }, { status: e.status, headers });
      console.error('login:', (e as Error).message);
      return Response.json({ error: 'Não deu certo agora. Tente de novo em instantes.' }, { status: 500, headers });
    }
  };
}
