import { useCallback, useMemo, useState } from 'react';
import { NavLink, Link, useLocation } from 'react-router-dom';
import { Menu } from 'lucide-react';
import { ICONS } from './icons.js';
import { BRAND } from '../lib/brand.js';
import { areaHref } from '../lib/areas.js';
import { useChat } from '../lib/chat.js';
import { useUnreadNotices } from '../lib/notices.js';
import { useSession } from '../session.js';
import { GuideContext } from '../lib/guide.js';
import Badge from './Badge.jsx';
import Guide from './Guide.jsx';
import MoreSheet from './MoreSheet.jsx';
import TopBar from './TopBar.jsx';
import TripBanner from './TripBanner.jsx';
import Version from './Version.jsx';

const MEMBER = [['/', 'Hoje', 'hoje'], ['/mensagens', 'Chat', 'mensagens'], ['/areas', 'Áreas', 'areas']];
const GUEST = [['/mensagens', 'Chat', 'mensagens'], ['/tour', 'Tour', 'tour'], ['/ajustes', 'Ajustes', 'ajustes']];

export default function Layout({ children }) {
  const { areas, user, pin, partner } = useSession();
  const { unread } = useChat();
  const { pathname } = useLocation();
  const guest = Boolean(user.guest_of);
  const notices = useUnreadNotices(!guest);
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);

  const [run, setRun] = useState(null); // tour guiado em andamento
  const guide = useMemo(() => ({ start: (options = {}) => setRun(options) }), []);
  const endGuide = useCallback(() => setRun(null), []);

  const list = Object.values(areas);
  const shown = guest ? [] : list.filter((a) => a.desktop).map((a) => [areaHref(a.id), a.name, a.icon, a.color]);
  // Tudo o que não está na barra de baixo
  const groups = [
    { wide: true, items: [{ to: '/agenda', label: 'Agenda', icon: 'agenda' }, { to: '/localizacao', label: 'Localização', icon: 'localizacao' }] },
    { title: 'Aplicativo', items: [{ to: '/relogio', label: 'Relógio', icon: 'relogio' }, { to: '/automacoes', label: 'Automações', icon: 'automacoes' }, { to: '/avisos', label: 'Avisos', icon: 'avisos', count: notices }, { to: '/novidades', label: 'Novidades', icon: 'novidades' }, { to: '/tour', label: 'Tour', icon: 'tour' }, { to: '/ajustes', label: 'Ajustes', icon: 'ajustes', photo: user.photo }, ...(pin?.admin ? [{ to: '/usuarios', label: 'Usuários', icon: 'usuarios' }] : [])] },
    { title: 'Suas áreas', manage: true, items: list.filter((a) => a.mobile).map((a) => ({ to: areaHref(a.id), label: a.name, icon: a.icon, color: a.color })) },
  ];
  const inMore = groups.some((g) => g.items.some((i) => pathname === i.to || pathname.startsWith(`${i.to}/`)));
  return (
    <GuideContext.Provider value={guide}>
    <div className="shell">
      <TopBar guest={guest} admin={pin?.admin} photo={user.photo} areas={shown} unread={unread} notices={notices} />
      <header className="top">
        <Link to="/" className="brand"><ICONS.marca aria-hidden size={24} /> {BRAND}</Link>
        <Version guest={guest} />
      </header>
      <main>
        {pin && !pin.licensed && <p className="notice" role="status">Sua licença está inativa: dá para consultar, mas não para criar nem mudar. Fale com quem administra o Lumus.</p>}
        {!guest && pin?.offer && !partner && !pin.offer.mine_ok && pathname !== '/ajustes' && <Link to="/ajustes#dupla" className="notice">{pin.offer.name} e você foram convidados a dividir o mesmo espaço. Toque para responder.</Link>}
        {!guest && <TripBanner />}{children}
      </main>
      <nav className="tabbar" aria-label="Principal" data-guide="menu">
        {(guest ? GUEST : MEMBER).map(([to, label, icon]) => {
          const Icon = ICONS[icon];
          return <NavLink key={to} to={to} end={to === '/'}><Icon aria-hidden size={20} /><span>{label}</span>{to === '/mensagens' && <Badge count={unread} />}</NavLink>;
        })}
        {!guest && <button type="button" className={inMore ? 'active' : ''} data-guide="mais" aria-haspopup="dialog" aria-expanded={open} aria-controls="mais" onClick={() => setOpen(true)}><Menu aria-hidden size={20} /><span>Mais</span><Badge count={notices} label="avisos não lidos" /></button>}
      </nav>
      {!guest && <MoreSheet open={open} onClose={close} groups={groups} />}
      {run && <Guide run={run} onClose={endGuide} setSheet={setOpen} />}
    </div>
    </GuideContext.Provider>
  );
}
