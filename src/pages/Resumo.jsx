import { useState } from 'react';
import { api } from '../lib/api.js';
import { areaEntity, ENTITIES, topicEntity } from '../lib/entities.js';
import { shownAreas } from '../lib/areas.js';
import { fmtDate, today } from '../lib/scope.js';
import { useSession } from '../session.js';

export default function Resumo() {
  const { user, people, areas: all } = useSession();
  const mine = shownAreas(all);
  // Saúde começa desmarcada; dados do outro só entram se forem "Nosso"
  const [areas, setAreas] = useState(Object.fromEntries(mine.map((a) => [a.id, a.id !== 'saude'])));
  const [therapy, setTherapy] = useState(false);
  const [text, setText] = useState('');
  const [msg, setMsg] = useState('');

  async function generate() {
    try {
      setMsg('Gerando…');
      let out = `# Lumus — resumo de ${user.name} em ${fmtDate(today())}\n`;
      const seen = new Set();
      const categories = await api.list('finance_categories', ['title', true]);
      const topics = await api.list('topics', ['created_at', true]);
      for (const { id, ...area } of mine) {
        if (!areas[id]) continue;
        out += `\n## ${area.name}\n`;
        const tabs = [...area.tabs.map((t) => [t, ENTITIES[t]]), ['topic_items', { ...areaEntity({ id, ...area }), label: 'Registros' }, null, true], ...topics.filter((t) => t.area === id).map((t) => ['topic_items', topicEntity(t), t.id])];
        for (const [table, entity, topicId, direct] of tabs) {
          if (table === 'therapy_notes' && !therapy) continue;
          const rows = (await api.list(table, entity.order))
            .filter((r) => entity.finance || r.owner_id === user.id || r.visibility === 'couple')
            .filter((r) => table !== 'goals' || (r.area === 'casal') === (id === 'casa'))
            .filter((r) => (direct ? r.area === id : !topicId || r.topic_id === topicId))
            .filter((r) => !seen.has(r.id));
          if (!rows.length) continue;
          out += `\n### ${entity.label}\n`;
          for (const r of rows) {
            seen.add(r.id);
            const parts = entity.fields.filter((f) => f.type !== 'file' && f.name !== 'title' && r[f.name] !== null && r[f.name] !== undefined && r[f.name] !== '')
              .map((f) => {
                const v = r[f.name];
                const shown = f.type === 'date' ? fmtDate(v) : f.type === 'check' ? (v ? 'sim' : 'não')
                  : f.type === 'select' ? f.options.find((o) => o[0] === v)?.[1]
                  : f.type === 'category' ? categories.find((c) => c.id === v)?.title
                  : f.type === 'person' ? people.find((p) => p.id === v)?.name : String(v).replace(/\s+/g, ' ');
                return `${f.label}: ${shown}`;
              });
            out += `- ${r.title}${parts.length ? ` (${parts.join('; ')})` : ''}\n`;
          }
        }
      }
      setText(out); setMsg('Revise antes de enviar para qualquer IA.');
    } catch (e) { setMsg(e.message); }
  }

  function download() {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: 'text/markdown' }));
    a.download = `lumus-resumo-${today()}.md`;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  return (
    <>
      <h1>Resumo para IA</h1>
      <div className="chips">
        {mine.map(({ id, ...a }) => <button key={id} className="chip" aria-pressed={areas[id]} onClick={() => setAreas({ ...areas, [id]: !areas[id] })}>{a.name}</button>)}
      </div>
      {areas.saude && <label className="switch"><span>Incluir anotações de terapia</span><input type="checkbox" checked={therapy} onChange={(e) => setTherapy(e.target.checked)} /></label>}
      <button className="btn" onClick={generate}>Gerar</button>
      {msg && <p role="status" className="muted">{msg}</p>}
      {text && (
        <>
          <textarea readOnly rows="16" value={text} aria-label="Resumo gerado" />
          <div className="actions">
            <button className="btn ghost" onClick={() => navigator.clipboard.writeText(text).then(() => setMsg('Copiado.'), () => setMsg('Não consegui copiar.'))}>Copiar</button>
            <button className="btn" onClick={download}>Baixar .md</button>
          </div>
        </>
      )}
    </>
  );
}
