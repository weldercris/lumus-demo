// O endereço mudou na 2.20. O antigo continua no ar só para levar ao novo e para os assistentes já conectados (/mcp, que não passa por aqui)
const OLD = 'https://seu-app.vercel.app';
const NEW = 'https://seu-app-novo.vercel.app';

export const newAddress = ({ origin, pathname, search, hash }) => (origin === OLD ? `${NEW}${pathname}${search}${hash}` : '');

// Os avisos ligados no endereço antigo saem, para não chegarem em dobro depois de ligar no novo
export async function leave(to) {
  const off = async () => (await (await navigator.serviceWorker?.getRegistration())?.pushManager?.getSubscription())?.unsubscribe();
  await Promise.race([off().catch(() => {}), new Promise((r) => setTimeout(r, 2000))]);
  window.location.replace(to);
}
