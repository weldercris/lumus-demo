// Sons do relógio, gerados no aparelho. O navegador só libera som depois de um toque na tela
export const SOUNDS = [['sino', 'Sino'], ['digital', 'Digital'], ['suave', 'Suave'], ['urgente', 'Urgente']];

// [começo, frequência, duração, forma da onda], em segundos; every é quando recomeça
const TUNES = {
  sino: { every: 2.4, notes: [[0, 880, 1.8, 'sine'], [0, 1760, 1, 'sine'], [0.7, 659, 1.6, 'sine'], [0.7, 1318, 0.8, 'sine']] },
  digital: { every: 1.2, notes: [0, 0.16, 0.32, 0.48].map((t) => [t, 2000, 0.09, 'square']) },
  suave: { every: 3.2, notes: [[0, 523, 1.4, 'triangle'], [0.45, 659, 1.4, 'triangle'], [0.9, 784, 1.4, 'triangle'], [1.35, 1046, 1.7, 'triangle']] },
  radar: { every: 3, notes: [[0, 1175, 0.16, 'triangle'], [0.2, 1568, 0.3, 'triangle']] }, // só na rota, fora da escolha do relógio
  urgente: { every: 0.8, notes: [[0, 960, 0.36, 'sawtooth'], [0.4, 720, 0.36, 'sawtooth']] },
};

let ctx = null;
const wake = () => { ctx ||= new (window.AudioContext || window.webkitAudioContext)(); if (ctx.state !== 'running') ctx.resume().catch(() => {}); return ctx; };
export const canPlay = () => ctx?.state === 'running';
export function unlockSound() {
  const go = () => { try { wake(); } catch { /* aparelho sem som */ } };
  ['pointerup', 'keydown'].forEach((e) => document.addEventListener(e, go, { capture: true, passive: true }));
}

// Toca sem parar até chamar o que ela devolve. Começa baixo e sobe em 15 segundos
export function playSound(name, { once = false } = {}) {
  const tune = TUNES[name] || TUNES.sino;
  let timer = null, master = null;
  try {
    const c = wake();
    master = c.createGain();
    master.connect(c.destination);
    master.gain.setValueAtTime(once ? 0.5 : 0.25, c.currentTime);
    if (!once) master.gain.linearRampToValueAtTime(1, c.currentTime + 15);
    const round = () => {
      if (c.state !== 'running') return; // ainda sem toque na tela: tenta na próxima volta
      tune.notes.forEach(([at, freq, long, type]) => {
        const start = c.currentTime + 0.03 + at;
        const osc = c.createOscillator(), env = c.createGain();
        osc.type = type; osc.frequency.value = freq;
        const top = type === 'square' || type === 'sawtooth' ? 0.25 : 0.45;
        env.gain.setValueAtTime(0.0001, start);
        env.gain.exponentialRampToValueAtTime(top, start + 0.02);
        env.gain.exponentialRampToValueAtTime(0.0001, start + long);
        osc.connect(env).connect(master);
        osc.start(start); osc.stop(start + long + 0.05);
      });
    };
    if (c.state === 'running') round(); else c.resume().then(round).catch(() => {});
    if (!once) timer = setInterval(round, tune.every * 1000);
  } catch { /* sem som: a tela e a vibração continuam */ }
  const buzz = () => navigator.vibrate?.([500, 250, 500]);
  let shake = null;
  if (!once) { buzz(); shake = setInterval(buzz, 2000); }
  return () => { clearInterval(timer); clearInterval(shake); if (!once) navigator.vibrate?.(0); try { master?.disconnect(); } catch { /* já solto */ } };
}
