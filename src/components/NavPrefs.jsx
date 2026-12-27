import { Check } from 'lucide-react';
import { VEHICLES } from '../lib/location.js';
import { PUCKS, setFixedVehicle, setPuck, useNavPrefs } from '../lib/navPrefs.js';
import Puck from './Puck.jsx';

// Em Localização: o veículo de sempre e a figura que anda no mapa
export default function NavPrefs() {
  const { fixed, puck } = useNavPrefs();
  return (
    <section data-guide="minha-rota">
      <h2>Minha rota</h2>
      <label><span>Meu veículo</span>
        <select value={fixed || ''} onChange={(e) => setFixedVehicle(e.target.value)}><option value="">Perguntar em cada rota</option>{VEHICLES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
      <fieldset className="puck-grid">
        <legend>Você no mapa</legend>
        {PUCKS.map((p) => (
          <label key={p.id}><input type="radio" name="figura-da-rota" value={p.id} checked={puck.id === p.id} onChange={() => setPuck(p.id)} />
            <Puck id={p.id} size={48} /><span>{p.name}</span><i className="puck-check" aria-hidden><Check size={14} strokeWidth={3} /></i></label>))}
      </fieldset>
      <p className="muted">Vale só neste aparelho.</p>
    </section>
  );
}
