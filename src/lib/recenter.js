// O mapa volta sozinho a seguir a posição, depois de um tempo sem ninguém mexer nele
export const BACK_ROUTE = 8000; // dirigindo
export const BACK_WATCH = 15000; // acompanhando o trajeto de alguém
const TAP = 400; // espera para reconhecer o toque duplo
const WHEEL = 1000; // a roda só mexe no mapa no próximo desenho, que atrasa em computador lento

// onAway: a pessoa mexeu no mapa. onBack: passou o tempo desde que ela soltou. Com o dedo na tela, não conta.
// busy(): a pessoa está com a mão no mapa, e mover a câmera agora cancelaria o gesto. onTap: soltou sem mexer.
// ms 0: só avisa que mexeu, sem voltar sozinho
export function watchIdle({ map, el, ms, onAway, onBack, onTap, page = window }) {
  const down = new Set();
  let away = false; let timer = null; let busy = false; let calm = null;
  const wait = () => {
    clearTimeout(timer);
    if (away && ms && !down.size) timer = setTimeout(() => { away = false; onBack(); }, ms);
  };
  const settle = (after) => {
    clearTimeout(calm);
    if (!down.size) calm = setTimeout(() => { busy = false; if (!away) onTap?.(); }, after);
  };
  const press = (e) => { down.add(e.pointerId); busy = true; clearTimeout(timer); clearTimeout(calm); };
  const lift = (e) => { if (down.delete(e.pointerId)) { wait(); settle(TAP); } };
  const wheel = () => { busy = true; settle(WHEEL); };
  // Gesto da pessoa traz originalEvent, mas a roda do mouse às vezes não: por isso, onde o app espera o gesto, vale a mão no mapa
  map.on('movestart', (e) => { if (e.originalEvent || (ms && busy)) { away = true; onAway(); wait(); } });
  map.on('moveend', wait); // o mapa ainda desliza depois de solto
  el.addEventListener('pointerdown', press, true);
  el.addEventListener('wheel', wheel, { capture: true, passive: true });
  page.addEventListener('pointerup', lift, true);
  page.addEventListener('pointercancel', lift, true);
  return {
    busy: () => busy,
    reset() { away = false; clearTimeout(timer); },
    stop() {
      away = false; clearTimeout(timer); clearTimeout(calm);
      el.removeEventListener('pointerdown', press, true);
      el.removeEventListener('wheel', wheel, true);
      page.removeEventListener('pointerup', lift, true);
      page.removeEventListener('pointercancel', lift, true);
    },
  };
}
