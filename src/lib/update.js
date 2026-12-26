// Atualização sozinha: compara os arquivos da página aberta com os que estão no ar e recarrega na primeira pausa segura
const CHECK_EVERY = 60000;
const PAUSE = 3000; // sem toque nem tecla
const TRIED = 'lumus-atualizou';
const files = (doc) => [...doc.querySelectorAll('script[type="module"][src], link[rel="stylesheet"][href]')]
  .map((el) => el.getAttribute('src') || el.getAttribute('href')).filter((f) => f.startsWith('/assets/')).sort().join();

export function watchUpdates() {
  const current = files(document);
  if (!current) return;
  const typed = new Set(); // campos em que a pessoa escreveu e que ainda estão na tela
  let next = null, touched = 0, checking = false;

  const reload = (version) => {
    // Se a versão nova não veio na primeira vez, espera em vez de recarregar sem parar
    const [last, at] = (sessionStorage.getItem(TRIED) || '').split('|');
    if (last === version && Date.now() - Number(at) < 10 * 60000) return false;
    sessionStorage.setItem(TRIED, `${version}|${Date.now()}`);
    window.location.reload();
    return true;
  };
  const free = () => {
    typed.forEach((el) => { if (!el.isConnected || !el.value) typed.delete(el); });
    return !typed.size && Date.now() - touched > PAUSE && !document.querySelector('dialog[open], [data-busy]') // [data-busy]: áudio gravando ou tocando
      && window.location.pathname !== '/oauth/consent' // autorização de assistente pela metade
      && !localStorage.getItem('lumus-trajeto'); // enviando o trajeto: o iPhone poderia pedir a localização de novo
  };
  const apply = () => { if (next && navigator.onLine && free()) reload(next); };
  const check = async () => {
    if (document.hidden || checking) return;
    checking = true;
    try {
      const res = await fetch('/', { cache: 'no-store' });
      const found = res.ok ? files(new DOMParser().parseFromString(await res.text(), 'text/html')) : '';
      if (found) next = found === current ? null : found;
    } catch { /* sem internet: tenta na próxima */ }
    checking = false;
    apply();
  };

  ['pointerdown', 'pointermove', 'keydown', 'dragover', 'touchmove'].forEach((e) => document.addEventListener(e, () => { touched = Date.now(); }, { passive: true, capture: true }));
  document.addEventListener('input', ({ target: el }) => { if (el.matches?.('textarea, input:not([type=checkbox], [type=radio], [type=range])')) typed.add(el); }, true);
  document.addEventListener('visibilitychange', check);
  // Tela que só existe na versão antiga: buscar a nova resolve
  window.addEventListener('vite:preloadError', (e) => { if (reload('tela')) e.preventDefault(); });
  setInterval(check, CHECK_EVERY);
  setInterval(apply, 1000);
  check();
}
