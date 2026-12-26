import { Link, useLocation } from 'react-router-dom';
import { MapPin } from 'lucide-react';
import { useLocationShare } from '../lib/location.js';
import { useSession } from '../session.js';

// Em qualquer tela: há um trajeto em andamento
export default function TripBanner() {
  const { user, people } = useSession();
  const { active, sharing } = useLocationShare();
  const { pathname } = useLocation();
  if (pathname === '/localizacao') return null;
  return active.map((t) => (
    <Link key={t.id} to={`/localizacao?trajeto=${t.id}`} className="notice trip-banner"><MapPin aria-hidden size={20} />
      <span>{t.owner_id === user.id ? `Seu trajeto até ${t.dest_name} ${sharing ? 'está sendo compartilhado' : 'não está sendo enviado deste aparelho'}` : `${people.find((p) => p.id === t.owner_id)?.name || 'Alguém'} está a caminho de ${t.dest_name}`}</span></Link>
  ));
}
