import { useEffect, useRef, useState } from 'react';
import { LocateFixed, Trash2 } from 'lucide-react';
import { api } from '../lib/api.js';
import { locate, meters } from '../lib/location.js';
import { findCep, findPoint, fmtCep } from '../lib/route.js';
import Map from './Map.jsx';
import { useConfirm } from './Confirm.jsx';

export const RADII = [[80, '80 m, uma casa'], [150, '150 m, um quarteirão'], [300, '300 m'], [500, '500 m'], [1000, '1 km, um bairro']];

// Escolher um ponto: pelo endereço, tocando no mapa ou usando onde estou.
// address: { cep, street, number, city }. onBusy: há uma busca em andamento
export function PointPicker({ value, radius, onChange, address, onAddress, onBusy }) {
  const [error, setError] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(''); // o que está procurando
  const [look, setLook] = useState(null);
  const now = useRef(null);
  now.current = { value, address };
  const turn = useRef(0);
  const readingCep = useRef(false);
  const keyOf = (a) => [a.street, a.number, a.city].map((x) => x.trim()).join('|');
  const searched = useRef(keyOf(address)); // não repete a busca do mesmo endereço
  const marked = useRef(Boolean(value)); // a pessoa marcou o ponto, e não a busca

  const work = async (what, fn) => {
    const mine = ++turn.current; const current = () => mine === turn.current;
    setBusy(what); setError(''); setNote(''); onBusy(true);
    try { await fn(current); } catch (e) { if (current()) setError(e.message); }
    if (current()) { readingCep.current = false; setBusy(''); onBusy(false); }
  };
  const put = (a) => { now.current.address = a; onAddress(a); };
  const search = async (current) => {
    const a = now.current.address;
    searched.current = keyOf(a);
    const p = await findPoint({ ...a, cep: a.cep.replace(/\D/g, ''), street: a.street.trim() }).catch((e) => { if (current()) searched.current = ''; throw e; });
    if (!current()) return;
    if (!p) { setNote('Não achei esse endereço. Toque no ponto certo no mapa.'); return; }
    if (p.cityOnly) {
      setLook({ lat: p.lat, lng: p.lng, zoom: 13 });
      setNote(a.street.trim() ? 'Não achei a rua, só a cidade. Toque no ponto certo no mapa.' : 'Achei só a cidade. Escreva a rua ou toque no ponto certo no mapa.');
      return;
    }
    // O ponto que a pessoa marcou ali perto vale mais que o meio da rua
    if (!p.exact && marked.current && now.current.value && meters(now.current.value, p) < 3000) { setNote('Achei só a rua, então deixei o ponto que já estava marcado.'); return; }
    marked.current = false;
    onChange({ lat: p.lat, lng: p.lng });
    setLook({ lat: p.lat, lng: p.lng, zoom: 17 });
    setNote(p.exact ? 'Achei o número no mapa. Confira o ponto.' : a.number.trim() ? `Achei a rua, mas não o número ${a.number.trim()}. Toque no ponto certo no mapa.` : 'Achei a rua. Informe o número ou toque no ponto certo no mapa.');
  };
  const cepChange = (text) => {
    const cep = fmtCep(text); const before = now.current.address.cep;
    put({ ...now.current.address, cep });
    if (cep.length !== 9 || cep === before) return;
    readingCep.current = true;
    work('Procurando o CEP…', async (current) => {
      const found = await findCep(cep);
      if (!current()) return;
      readingCep.current = false;
      put({ ...now.current.address, ...found });
      setBusy('Procurando no mapa…');
      await search(current);
    });
  };
  const typed = () => {
    const a = now.current.address;
    // Durante a consulta do CEP não precisa: a busca que vem depois já usa o que foi digitado
    if (!readingCep.current && a.street.trim() && a.city.trim() && keyOf(a) !== searched.current) work('Procurando no mapa…', search);
  };
  const field = (key, more) => ({ type: 'text', autoComplete: 'off', value: address[key], onChange: (e) => put({ ...now.current.address, [key]: e.target.value }), onBlur: typed, onKeyDown: (e) => { if (e.key === 'Enter') { e.preventDefault(); typed(); } }, ...more });
  const choose = (p) => { turn.current++; readingCep.current = false; setBusy(''); onBusy(false); setNote(''); setError(''); marked.current = true; onChange(p); };
  const here = () => work('Procurando você…', async (current) => {
    const { coords: c } = await locate();
    if (!current()) return;
    marked.current = true;
    onChange({ lat: c.latitude, lng: c.longitude });
    setLook({ lat: c.latitude, lng: c.longitude, zoom: 17 });
  });
  return (
    <div className="group point wide" role="group" aria-label="Onde fica">
      <div className="col">
      <span>Onde fica</span>
      <small>Digite o CEP, toque no ponto certo no mapa ou use onde você está agora.</small>
      <div className="address">
        <label><span>CEP</span><input {...field('cep', { inputMode: 'numeric', placeholder: '00000-000', onChange: (e) => cepChange(e.target.value) })} /></label>
        <label><span>Número</span><input {...field('number', { maxLength: 20 })} /></label>
        <label className="wide"><span>Rua</span><input {...field('street', { maxLength: 150 })} /></label>
        <label className="wide"><span>Cidade</span><input {...field('city', { placeholder: 'São Paulo/SP', maxLength: 100 })} /></label>
      </div>
      <p role="status" className="muted address-note">{busy || note}</p>
      {error && <p role="alert" className="error address-note">{error}</p>}
      <button type="button" className="btn ghost" disabled={Boolean(busy)} onClick={here}><LocateFixed aria-hidden size={18} /> Estou aqui</button>
      </div>
      <Map markers={value ? [{ id: 'p', ...value, icon: 'destino' }] : []} area={value && { ...value, radius }} look={look} onPick={choose} label="Mapa: toque para escolher o ponto" />
    </div>
  );
}

export const NO_ADDRESS = { cep: '', street: '', number: '', city: '' };
const addressRow = (a) => ({ cep: a.cep.replace(/\D/g, '') || null, street: a.street.trim() || null, number: a.number.trim() || null, city: a.city.trim() || null });

export default function PlaceForm({ place, canDelete, onClose, onSaved }) {
  const [v, setV] = useState({ name: place?.name || '', radius: place?.radius || 150, visibility: place?.visibility || 'couple' });
  const [point, setPoint] = useState(place ? { lat: place.lat, lng: place.lng } : null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [address, setAddress] = useState(() => (place ? { cep: fmtCep(place.cep), street: place.street || '', number: place.number || '', city: place.city || '' } : NO_ADDRESS));
  const [searching, setSearching] = useState(false);
  const [confirm, confirmModal] = useConfirm();
  const ref = useRef(null);
  useEffect(() => { ref.current.showModal(); }, []);
  const run = async (fn) => { setBusy(true); setError(''); try { await fn(); await onSaved(); } catch (e) { setError(e.message); setBusy(false); } };
  const submit = (e) => {
    e.preventDefault();
    const name = v.name.trim();
    if (!name) return setError('Dê um nome ao lugar.');
    if (!point) return setError('Escolha o ponto no mapa.');
    if (address.cep && address.cep.length !== 9) return setError('O CEP precisa ter 8 números. Complete ou apague.');
    const row = { name, radius: v.radius, ...point, ...addressRow(address) };
    return run(() => (place ? api.update('places', place.id, row) : api.insert('places', { ...row, visibility: v.visibility })));
  };
  const remove = async () => {
    if (await confirm({ title: `Apagar "${place.name}"?`, text: 'As automações deste lugar também são apagadas, inclusive as da outra pessoa.', action: 'Apagar' })) run(() => api.remove('places', place.id));
  };
  return (
    <>
      <dialog ref={ref} onClose={onClose} aria-label="Lugar">
        <form onSubmit={submit}>
          <h2>{place ? 'Editar lugar' : 'Novo lugar'}</h2>
          <fieldset disabled={busy}>
            <label className="wide"><span>Nome</span><input type="text" required maxLength={40} placeholder="Casa, trabalho, igreja…" value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} /></label>
            <PointPicker value={point} radius={v.radius} onChange={setPoint} address={address} onAddress={(a) => { setAddress(a); setError(''); }} onBusy={setSearching} />
            <label><span>Conta como chegada a até</span>
              <select value={v.radius} onChange={(e) => setV({ ...v, radius: Number(e.target.value) })}>{RADII.map(([r, l]) => <option key={r} value={r}>{l}</option>)}</select></label>
            {!place && <label><span>Quem vê</span>
              <select value={v.visibility} onChange={(e) => setV({ ...v, visibility: e.target.value })}><option value="couple">Os dois veem e usam</option><option value="private">Só eu</option></select></label>}
          </fieldset>
          {error && <p role="alert" className="error">{error}</p>}
          <div className="actions">
            {canDelete && <button type="button" className="link danger" disabled={busy} onClick={remove}><Trash2 aria-hidden size={18} /> Apagar</button>}
            <button type="button" className="btn ghost" onClick={onClose}>Fechar</button>
            <button className="btn" disabled={busy || searching}>Salvar</button>
          </div>
        </form>
      </dialog>
      {confirmModal}
    </>
  );
}
