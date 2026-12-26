// O relógio do Android é uma janela do próprio sistema e, com letra grande, passa da tela e esconde o botão Definir.
// Lá, hora e minutos são duas listas; nos outros aparelhos, fica o campo do navegador.
const android = /Android/i.test(navigator.userAgent);
const upTo = (n) => Array.from({ length: n }, (_, i) => String(i).padStart(2, '0'));
const HOURS = upTo(24);
const MINUTES = upTo(60);

// value e onChange usam sempre 'HH:MM', ou '' sem horário
export default function TimeField({ value, onChange, required }) {
  const time = (value || '').slice(0, 5);
  if (!android) return <input type="time" required={required} value={time} onChange={(e) => onChange(e.target.value)} />;
  const [hour, minute] = time ? time.split(':') : ['', ''];
  const list = (options) => options.map((o) => <option key={o} value={o}>{o}</option>);
  return (
    <div className="time-field">
      <select aria-label="Hora" required={required} value={hour} onChange={(e) => onChange(e.target.value && `${e.target.value}:${minute || '00'}`)}>
        {(!required || !hour) && <option value="">--</option>}{list(HOURS)}
      </select>
      <b aria-hidden>:</b>
      <select aria-label="Minutos" disabled={!hour} value={minute} onChange={(e) => onChange(`${hour}:${e.target.value}`)}>
        {!hour && <option value="">--</option>}{list(MINUTES)}
      </select>
    </div>
  );
}
