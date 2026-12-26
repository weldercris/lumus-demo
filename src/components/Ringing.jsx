import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { AlarmClock, Timer } from 'lucide-react';
import { useClock } from '../lib/clock.js';
import { canPlay, playSound, unlockSound } from '../lib/sound.js';
import { hourOf } from '../lib/schedule.js';
import { useSession } from '../session.js';
import './clock.css';

unlockSound();

// Alarme ou temporizador tocando, por cima de qualquer tela. Só fecha ao parar ou adiar
export default function Ringing() {
  const { people } = useSession();
  const { ringing, rings, answer } = useClock();
  const { pathname, search } = useLocation();
  const go = useNavigate();
  const ref = useRef(null);
  const [mute, setMute] = useState(false);
  const ring = ringing[0];

  // Veio do botão do aviso: já para ou adia
  useEffect(() => {
    const q = new URLSearchParams(search);
    const found = pathname === '/relogio' && rings.find((r) => r.id === q.get('toque'));
    if (!found) return;
    if (q.get('fazer')) answer(found, q.get('fazer') === 'adiar');
    go('/relogio', { replace: true });
  }, [pathname, search, rings, answer, go]);

  const id = ring?.id, sound = ring?.sound;
  useEffect(() => {
    if (!id) return undefined;
    const el = ref.current;
    if (!el.open) el.showModal();
    const stop = playSound(sound);
    const check = setInterval(() => setMute(!canPlay()), 700);
    return () => { stop(); clearInterval(check); setMute(false); };
  }, [id, sound]);

  if (!ring) return null;
  const alarm = ring.kind === 'alarm', Icon = alarm ? AlarmClock : Timer;
  const from = ring.by_id && people.find((p) => p.id === ring.by_id)?.name;
  return (
    <dialog key={ring.id} ref={ref} className="confirm ringing" aria-label={alarm ? 'Alarme tocando' : 'Temporizador tocando'} onCancel={(e) => e.preventDefault()} onClose={() => { if (ref.current && !ref.current.open) ref.current.showModal(); }}>
      <Icon aria-hidden size={56} className="ring-icon" />
      <p className="ring-time">{alarm ? hourOf(ring.due_at) : 'Tempo!'}</p>
      {ring.label && <h2>{ring.label}</h2>}
      {from && <p>De {from}</p>}
      {mute && <p className="ring-mute">Toque na tela para o som sair.</p>}
      <button type="button" className="btn lime ring-stop" onClick={() => answer(ring, false)}>Parar</button>
      <button type="button" className="btn ghost" onClick={() => answer(ring, true)}>{alarm ? `Adiar ${ring.snooze} min` : 'Mais 1 minuto'}</button>
      {ringing.length > 1 && <small>Mais {ringing.length - 1} tocando</small>}
    </dialog>
  );
}
