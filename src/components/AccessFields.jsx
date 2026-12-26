import { LEVELS, writes } from '../lib/access.js';

// O que um assistente pode ler e onde pode registrar. Usado ao conectar e em Ajustes. named: já tem nome próprio, dispensa apelido
export default function AccessFields({ value: v, onChange, areas, topics, named }) {
  const set = (patch) => onChange({ ...v, ...patch });
  const level = (id, name, n, min, onPick, className) => (
    <li key={id}>
      <label className={className}>
        <span>{name}</span>
        <select aria-label={name} value={Math.max(n, min)} onChange={(e) => onPick(Number(e.target.value))}>
          {LEVELS.map((l, i) => i >= min && <option key={l} value={i}>{l}</option>)}
        </select>
      </label>
    </li>
  );
  return (
    <>
      {!named && <label><span>Apelido (opcional)</span><input type="text" maxLength={40} placeholder="Ex.: Agente do trabalho" value={v.label} onChange={(e) => set({ label: e.target.value })} /></label>}
      <div className="group scope" role="radiogroup" aria-label="O que ele acessa">
        <span>O que ele acessa</span>
        <label className="inline"><input type="radio" name="scope" checked={!v.all} onChange={() => set({ all: false })} /><span>Só o que eu escolher</span></label>
        <label className="inline"><input type="radio" name="scope" checked={v.all} onChange={() => set({ all: true })} /><span>Tudo o que eu vejo, inclusive áreas novas</span></label>
      </div>
      {v.all ? (
        <div>
          <label className="inline"><input type="checkbox" checked={v.health} onChange={(e) => set({ health: e.target.checked })} /><span>Incluir a área Saúde</span></label>
          <label className="inline"><input type="checkbox" checked={v.write} onChange={(e) => set({ write: e.target.checked })} /><span>Pode registrar: criar itens e tópicos, lançar gastos e concluir</span></label>
        </div>
      ) : (
        <>
          <ul className="access">
            {Object.values(areas).flatMap((a) => {
              const n = v.areas[a.id] || 0;
              return [
                level(a.id, a.name, n, 0, (x) => set({ areas: { ...v.areas, [a.id]: x } })),
                // Com a área toda liberada para registrar, não há o que abrir a mais por tópico
                ...(n === 2 ? [] : topics.filter((t) => t.area === a.id).map((t) => level(t.id, t.title, v.topics[t.id] || 0, n, (x) => set({ topics: { ...v.topics, [t.id]: x } }), 'topic'))),
              ];
            })}
          </ul>
          <p className="muted">Registrar é criar itens, lançar gastos e concluir; com a área toda, também criar tópicos. Áreas novas começam fechadas.</p>
        </>
      )}
      <div className="perms">
        {writes(v) && <label className="inline"><input type="checkbox" checked={v.edit} onChange={(e) => set({ edit: e.target.checked })} /><span>Pode editar registros onde ele registra, os seus e os de vocês dois. O que havia antes fica no histórico</span></label>}
        <label className="inline"><input type="checkbox" checked={v.calendar} onChange={(e) => set({ calendar: e.target.checked })} /><span>Cuidar da agenda: ele vê e cria eventos, e registra no Google Agenda os que faltam</span></label>
        {v.calendar && <label className="inline"><input type="checkbox" checked={v.calendarDelete} onChange={(e) => set({ calendarDelete: e.target.checked })} /><span>Pode apagar eventos da agenda, os seus e os de vocês dois</span></label>}
      </div>
    </>
  );
}
