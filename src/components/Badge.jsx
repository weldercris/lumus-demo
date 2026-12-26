// Número de não lidos no menu
export default function Badge({ count, label = 'não lidas' }) {
  return count > 0 && <em className="badge" aria-label={`${count} ${label}`}>{count > 99 ? '99+' : count}</em>;
}
