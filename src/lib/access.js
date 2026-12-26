// Permissão de um assistente na tela. Nível: 0 não acessa, 1 lê, 2 lê e registra
export const LEVELS = ['Não acessa', 'Só lê', 'Lê e registra'];
export const EMPTY = { label: '', all: false, health: false, write: false, calendar: false, calendarDelete: false, edit: false, areas: {}, topics: {} };

export function fromRows(row, access) {
  if (!row) return EMPTY;
  const of = (key) => Object.fromEntries(access.filter((x) => x.client_id === row.client_id && x[key]).map((x) => [x[key], x.can_write ? 2 : 1]));
  return { label: row.label || '', all: row.all_areas, health: row.health, write: row.can_write, calendar: row.calendar, calendarDelete: row.calendar_delete, edit: Boolean(row.can_edit), areas: of('area'), topics: of('topic_id') };
}

// Editar só faz sentido onde ele já registra
export const writes = (v) => (v.all ? v.write : [...Object.values(v.areas), ...Object.values(v.topics)].includes(2));

// O tópico só conta quando abre mais do que a área dele já abre
export const extraTopics = (v, topics) => topics.filter((t) => (v.topics[t.id] || 0) > (v.areas[t.area] || 0));

export function toArgs(clientId, v, topics) {
  const areas = Object.entries(v.areas).filter(([, n]) => n > 0).map(([area, n]) => ({ area, can_write: n === 2 }));
  const extra = extraTopics(v, topics).map((t) => ({ topic_id: t.id, can_write: v.topics[t.id] === 2 }));
  return { p_client: clientId, p_label: v.label, p_all: v.all, p_health: v.health, p_write: v.write, p_calendar: v.calendar, p_calendar_delete: v.calendar && v.calendarDelete, p_edit: writes(v) && v.edit, p_access: v.all ? [] : [...areas, ...extra] };
}

export function describe(v, areas, topics) {
  const extra = (writes(v) && v.edit ? ' Pode editar registros.' : '') + (v.calendar ? ` Cuida da agenda${v.calendarDelete ? ' e pode apagar eventos' : ''}.` : '');
  if (v.all) return `Tudo o que você vê, ${v.health ? 'com' : 'menos'} Saúde. ${v.write ? 'Lê e registra.' : 'Só lê.'}${extra}`;
  const list = [
    ...Object.values(areas).filter((a) => v.areas[a.id]).map((a) => `${a.name} (${LEVELS[v.areas[a.id]].toLowerCase()})`),
    ...extraTopics(v, topics).map((t) => `${areas[t.area]?.name} › ${t.title} (${LEVELS[v.topics[t.id]].toLowerCase()})`),
  ];
  return (list.length ? `Só: ${list.join(', ')}.` : 'Nenhuma área liberada.') + extra;
}
