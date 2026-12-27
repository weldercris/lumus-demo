import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import { MapPin, Navigation as Arrow, Pencil, Play, Plus, Route as RouteIcon, Trash2, Zap } from 'lucide-react';
import { api } from '../lib/api.js';
import { LOST_AFTER, VEHICLES, fmtMeters, fmtSpan, meters, useLocationShare } from '../lib/location.js';
import { useSession } from '../session.js';
import { useRows } from '../components/EntityList.jsx';
import { useConfirm } from '../components/Confirm.jsx';
import { addressText } from '../lib/route.js';
import Avatar from '../components/Avatar.jsx';
import Map from '../components/Map.jsx';
import NavPrefs from '../components/NavPrefs.jsx';
import RoadReports from '../components/RoadReports.jsx';
import SignalLearning from '../components/SignalLearning.jsx';
import Navigation, { WatchTrip } from '../components/Navigation.jsx';
import PlaceForm from '../components/PlaceForm.jsx';
import TripForm from '../components/TripForm.jsx';

const hour = (s) => new Date(s).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
const day = (s) => new Date(s).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
const vehicleName = (k) => VEHICLES.find((v) => v[0] === k)?.[1];

function result(t) {
  if (t.status === 'arrived') return t.gap_since ? `Chegada confirmada às ${hour(t.ended_at)}, depois de ficar sem sinal desde ${hour(t.gap_since)}.` : `Chegou às ${hour(t.ended_at)}, em ${fmtSpan(new Date(t.ended_at) - new Date(t.started_at))}.`;
  if (t.status === 'lost') return `Ficou sem sinal${t.last_at ? ` desde ${hour(t.last_at)}` : ''} e foi encerrado. A chegada não foi confirmada.`;
  return `Encerrado às ${hour(t.ended_at)}, antes de chegar.`;
}

function LiveTrip({ trip, onRoute, onWatch }) {
  const { user, people } = useSession();
  const { sharing, problem, resume, end } = useLocationShare();
  const [points, setPoints] = useState([]);
  const [now, setNow] = useState(Date.now());
  const [fail, setFail] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirm, confirmModal] = useConfirm();
  const own = trip.owner_id === user.id;
  const person = people.find((p) => p.id === trip.owner_id);
  const name = person?.name || 'Outra pessoa';
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 5000); return () => clearInterval(t); }, []);
  useEffect(() => {
    let on = true;
    api.trail(trip.id).then((list) => on && setPoints(list)).catch(() => {});
    return () => { on = false; };
  }, [trip.id, trip.last_at]);

  const age = Math.max(0, now - new Date(trip.last_at));
  const lost = age > LOST_AFTER;
  const dest = { lat: trip.dest_lat, lng: trip.dest_lng, radius: trip.dest_radius };
  const run = async (fn) => { setBusy(true); setFail(''); try { await fn(); } catch (e) { setFail(e.message); } setBusy(false); };
  const stop = async () => { if (await confirm({ title: 'Encerrar o trajeto?', text: 'O compartilhamento para agora e a outra pessoa é avisada.', action: 'Encerrar' })) run(end); };
  return (
    <section className="panel trip">
      <div>
        <h2>{own ? 'Você está' : `${name} está`} a caminho de {trip.dest_name}</h2>
        <p className="muted">{vehicleName(trip.vehicle)} · saiu às {hour(trip.started_at)}</p>
      </div>
      <Map live label={`Mapa do trajeto até ${trip.dest_name}`} color="#2B44B8" trail={points} area={dest}
        markers={[{ id: 'destino', ...dest, icon: 'destino', label: trip.dest_name }, { id: 'pessoa', lat: trip.lat, lng: trip.lng, icon: trip.vehicle, photo: person?.photo, label: name, off: lost }]} />
      <p><strong>Faltam {fmtMeters(meters(trip, dest))}</strong> em linha reta</p>
      <p role="status" className={lost ? 'notice' : 'muted'}>{lost ? `Sem sinal há ${fmtSpan(age)}. O mapa mostra a última posição, das ${hour(trip.last_at)}.` : 'Ao vivo'}</p>
      {own && (sharing ? <p className="muted">Enviando deste aparelho. Deixe o Lumus aberto na tela.</p>
        : <><p className="muted">Este aparelho não está enviando a posição.</p><button className="btn" disabled={busy} onClick={() => run(resume)}>Continuar neste aparelho</button></>)}
      {own && sharing && problem && <p role="alert" className="error">{problem}</p>}
      {fail && <p role="alert" className="error">{fail}</p>}
      {!own && <button className="btn lime" onClick={() => onWatch(trip)}><Arrow aria-hidden size={18} /> Ver a rota de {name}</button>}
      {own && <button className="btn lime" onClick={() => onRoute({ name: trip.dest_name, ...dest })}><Arrow aria-hidden size={18} /> Ver rota</button>}
      {own && <button className="btn ghost" disabled={busy} onClick={stop}>Encerrar trajeto</button>}
      {confirmModal}
    </section>
  );
}

export default function Localizacao() {
  const { user, people, partner } = useSession();
  const { trips, error, active, mine, auto, checkPlaces, remove } = useLocationShare();
  const places = useRows('places', ['name', true]);
  const [params, setParams] = useSearchParams();
  const [route, setRoute] = useState(null); // destino da rota aberta
  const [watching, setWatching] = useState(null); // trajeto da outra pessoa, aberto como rota
  const { key } = useLocation();
  const shown = useRef(null);
  const [form, setForm] = useState(null); // { kind: 'trip' | 'place', row }
  const [fail, setFail] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirm, confirmModal] = useConfirm();
  const list = places.rows || [];
  const past = (trips || []).filter((t) => t.status !== 'active');
  // Quem abriu pelo aviso depois do fim vê o resultado
  const opened = past.find((t) => t.id === params.get('trajeto'));
  // Quem tocou no aviso de um trajeto em andamento já cai na rota. Uma vez por toque
  const called = active.find((t) => t.id === params.get('trajeto') && t.owner_id !== user.id);
  useEffect(() => { if (called && shown.current !== key) { shown.current = key; setWatching(called); } }, [called, key]);
  const who = (t) => (t.owner_id === user.id ? 'Você' : people.find((p) => p.id === t.owner_id)?.name || 'Outra pessoa');
  const run = async (fn) => { setBusy(true); setFail(''); try { await fn(); } catch (e) { setFail(e.message); } setBusy(false); };
  const saved = async () => {
    setForm(null);
    await places.reload();
    if (auto) checkPlaces().catch(() => {}); // já registra se a pessoa está dentro ou fora
  };

  return (
    <>
      <div className="banner" style={{ background: '#2B44B8' }}><div><h1>Localização</h1><p>Rotas, trajetos ao vivo e avisos de chegada</p></div><MapPin aria-hidden size={40} /></div>
      {(error || places.error || fail) && <p role="alert" className="error">{error || places.error || fail}</p>}
      {opened && <section className="panel" role="status"><h2>{who(opened)} · {opened.dest_name}</h2><p>{result(opened)}</p><button className="btn ghost" onClick={() => setParams({}, { replace: true })}>Entendi</button></section>}
      {!trips && !error && <p className="muted">Carregando…</p>}
      {active.map((t) => <LiveTrip key={t.id} trip={t} onRoute={setRoute} onWatch={setWatching} />)}
      {trips && !mine && <button className="btn ghost" data-guide="trajeto" disabled={!places.rows} onClick={() => setForm({ kind: 'trip' })}><RouteIcon aria-hidden size={18} /> Compartilhar meu trajeto</button>}

      <section>
        <h2>Lugares</h2>
        {places.rows && !list.length && <p className="muted">Salve casa, trabalho ou igreja para usar como destino e nas automações.</p>}
        <ul className="list">{list.map((p) => (
          <li key={p.id}><MapPin aria-hidden size={20} /><button className="row" onClick={() => setForm({ kind: 'place', row: p })}><strong>{p.name}</strong><small>{addressText(p) || `chegada a até ${fmtMeters(p.radius)}`}{p.visibility === 'private' ? ' · só eu' : ''}</small></button>
            <span className="tools">{!mine && (trips || error) && <button className="go" data-guide="abrir-rota" aria-label={`Abrir a rota até ${p.name}`} onClick={() => setRoute({ name: p.name, lat: p.lat, lng: p.lng, radius: p.radius })}><Play aria-hidden size={20} fill="currentColor" /></button>}
              <button aria-label={`Editar ${p.name}`} onClick={() => setForm({ kind: 'place', row: p })}><Pencil aria-hidden size={18} /></button></span></li>))}</ul>
        <button className="add" data-guide="novo-lugar" onClick={() => setForm({ kind: 'place' })}><Plus aria-hidden size={18} /> Novo lugar</button>
      </section>

      <Link to="/automacoes" className="btn ghost"><Zap aria-hidden size={18} /> Automações ao chegar ou sair</Link>

      <NavPrefs />

      <RoadReports />

      <SignalLearning confirm={confirm} />

      {past.length > 0 && <section>
        <h2>Últimos trajetos</h2>
        <ul className="list">{past.slice(0, 10).map((t) => (
          <li key={t.id}><Avatar person={people.find((p) => p.id === t.owner_id)} size={36} /><div className="row"><strong>{who(t)} · {t.dest_name}</strong><small>{day(t.started_at)}, saiu às {hour(t.started_at)}. {result(t)}</small></div>
            {t.owner_id === user.id && <span className="tools"><button className="danger" aria-label={`Apagar trajeto até ${t.dest_name}`} disabled={busy} onClick={async () => { if (await confirm({ title: 'Apagar este trajeto?', text: 'Ele some para os dois.', action: 'Apagar' })) run(() => remove(t.id)); }}><Trash2 aria-hidden size={18} /></button></span>}</li>))}</ul>
        <small>O percurso é apagado no fim de cada trajeto. Este resumo some depois de 15 dias.</small>
      </section>}

      {route && <Navigation dest={route} onClose={() => setRoute(null)} />}
      {watching && <WatchTrip key={watching.id} trip={watching} onClose={() => setWatching(null)} />}
      {form?.kind === 'trip' && <TripForm places={list} partner={partner} onClose={() => setForm(null)} onStarted={() => { setForm(null); setParams({}, { replace: true }); }} />}
      {form?.kind === 'place' && <PlaceForm place={form.row} canDelete={form.row?.owner_id === user.id} onClose={() => setForm(null)} onSaved={saved} />}
      {confirmModal}
    </>
  );
}
