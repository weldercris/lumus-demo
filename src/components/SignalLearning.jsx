import { useCallback, useEffect, useState } from 'react';
import { api } from '../lib/api.js';
import { learning, setLearning } from '../lib/signals.js';
import { useSession } from '../session.js';

const many = (n, one, more) => `${n} ${n === 1 ? one : more}`;

// Em Localização: a pessoa escolhe se o Lumus anota as paradas dela nos semáforos
export default function SignalLearning({ confirm }) {
  const { user } = useSession();
  const [on, setOn] = useState(() => learning(user.id));
  const [sum, setSum] = useState(null);
  const [error, setError] = useState('');
  const load = useCallback(() => api.rpc('signal_summary').then(setSum).catch((e) => setError(e.message)), []);
  useEffect(() => { load(); }, [load]);
  const forget = async () => {
    if (!await confirm({ title: 'Apagar as paradas anotadas?', text: 'O Lumus recomeça a aprender do zero. Não dá para desfazer.', action: 'Apagar' })) return;
    setError('');
    try { await api.rpc('signal_forget'); await load(); } catch (e) { setError(e.message); }
  };
  return (
    <section>
      <h2>Semáforos</h2>
      <label className="switch" data-guide="semaforos"><span>Anotar minhas paradas nos semáforos</span><input type="checkbox" checked={on} onChange={(e) => { setOn(e.target.checked); setLearning(user.id, e.target.checked); }} /></label>
      <p className="muted">Com a rota aberta, de carro ou moto, o Lumus guarda qual foi o semáforo, de que lado você vinha, a distância até ele e a hora em que parou e andou. Só você vê, e cada parada some depois de 180 dias. Serve para, mais para a frente, estimar quanto falta para abrir.</p>
      {sum?.stops > 0 && <p>{many(sum.stops, 'parada anotada', 'paradas anotadas')} em {many(sum.signals, 'semáforo', 'semáforos')}. <button type="button" className="link danger" onClick={forget}>Apagar tudo</button></p>}
      {error && <p role="alert" className="error">{error}</p>}
    </section>
  );
}
