import { NavLink, useLocation } from 'react-router-dom';
import { CHANGELOG, hasNews } from '../lib/changelog.js';
import { ICONS } from './icons.js';

const VERSION = `v${CHANGELOG[0].version}`;

// Versão atual, com o ponto quando há novidade não vista. Convidado não tem a tela Novidades: só lê o número
export default function Version({ guest }) {
  const { pathname } = useLocation();
  if (guest) return <span className="version">{VERSION}</span>;
  const news = pathname !== '/novidades' && hasNews();
  return (
    <NavLink to="/novidades" className="version" aria-label={`Novidades, ${VERSION}${news ? ', há novidade não vista' : ''}`} title="Novidades">
      <span className="version-icon"><ICONS.novidades aria-hidden size={20} />{news && <i className="news-dot" />}</span>{VERSION}
    </NavLink>
  );
}
