// Avisos do caminho: os tipos e as contas, sem tela nem banco
import { CarFront, CircleDashed, ChevronsUp, Construction, Flag, ShieldAlert, Siren, Waves } from 'lucide-react';
import { hitsOn } from './signals.js';

const REACH = 25; // metros: a marca sai do GPS de quem passou
const PASS = 60; // leituras seguidas do mesmo ponto são a mesma passagem

// hours: some sozinho depois disso. O banco usa os mesmos tipos e prazos (041)
export const KINDS = [
  { id: 'buraco', name: 'Buraco', icon: CircleDashed, color: '#8A4B14' },
  { id: 'lombada', name: 'Lombada sem sinalização', icon: ChevronsUp, color: '#7A5200' },
  { id: 'obra', name: 'Obra', icon: Construction, color: '#B8480B' },
  { id: 'alagamento', name: 'Alagamento', icon: Waves, color: '#1D5FB8', hours: 24 },
  { id: 'perigo', name: 'Lugar perigoso', icon: ShieldAlert, color: '#A3261D' },
  { id: 'acidente', name: 'Acidente', icon: CarFront, color: '#C2255C', hours: 3 },
  { id: 'radar', name: 'Radar móvel ou blitz', icon: Siren, color: '#5B2E91', hours: 4 },
  { id: 'outro', name: 'Outro', icon: Flag, color: '#3D4A5C' },
];
export const kindOf = (id) => KINDS.find((k) => k.id === id) || KINDS.at(-1);
export const endOf = ({ kind, seen_at }) => { const { hours } = kindOf(kind); return hours ? new Date(Date.parse(seen_at) + hours * 3600000).toISOString() : null; };
// Vale avisar: nem resolvido nem vencido
export const isOpen = (r, now = Date.now()) => !r.resolved_at && (!r.expires_at || Date.parse(r.expires_at) > now);

// Em ordem: [{ id, kind, note, at (metros no caminho), lng, lat }]. Se o caminho passa duas vezes pelo ponto, ele vem duas vezes
export function reportsOn(route, reports) {
  const open = new Map(reports.filter((r) => isOpen(r)).map((r) => [r.id, r]));
  const out = []; const last = new Map(); // última leitura de cada um: { at, off, item }
  for (const { id, at, off } of hitsOn(route, [...open.values()].map((r) => [r.id, r.lng, r.lat]), REACH)) {
    const before = last.get(id);
    if (before && at - before.at <= PASS) {
      if (off < before.off) { before.item.at = at; before.off = off; }
      before.at = at;
      continue;
    }
    const { kind, note, lng, lat } = open.get(id); const item = { id, kind, note: note || '', at, lng, lat };
    out.push(item); last.set(id, { at, off, item });
  }
  return out.sort((a, b) => a.at - b.at);
}
