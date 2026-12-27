import { RotateCcw } from 'lucide-react';
import { demoReset, demoSwitch } from '../lib/demo.js';
import { useSession } from '../session.js';
import { useConfirm } from './Confirm.jsx';

// Só na demonstração: não há entrada, então a pessoa troca de lado para ver o que cada um enxerga
export default function DemoPeople() {
  const { user, people } = useSession();
  const [confirm, confirmModal] = useConfirm();
  const reset = async () => { if (await confirm({ title: 'Voltar ao começo?', text: 'O que você criou ou mudou neste navegador some, e os exemplos voltam.', action: 'Voltar ao começo' })) demoReset(); };
  return (
    <section className="panel">
      <h2>Ver como</h2>
      <div className="chips">
        {people.map((p) => <button key={p.id} type="button" className="chip" aria-pressed={p.id === user.id} onClick={() => demoSwitch(p.id)}>{p.name}</button>)}
        <button type="button" className="btn ghost" onClick={reset}><RotateCcw aria-hidden size={18} /> Voltar ao começo</button>
      </div>
      <p className="muted">Troque para ver o que cada pessoa enxerga: o que é só de uma não aparece para a outra. O que você muda fica só neste navegador.</p>
      <p><a href="/por-dentro.html">Veja como o Lumus foi feito</a></p>
      {confirmModal}
    </section>
  );
}
