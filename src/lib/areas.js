import { AREAS } from './entities.js';

export const COLORS = [['#17684B', 'Verde'], ['#0C6670', 'Petróleo'], ['#2B44B8', 'Azul'], ['#5B2E91', 'Roxo'], ['#8E1F4F', 'Vinho'], ['#A3261D', 'Vermelho'],
  ['#9A3412', 'Terracota'], ['#7A5200', 'Mostarda'], ['#4D5B12', 'Oliva'], ['#3D4A5C', 'Grafite'], ['#1B1840', 'Índigo']];

// Junta o cadastro (nome, cor, ícone) com os modelos prontos das áreas originais e com a tela de cada pessoa
export function buildAreas(rows, { hidden, order, screens, kanban }) {
  const place = (id) => (order.includes(id) ? order.indexOf(id) : order.length);
  const sorted = [...rows].sort((a, b) => place(a.id) - place(b.id) || a.created_at.localeCompare(b.created_at));
  return Object.fromEntries(sorted.map((a) => {
    const off = hidden.includes(a.id);
    return [a.id, { ...a, tabs: AREAS[a.id]?.tabs || [], hidden: off, kanban: kanban.includes(a.id), desktop: !off && screens[a.id] !== 'mobile', mobile: !off && screens[a.id] !== 'desktop' }];
  }));
}
export const shownAreas = (areas) => Object.values(areas).filter((a) => !a.hidden);
export const areaHref = (id) => (id === 'casa' ? '/casa' : `/area/${id}`);

// Arquivo único com os registros e os anexos da área
export async function downloadBackup(data, user, api) {
  const files = {};
  const attachments = [];
  for (const [table, rows] of Object.entries(data.tables)) {
    if (table === 'chore_logs' || !rows.length) continue;
    const ids = new Set(rows.map((r) => r.id));
    attachments.push(...(await api.attachments(table)).filter((a) => ids.has(a.record_id)));
  }
  const exams = (data.tables.exams || []).filter((r) => r.file_path).map((r) => [r.file_path, api.download]);
  for (const [path, get] of [...exams, ...attachments.map((a) => [a.path, (p) => (p.startsWith('exemplo/') ? api.download(p) : api.getMedia('anexos', p))])]) {
    const blob = await get(path);
    files[path] = { type: blob.type, base64: await new Promise((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => resolve(r.result.split(',')[1] || '');
      r.onerror = () => reject(r.error);
      r.readAsDataURL(blob);
    }) };
  }
  const now = new Date();
  const body = JSON.stringify({ app: 'Lumus', format: 1, exported_at: now.toISOString(), exported_by: user.name, ...data, attachments, files }, null, 2);
  const slug = data.area.name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'area';
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([body], { type: 'application/json' }));
  a.download = `lumus-${slug}-${now.toLocaleDateString('sv')}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
