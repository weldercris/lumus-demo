import { useSession } from '../session.js';
import { Bar, Card, areaPath, more } from './Card.jsx';
import { details, ownerTag, useCategories, useRows } from './EntityList.jsx';

// Resumo de uma aba da área: o que está em aberto, com link para abrir a aba
export default function TabCard({ area, icon, color, tab, label, table, entity, filter }) {
  const { user, people } = useSession();
  const { rows, error } = useRows(table, entity.order);
  const categories = useCategories(entity);
  const visible = (rows || []).filter((r) => !filter || filter(r));
  const open = visible.filter((r) => !entity.check || !r[entity.check]);
  const empty = error || (!rows ? 'Carregando…'
    : !visible.length ? 'Nada por aqui ainda.'
    // Só a quantidade: quem está ao lado da tela não lê os títulos
    : entity.alwaysPrivate ? `${visible.length} ${visible.length > 1 ? 'registros' : 'registro'}, só você vê.`
    : !open.length ? 'Tudo concluído.' : null);

  return (
    <Card title={label} icon={icon} color={color} to={areaPath(area, tab)} empty={empty}>
      {open.slice(0, 3).map((r) => {
        if (r.progress !== undefined) return <Bar key={r.id} label={r.title} value={`${r.progress}%`} percent={r.progress} />;
        if (r.total_pages) return <Bar key={r.id} label={r.title} value={`${r.current_page || 0} de ${r.total_pages}`} percent={((r.current_page || 0) / r.total_pages) * 100} />;
        const info = [details(r, entity, people, categories), ownerTag(r, entity, user, people)].filter(Boolean).join(' · ');
        return <p key={r.id}><strong>{r.title}</strong>{info && <><br /><small>{info}</small></>}</p>;
      })}
      {more(open.length - 3)}
    </Card>
  );
}
