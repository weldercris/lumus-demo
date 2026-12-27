import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { MapPin, Navigation as Arrow, Route as RouteIcon } from 'lucide-react';
import { useChat } from '../lib/chat.js';
import { LOST_AFTER, fmtMeters, fmtSpan, locate, meters, useLocationShare } from '../lib/location.js';
import { useSession } from '../session.js';
import { useRows } from './EntityList.jsx';
import Map from './Map.jsx';
import TripForm from './TripForm.jsx';

const hour = (s) => new Date(s).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
const spot = (p) => ({ lat: p.lat, lng: p.lng, radius: Math.max(20, p.accuracy) });

// Janela aberta pelo alfinete da conversa: a localização de agora ou uma rota ao vivo
export function ShareLocation({ peer, reply, onClose, onSent, onError }) {
  const { sendPlace } = useChat();
  const guest = Boolean(useSession().user.guest_of); // não começa trajeto: vai direto à localização
  const { mine, trips } = useLocationShare();
  const places = useRows('places', ['name', true]);
  const [step, setStep] = useState(guest ? 'here' : 'menu'); // menu, here ou route
  const [here, setHere] = useState(null);
  const [replyTo] = useState(reply); // a conversa limpa a dela ao enviar
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const ref = useRef(null);
  const open = useRef(true);
  useEffect(() => { open.current = true; ref.current?.showModal(); return () => { open.current = false; }; }, []);

  const find = async () => {
    setStep('here'); setHere(null); setError('');
    try { const { coords: c } = await locate(); if (open.current) setHere({ lat: c.latitude, lng: c.longitude, accuracy: c.accuracy }); } catch (e) { if (open.current) setError(e.message); }
  };
  useEffect(() => { if (guest) find(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const send = async (body, extra) => {
    setBusy(true); setError('');
    try { onSent(); await sendPlace(body, extra, peer.id, replyTo); onClose(); } catch (e) { setError(`Não enviou: ${e.message}`); setBusy(false); }
  };
  const started = async (id, name) => {
    onClose(); onSent();
    try { await sendPlace(`Trajeto até ${name}`, { trip_id: id }, peer.id, replyTo); } catch (e) { onError(`O trajeto começou, mas não apareceu na conversa: ${e.message} Toque no alfinete para enviar de novo.`); }
  };
  if (step === 'route') return <TripForm chat places={places.rows || []} partner={peer} onClose={onClose} onStarted={started} />;
  return (
    <dialog ref={ref} className="confirm" onClose={onClose} aria-label={`Enviar para ${peer.name}`}>
      <h2>{step === 'here' ? 'Sua localização' : `Enviar para ${peer.name}`}</h2>
      {step === 'menu' ? <div className="chat-share">
        <button type="button" onClick={find}><MapPin aria-hidden size={24} /><span><strong>Minha localização</strong><small>O lugar onde você está agora</small></span></button>
        {mine ? <button type="button" disabled={busy} onClick={() => send(`Trajeto até ${mine.dest_name}`, { trip_id: mine.id })}><RouteIcon aria-hidden size={24} /><span><strong>Trajeto até {mine.dest_name}</strong><small>Já está em andamento</small></span></button>
          : <button type="button" disabled={!trips || (!places.rows && !places.error)} onClick={() => setStep('route')}><RouteIcon aria-hidden size={24} /><span><strong>Rota</strong><small>Escolha o destino, e {peer.name} acompanha ao vivo</small></span></button>}
      </div> : <>
        {!here && !error && <p role="status" className="muted">Procurando você…</p>}
        {here && <><Map label="Mapa da sua localização" area={spot(here)} markers={[{ id: 'aqui', lat: here.lat, lng: here.lng, icon: 'destino', label: 'Você' }]} />
          <p className={here.accuracy > 500 ? 'notice' : 'muted'}>Precisão de {fmtMeters(Math.max(10, here.accuracy))}.{here.accuracy > 500 ? ' O ponto pode estar longe de você. Pelo celular costuma ser mais exato.' : ''}</p></>}
      </>}
      {error && <p role="alert" className="error">{error}</p>}
      <div className="actions"><button type="button" className="btn ghost" onClick={onClose}>Cancelar</button>
        {step === 'here' && (here || !error ? <button type="button" className="btn" disabled={busy || !here} onClick={() => send('Localização', here)}>Enviar</button> : <button type="button" className="btn" onClick={find}>Tentar de novo</button>)}</div>
    </dialog>
  );
}

export function LocationCard({ onOpen }) {
  return <button type="button" className="chat-place" onClick={onOpen}><i><MapPin aria-hidden size={22} /></i><span><strong>Localização</strong><em>Ver no mapa</em></span></button>;
}

// name vazio: a localização é da própria pessoa
export function LocationView({ message: m, name, onClose, onRoute }) {
  const title = name ? `Localização de ${name}` : 'Sua localização';
  const { mine } = useLocationShare();
  const ref = useRef(null);
  useEffect(() => { ref.current.showModal(); }, []);
  return (
    <dialog ref={ref} className="confirm" onClose={onClose} aria-label={title}>
      <h2>{title}</h2>
      <Map label={`Mapa: ${title}`} area={spot(m)} markers={[{ id: 'ponto', lat: m.lat, lng: m.lng, icon: 'destino' }]} />
      <p className="muted">Enviada em {new Date(m.created_at).toLocaleDateString('pt-BR')} às {hour(m.created_at)}, com precisão de {fmtMeters(Math.max(10, m.accuracy))}. Não acompanha quem se move.</p>
      <div className="actions"><button type="button" className="btn ghost" onClick={onClose}>Fechar</button>
        {onRoute && !mine && <button type="button" className="btn" onClick={() => onRoute({ name: title.slice(0, 40).trim(), lat: m.lat, lng: m.lng, radius: 150 })}><Arrow aria-hidden size={18} /> Abrir rota</button>}</div>
    </dialog>
  );
}

function status(t, now) {
  if (t.status === 'arrived') return `Chegou às ${hour(t.ended_at)}`;
  if (t.status === 'lost') return 'Ficou sem sinal e foi encerrado';
  if (t.status !== 'active') return `Encerrado às ${hour(t.ended_at)}`;
  const age = now - new Date(t.last_at);
  if (age > LOST_AFTER) return `Sem sinal há ${fmtSpan(age)}`;
  return `Ao vivo · faltam ${fmtMeters(meters(t, { lat: t.dest_lat, lng: t.dest_lng }))}`;
}

// O cartão se atualiza com os trajetos, que o app já consulta. O resumo some depois de 15 dias e fica só o texto
export function TripCard({ message: m }) {
  const { trips, refresh } = useLocationShare();
  const { user } = useSession();
  const [open, setOpen] = useState(false);
  const trip = trips?.find((t) => t.id === m.trip_id);
  const [now, setNow] = useState(Date.now());
  const live = trip?.status === 'active';
  useEffect(() => { if (!live) return undefined; const t = setInterval(() => setNow(Date.now()), 5000); return () => clearInterval(t); }, [live]);
  // A mensagem pode chegar antes da próxima consulta dos trajetos
  const missing = Boolean(trips) && !trip;
  useEffect(() => { if (missing) refresh(); }, [missing, refresh]);
  if (!trip) return <p>{m.body}</p>;
  const inside = <><i><RouteIcon aria-hidden size={22} /></i><span><strong>{m.body}</strong><em>{status(trip, now)}</em></span></>;
  // Convidado não tem a tela Localização: acompanha em uma janela
  if (user.guest_of) return <><button type="button" className="chat-place" disabled={!live} onClick={() => setOpen(true)}>{inside}</button>{open && <TripView trip={trip} text={status(trip, now)} onClose={() => setOpen(false)} />}</>;
  return <Link to={`/localizacao?trajeto=${trip.id}`} className="chat-place">{inside}</Link>;
}

function TripView({ trip, text, onClose }) {
  const { people } = useSession();
  const who = people.find((p) => p.id === trip.owner_id);
  const dest = { lat: trip.dest_lat, lng: trip.dest_lng, radius: trip.dest_radius };
  const ref = useRef(null);
  useEffect(() => { ref.current.showModal(); }, []);
  return (
    <dialog ref={ref} className="confirm" onClose={onClose} aria-label={`Trajeto até ${trip.dest_name}`}>
      <h2>{who?.name || 'A outra pessoa'} a caminho de {trip.dest_name}</h2>
      <Map live label={`Mapa do trajeto até ${trip.dest_name}`} color="#2B44B8" area={dest} markers={[{ id: 'destino', ...dest, icon: 'destino', label: trip.dest_name }, ...(trip.lat == null ? [] : [{ id: 'pessoa', lat: trip.lat, lng: trip.lng, icon: trip.vehicle, label: who?.name }])]} />
      <p role="status">{text}</p>
      <div className="actions"><button type="button" className="btn" onClick={onClose}>Fechar</button></div>
    </dialog>
  );
}
