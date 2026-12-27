import { Link, useSearchParams } from 'react-router-dom';
import { Plus, SlidersHorizontal } from 'lucide-react';
import { areaHref } from '../lib/areas.js';
import { ICONS } from '../components/icons.js';
import AreaForm from '../components/AreaForm.jsx';
import ManageAreas from '../components/ManageAreas.jsx';
import { useSession } from '../session.js';

// Mostra todas, mesmo as que a pessoa tirou do menu: é por aqui que se chega a elas
export default function Areas() {
  const { areas, reload } = useSession();
  const [params, setParams] = useSearchParams();
  const open = params.get('gerenciar');
  const close = () => setParams({}, { replace: true });
  const list = Object.values(areas);
  return (
    <>
      <h1>Áreas</h1>
      <div className="tabs">
        <button className="new" data-guide="nova-area" onClick={() => setParams({ gerenciar: 'nova' })}><Plus aria-hidden size={18} /> Nova área</button>
        <button className="new" data-guide="gerenciar-areas" onClick={() => setParams({ gerenciar: '1' })}><SlidersHorizontal aria-hidden size={18} /> Gerenciar</button>
      </div>
      {!list.length && <p className="muted">Nenhuma área ainda. Toque em Nova área para criar a primeira.</p>}
      <div className="grid">
        {list.map((a) => {
          const Icon = ICONS[a.icon] || ICONS.areas;
          return (
            <Link key={a.id} className="card" style={{ background: a.color }} to={areaHref(a.id)}>
              <Icon aria-hidden size={32} />
              <strong>{a.name}</strong>
              <small>{a.hint}</small>
            </Link>
          );
        })}
      </div>
      {open === 'nova' ? <AreaForm onClose={close} onSaved={async () => { await reload(); close(); }} /> : open && <ManageAreas onClose={close} />}
    </>
  );
}
