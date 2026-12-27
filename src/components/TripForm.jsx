import { useEffect, useRef, useState } from 'react';
import { VEHICLES, useLocationShare } from '../lib/location.js';
import { fixedVehicle, setLastVehicle, startVehicle } from '../lib/navPrefs.js';
import { addressText } from '../lib/route.js';
import { useSession } from '../session.js';
import { NO_ADDRESS, PointPicker } from './PlaceForm.jsx';

// chat: aberto pela conversa, o trajeto também vira mensagem
export default function TripForm({ places, partner, chat = false, onClose, onStarted }) {
  const title = chat ? `Enviar rota para ${partner?.name || 'a outra pessoa'}` : 'Compartilhar trajeto';
  const { start } = useLocationShare();
  const { partner: couple } = useSession();
  const [dest, setDest] = useState(places[0]?.id || 'mapa');
  const [name, setName] = useState('');
  const [point, setPoint] = useState(null);
  const [address, setAddress] = useState(NO_ADDRESS);
  const [searching, setSearching] = useState(false);
  const [vehicle, setVehicle] = useState(startVehicle);
  const [fixed] = useState(fixedVehicle);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const ref = useRef(null);
  useEffect(() => { ref.current.showModal(); }, []);
  const submit = async (e) => {
    e.preventDefault();
    const target = dest === 'mapa' ? point && { name: name.trim() || (address.street.trim() && addressText({ street: address.street.trim(), number: address.number.trim() }).slice(0, 40).trim()) || 'Destino no mapa', radius: 150, ...point } : places.find((p) => p.id === dest);
    if (!target) return setError('Escolha o destino no mapa.');
    setBusy(true); setError('');
    try { const id = await start(target, vehicle); if (!fixed) setLastVehicle(vehicle); onStarted(id, target.name); } catch (err) { setError(err.message); setBusy(false); }
    return undefined;
  };
  return (
    <dialog ref={ref} onClose={onClose} aria-label={title}>
      <form onSubmit={submit}>
        <h2>{title}</h2>
        <fieldset disabled={busy}>
          <label><span>Para onde</span>
            <select value={dest} onChange={(e) => { setDest(e.target.value); setSearching(false); }}>{places.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}<option value="mapa">Escolher no mapa</option></select></label>
          {dest === 'mapa' && <>
            <label><span>Nome do destino (opcional)</span><input type="text" maxLength={40} value={name} onChange={(e) => setName(e.target.value)} /></label>
            <PointPicker value={point} radius={150} onChange={setPoint} address={address} onAddress={(a) => { setAddress(a); setError(''); }} onBusy={setSearching} />
          </>}
          {fixed ? <p className="wide">Como você vai: <strong>{VEHICLES.find(([k]) => k === fixed)[1]}</strong>. <small>Para trocar, abra Localização e procure Minha rota.</small></p>
            : <div className="group wide" role="group" aria-label="Como você vai"><span>Como você vai</span>
            <div className="chips">{VEHICLES.map(([k, l]) => <button key={k} type="button" className="chip" aria-pressed={vehicle === k} onClick={() => setVehicle(k)}>{l}</button>)}</div></div>}
        </fieldset>
        <p className="muted">{partner?.name || 'A outra pessoa'} recebe um aviso e acompanha no mapa.{partner?.guest_of && couple ? ` ${couple.name} também recebe.` : ''} Deixe o Lumus aberto na tela: com outro app na frente ou a tela apagada, o envio pausa e continua quando você voltar.</p>
        {error && <p role="alert" className="error">{error}</p>}
        <div className="actions"><button type="button" className="btn ghost" onClick={onClose}>Cancelar</button><button className="btn" disabled={busy || searching}>{busy ? 'Localizando…' : chat ? 'Iniciar e enviar' : 'Compartilhar'}</button></div>
      </form>
    </dialog>
  );
}
