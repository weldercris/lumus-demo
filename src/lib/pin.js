// Entrada por telefone e PIN (Edge Function login). O PIN nunca é guardado no aparelho; só o telefone.
import { isDemo, supabase } from './api.js';

const KEY = 'lumus-telefone';
export const savedPhone = () => { try { return localStorage.getItem(KEY) || ''; } catch { return ''; } };
export const rememberPhone = (phone) => { try { if (phone) localStorage.setItem(KEY, phone); else localStorage.removeItem(KEY); } catch { /* sem armazenamento: só pede de novo */ } };

// Só os números, com DDD e sem o 55 de quem cola o número completo
const digits = (text) => { const d = text.replace(/\D/g, ''); return (d.length > 11 && d.startsWith('55') ? d.slice(2) : d).slice(0, 11); };
export const maskPhone = (text) => {
  const d = digits(text.replace(/^\+55/, ''));
  if (d.length < 3) return d;
  const cut = d.length > 10 ? 7 : 6;
  return `(${d.slice(0, 2)}) ${d.slice(2, cut)}${d.length > cut ? `-${d.slice(cut)}` : ''}`;
};
export const fullPhone = (masked) => `+55${digits(masked)}`;

async function call(body) {
  if (isDemo) throw new Error('Indisponível no modo demonstração.');
  const { data, error } = await supabase.functions.invoke('login', { body });
  if (error) throw new Error((await error.context?.json?.().catch(() => null))?.error || 'Sem conexão com o Lumus. Tente de novo.');
  return data;
}
async function enter(body) {
  const session = await call(body);
  rememberPhone(body.phone);
  // Daqui em diante a sessão fica no localStorage e se renova sozinha
  const { error } = await supabase.auth.setSession(session);
  if (error) throw new Error('Não deu certo agora. Tente de novo em instantes.');
}
export const enterWithPin = (phone, pin) => enter({ action: 'entrar', phone, pin });
export const firstAccess = (phone, code, pin) => enter({ action: 'primeiro_acesso', phone, code, pin });
export const askAccess = (phone, name) => call({ action: 'pedir', phone, name });
export async function savePin({ phone, pin, current }) {
  await call({ action: 'salvar', phone, pin: pin || undefined, current: current || undefined });
  rememberPhone(phone);
}
