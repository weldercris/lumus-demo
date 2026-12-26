// Sem cache de dados: o service worker existe para instalar o app e receber push
const SHELL = 'morada-v1';
self.addEventListener('install', (e) => { e.waitUntil(caches.open(SHELL).then((c) => c.add('/'))); self.skipWaiting(); });
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', (e) => {
  if (e.request.mode === 'navigate') e.respondWith(fetch(e.request).catch(() => caches.match('/')));
});
const windows = () => self.clients.matchAll({ type: 'window', includeUncontrolled: true });
// O Safari cancela a permissão de quem recebe push e não mostra aviso
const apple = /iP(hone|ad)|Macintosh/.test(self.navigator.userAgent);
self.addEventListener('push', (e) => {
  const d = e.data ? e.data.json() : {};
  e.waitUntil((async () => {
    // Alarme ou temporizador: repete com som e vibração até a pessoa responder. Com o app na frente, é ele que toca
    if (d.ring) {
      if (!apple && (await windows()).some((c) => c.focused)) return;
      await self.registration.showNotification(d.title, { body: d.body, icon: '/icon-192.png', tag: `toque-${d.ring}`, renotify: true, requireInteraction: true, vibrate: [600, 250, 600, 250, 600, 250, 900],
        actions: [{ action: 'parar', title: 'Parar' }, { action: 'adiar', title: d.snooze }], data: `/relogio?toque=${d.ring}` });
      return;
    }
    // Com a conversa aberta na frente da pessoa, o aviso só atrapalha
    if (!apple && d.url?.startsWith('/mensagens') && (await windows()).some((c) => c.focused && c.url === new URL(d.url, self.location.origin).href)) return;
    await self.registration.showNotification(d.title || 'Lumus', { body: d.body, icon: '/icon-192.png', data: d.url || '/avisos' });
  })());
});
// Usa a janela já aberta, se houver
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const url = new URL(e.notification.data + (e.action ? `&fazer=${e.action}` : ''), self.location.origin).href;
  e.waitUntil((async () => {
    const open = (await windows())[0];
    try { if (open) { await open.focus(); await open.navigate(url); return; } } catch { /* abre outra abaixo */ }
    await self.clients.openWindow(url);
  })());
});
