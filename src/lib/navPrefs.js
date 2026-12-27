// Minha rota, neste aparelho: o veículo fixo e a figura que mostra a pessoa andando no mapa
import { useSyncExternalStore } from 'react';

const FIXED = 'lumus-veiculo-fixo';
const LAST = 'lumus-veiculo'; // o último usado, quando não há fixo
const PUCK = 'lumus-figura';
const CHANGED = 'lumus-rota-mudou';
const KINDS = ['carro', 'moto', 'onibus', 'ape']; // as chaves de VEHICLES, em location.js; o teste confere

// upright: fica em pé na tela. As outras apontam para a frente e giram com o caminho
export const PUCKS = [
  { id: 'seta', name: 'Seta', upright: false },
  { id: 'carro', name: 'Carro', upright: false },
  { id: 'moto', name: 'Moto', upright: false },
  { id: 'foguete', name: 'Foguete', upright: false },
  { id: 'aviao', name: 'Avião de papel', upright: false },
  { id: 'noel', name: 'Papai Noel', upright: true },
  { id: 'raio', name: 'Raio', upright: true },
  { id: 'disco', name: 'Disco voador', upright: true },
  { id: 'gato', name: 'Gato', upright: true },
  { id: 'cachorro', name: 'Cachorro', upright: true },
  { id: 'unicornio', name: 'Unicórnio', upright: true },
  { id: 'dinossauro', name: 'Dinossauro', upright: true },
  { id: 'coracao', name: 'Coração', upright: true },
  { id: 'estrela', name: 'Estrela', upright: true },
  { id: 'coroa', name: 'Coroa', upright: true },
  { id: 'abobora', name: 'Abóbora', upright: true },
];

const saved = {}; // vale até fechar, se o navegador não deixar guardar
const read = (key) => { try { return localStorage.getItem(key) ?? saved[key]; } catch { return saved[key]; } };
const write = (key, value) => { saved[key] = value; try { localStorage.setItem(key, value); } catch { /* navegação privada */ } window.dispatchEvent(new Event(CHANGED)); };
const kind = (key) => { const v = read(key); return KINDS.includes(v) ? v : null; };

export const fixedVehicle = () => kind(FIXED);
export const setFixedVehicle = (k) => write(FIXED, k || '');
export const setLastVehicle = (k) => write(LAST, k);
export const startVehicle = () => fixedVehicle() || kind(LAST) || 'carro';
export const puckId = () => { const id = read(PUCK); return PUCKS.some((p) => p.id === id) ? id : 'seta'; };
export const setPuck = (id) => write(PUCK, id);

function subscribe(fn) {
  window.addEventListener(CHANGED, fn); window.addEventListener('storage', fn); // storage: outra aba
  return () => { window.removeEventListener(CHANGED, fn); window.removeEventListener('storage', fn); };
}
// { fixed: veículo fixo ou null, puck: a figura escolhida, um item de PUCKS }
export function useNavPrefs() {
  const fixed = useSyncExternalStore(subscribe, fixedVehicle);
  const id = useSyncExternalStore(subscribe, puckId);
  return { fixed, puck: PUCKS.find((p) => p.id === id) };
}
