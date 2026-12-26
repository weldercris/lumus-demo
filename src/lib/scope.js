// Quem pode ver cada registro é regra do banco: a tela mostra tudo o que ele entrega
export const canEdit = (row, userId) => !row.visibility || row.owner_id === userId || row.visibility === 'couple';

// Preferências de tela, com os mesmos padrões do banco
export const readPrefs = (row) => ({ visibility: row?.area_visibility ?? { saude: 'private', casa: 'couple' }, hidden: row?.hidden_areas ?? [], order: row?.area_order ?? [], screens: row?.area_screens ?? {}, kanban: row?.kanban_areas ?? [] });
export const defaultVisibility = (prefs, area) => prefs.visibility[area] ?? 'shared';

// Data local (não usar toISOString: à noite ela já vira o dia seguinte)
export function today(offset = 0) {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
export const fmtDate = (s) => (s ? s.split('-').reverse().join('/') : '');
export const money = (v) => Number(v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
