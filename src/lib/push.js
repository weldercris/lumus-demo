import { api, isDemo } from './api.js';

const toBytes = (b64) => Uint8Array.from(atob((b64 + '='.repeat((4 - (b64.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

export async function enablePush() {
  if (isDemo) return; // sem servidor para enviar: só mostra como fica
  const key = import.meta.env.VITE_VAPID_PUBLIC_KEY;
  if (!('serviceWorker' in navigator) || !('PushManager' in window)) throw new Error('Este navegador não aceita push. No iPhone, instale o app na tela inicial primeiro.');
  if (!key) throw new Error('Falta VITE_VAPID_PUBLIC_KEY no .env.');
  if ((await Notification.requestPermission()) !== 'granted') throw new Error('Permissão de notificação negada.');
  const reg = await navigator.serviceWorker.register('/sw.js');
  await navigator.serviceWorker.ready;
  const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: toBytes(key) });
  const { endpoint, keys } = sub.toJSON();
  // Se o aparelho já estava cadastrado, não há o que repetir
  const existing = await api.list('push_subscriptions', ['endpoint', true]);
  if (!existing.some((s) => s.endpoint === endpoint)) await api.insert('push_subscriptions', { endpoint, p256dh: keys.p256dh, auth: keys.auth });
}

// Ao sair, este aparelho para de receber os avisos desta pessoa
export async function disablePush() {
  const sub = await (await navigator.serviceWorker?.getRegistration())?.pushManager.getSubscription();
  if (!sub) return;
  await api.remove('push_subscriptions', sub.endpoint, 'endpoint').catch(() => {});
  await sub.unsubscribe();
}
