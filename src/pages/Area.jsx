import { useEffect, useState } from 'react';
import { Navigate, useParams, useSearchParams } from 'react-router-dom';
import { Pencil, Plus, SlidersHorizontal } from 'lucide-react';
import { areaEntity, DIRECT, ENTITIES, topicEntity } from '../lib/entities.js';
import { api } from '../lib/api.js';
import { ICONS } from '../components/icons.js';
import { defaultVisibility } from '../lib/scope.js';
import { useSession } from '../session.js';
import Board from '../components/Board.jsx';
import EntityList, { useRows } from '../components/EntityList.jsx';
import ManageAreas from '../components/ManageAreas.jsx';
import ManageTabs from '../components/ManageTabs.jsx';
import TabCard from '../components/TabCard.jsx';
import TopicForm from '../components/TopicForm.jsx';
import FinanceSummary from '../components/FinanceSummary.jsx';

// Tudo o que eu posso ver da área: o meu e o que a outra pessoa liberou
export default function Area({ fixed }) {
  const id = useParams().id || fixed;
  const [params, setParams] = useSearchParams();
  const { user, prefs, areas } = useSession();
  const area = areas[id];
  const { rows, error, reload } = useRows('topics', ['created_at', true]);
  const activeTabs = useRows('active_tabs');
  const free = useRows('topic_items');
  const [theirs, setTheirs] = useState(null); // modelos prontos em que a outra pessoa tem algo que eu vejo
  const goalArea = id === 'casa' ? 'casal' : 'profissional';
  useEffect(() => {
    if (!area) return undefined;
    let current = true;
    setTheirs(null);
    Promise.all(area.tabs.filter((t) => !ENTITIES[t].noLink).map(async (t) => [t, (await api.list(t)).some((r) => r.owner_id !== user.id && (t !== 'goals' || r.area === goalArea))]))
      .then((list) => current && setTheirs(list.filter(([, has]) => has).map(([t]) => t))).catch(() => current && setTheirs([]));
    return () => { current = false; };
  }, [id]); // eslint-disable-line react-hooks/exhaustive-deps
  const [version, setVersion] = useState(0); // refaz a soma quando um lançamento muda
  const [managingAreas, setManagingAreas] = useState(false);
  const [managing, setManaging] = useState(false);
  const [editing, setEditing] = useState(undefined); // undefined = fechado, null = novo
  if (!area) return <Navigate to="/areas" replace />;

  const tab = params.get('aba');
  const topics = (rows || []).filter((t) => t.area === id);
  const active = (activeTabs.rows || []).filter((h) => h.area === id);
  // Um link direto (ex.: da tela Hoje) abre a aba mesmo que ela não tenha sido adicionada
  const tabs = area.tabs.filter((t) => t === tab || active.some((h) => h.tab === t) || theirs?.includes(t));
  const loaded = (rows || error) && (free.rows || free.error) && theirs && (activeTabs.rows || activeTabs.error);
  const openTab = (t) => setParams(t ? { aba: t } : {}, { replace: true });
  const Icon = ICONS[area.icon] || ICONS.areas;
  // Metas do casal e profissionais moram na mesma tabela, separadas por "area"
  const byGoalArea = (r) => r.area === goalArea;
  // Registros direto na área, sem tópico.
  const isDirect = (r) => r.area === id;
  const hasDirect = (free.rows || []).some(isDirect);
  const alone = !tabs.length && !topics.length;
  const direct = { tab: DIRECT, label: alone ? 'Lista' : 'Geral', table: 'topic_items', entity: areaEntity(area), filter: isDirect, extra: { area: id } };
  const sources = [
    direct,
    ...tabs.map((t) => ({ tab: t, label: tabLabel(t, id), table: t, entity: ENTITIES[t], ...(t === 'goals' && { filter: byGoalArea, extra: { area: goalArea } }) })),
    ...topics.map((t) => ({ tab: t.id, label: t.title, table: 'topic_items', entity: topicEntity(t), filter: (r) => r.topic_id === t.id, extra: { topic_id: t.id } })),
  ];
  // Com o kanban ligado, a área abre no quadro; tocar em um tópico continua abrindo a lista dele
  const actions = area.kanban ? sources.filter((s) => s.entity.kanban) : [];
  const onBoard = actions.length > 0 && !sources.some((s) => s.tab === tab);
  // Sem registro direto, a área abre no primeiro modelo ou tópico, como antes
  const current = sources.find((s) => s.tab === tab) || (hasDirect ? direct : sources.find((s) => s !== direct) || direct);
  const topic = topics.find((t) => t.id === current.tab);
  const others = sources.filter((s) => (onBoard ? !s.entity.kanban : s !== current && (s !== direct || hasDirect)));
  const models = area.tabs.filter((t) => !active.some((h) => h.tab === t)).map((t) => [t, tabLabel(t, id)]);

  return (
    <>
      <div className="banner" style={{ background: area.color }}>
        <div><h1>{area.name}</h1><p>{area.hint}</p></div>
        <button type="button" className="banner-btn" aria-label="Gerenciar áreas" onClick={() => setManagingAreas(true)}><ICONS.areas aria-hidden size={18} /><span className="only-desktop">Gerenciar áreas</span><span className="only-mobile">Áreas</span></button>
        <Icon aria-hidden size={40} />
      </div>
      {managingAreas && <ManageAreas onClose={() => setManagingAreas(false)} />}
      {id === 'financas' && tabs.includes('transactions') && <FinanceSummary version={version} />}
      <div className="tabs" role="tablist">
        {loaded && actions.length > 0 && <button role="tab" aria-selected={onBoard} onClick={() => openTab()}>Quadro</button>}
        {/* Uma aba só não precisa de nome */}
        {loaded && (sources.length > 1 || actions.length > 0) && sources.map((s) => <button key={s.tab} role="tab" aria-selected={!onBoard && s === current} onClick={() => openTab(s.tab)}>{s.label}</button>)}
        <button className="new" data-guide="novo-topico" onClick={() => setEditing(null)}><Plus aria-hidden size={18} /> Novo tópico</button>
        {(active.length > 0 || topics.length > 0) && <button className="new" onClick={() => setManaging(true)}><SlidersHorizontal aria-hidden size={18} /> Gerenciar tópicos</button>}
      </div>
      {(error || activeTabs.error || free.error) && <p role="alert" className="error">{error || activeTabs.error || free.error}</p>}
      {topic && !onBoard && <button className="link edit" onClick={() => setEditing(topic)}><Pencil aria-hidden size={16} /> Editar tópico</button>}
      {loaded && onBoard && <>
        <Board key={id} sources={actions} visibility={defaultVisibility(prefs, id)} color={area.color} onChanged={free.reload} />
        {others.length > 0 && <div className="dash-cards">{others.map((o) => <TabCard key={o.tab} area={id} icon={area.icon} color={area.color} {...o} />)}</div>}
      </>}
      {loaded && !onBoard && <div className={others.length ? 'dash-body area-body' : undefined}>
        <div className="area-main">
      {current.entity.alwaysPrivate && <p className="muted">{area.visibility === 'private' ? 'Só você vê esta área.' : 'Só você vê esta aba.'}</p>}
      <EntityList key={`${id}-${current.tab}`} table={current.table} entity={current.entity} visibility={defaultVisibility(prefs, id)} color={area.color}
        extra={current.extra} filter={current.filter} onChanged={() => { setVersion((v) => v + 1); if (current === direct) { free.reload(); if (!alone) openTab(DIRECT); } }} />
      {alone && models.length > 0 && <p className="muted">Para usar os modelos prontos desta área ({models.map(([, l]) => l.toLowerCase()).join(', ')}), toque em Novo tópico.</p>}
        </div>
        {others.length > 0 && <div className="dash-cards">{others.map((o) => <TabCard key={o.tab} area={id} icon={area.icon} color={area.color} {...o} />)}</div>}
      </div>}
      {managing && (
        <ManageTabs area={id} tabs={area.tabs.filter((t) => active.some((h) => h.tab === t)).map((t) => [t, tabLabel(t, id)])} active={active} topics={topics} onClose={() => setManaging(false)}
          onChange={async (t) => { await activeTabs.reload(); if (t === tab) openTab(); }}
          onEdit={(t) => { setManaging(false); setEditing(t); }} />
      )}
      {editing !== undefined && (
        <TopicForm area={id} onlyMe={area.visibility === 'private'} topic={editing} models={models}
          count={(t, list) => list.filter((r) => t !== 'goals' || r.area === goalArea).length}
          onModel={async (t) => { setEditing(undefined); await activeTabs.reload(); openTab(t); }} onClose={() => setEditing(undefined)}
          onSaved={async (saved) => { setEditing(undefined); await reload(); openTab(saved?.id); }} />
      )}
    </>
  );
}

const tabLabel = (table, areaId) => (table === 'goals' && areaId === 'casa' ? 'Metas do casal' : ENTITIES[table].label);
