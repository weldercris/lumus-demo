import { ChevronDown } from 'lucide-react';
import { ICONS } from './icons.js';

// Seção que abre ao tocar. lead entra no lugar do ícone. No mesmo grupo, abrir uma fecha a outra
export default function Fold({ id, group, icon, lead, title, hint, open, children }) {
  const Icon = ICONS[icon];
  return (
    <details id={id} name={group} className="fold" open={open}>
      <summary data-guide={id && `ajustes-${id}`}>
        {lead || (Icon && <Icon aria-hidden size={22} />)}
        <span><strong>{title}</strong>{hint && <small>{hint}</small>}</span>
        <ChevronDown aria-hidden size={20} className="fold-arrow" />
      </summary>
      <div className="fold-body">{children}</div>
    </details>
  );
}
