// Aparência deste aparelho: o app (claro, escuro ou igual ao aparelho) e o mapa, que pode seguir o app ou ter a própria.
// O index.html repete a conta de isDark para a tela já nascer na cor certa
import { useSyncExternalStore } from 'react';

const APP = 'lumus-tema';
const MAP = 'lumus-tema-mapa';
const CHANGED = 'lumus-tema-mudou';
const saved = {}; // vale até fechar, se o navegador não deixar guardar
const read = (key) => { try { return localStorage.getItem(key) ?? saved[key]; } catch { return saved[key]; } };
const write = (key, value) => { saved[key] = value; try { localStorage.setItem(key, value); } catch { /* navegação privada */ } apply(); };
const system = () => window.matchMedia('(prefers-color-scheme: dark)');

export const appTheme = () => read(APP) || 'claro'; // claro, escuro ou aparelho
export const mapTheme = () => read(MAP) || 'app'; // app, claro ou escuro
export const setAppTheme = (v) => write(APP, v);
export const setMapTheme = (v) => write(MAP, v);
export const isDark = () => appTheme() === 'escuro' || (appTheme() === 'aparelho' && system().matches);
export const isMapDark = () => (mapTheme() === 'app' ? isDark() : mapTheme() === 'escuro');

function apply() {
  document.documentElement.dataset.theme = isDark() ? 'escuro' : 'claro';
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', isDark() ? '#0D0B20' : '#1B1840');
  window.dispatchEvent(new Event(CHANGED));
}
export function watchTheme() {
  apply();
  system().addEventListener('change', apply);
  window.addEventListener('storage', (e) => { if (e.key === APP || e.key === MAP) apply(); }); // outra aba
}
export function onTheme(fn) { window.addEventListener(CHANGED, fn); return () => window.removeEventListener(CHANGED, fn); }
export const useTheme = (get) => useSyncExternalStore(onTheme, get);
