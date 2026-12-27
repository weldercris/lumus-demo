import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowLeft, ArrowRight, Check, Compass, LockKeyhole, MousePointerClick } from 'lucide-react';
import { ICONS } from '../components/icons.js';
import { savedGuide, useGuide } from '../lib/guide.js';
import { markTour, tourFor } from '../lib/tour.js';
import { useSession } from '../session.js';
import '../components/tour.css';

const STATUS = { ok: 'Disponível para você', part: 'Disponível em parte', read: 'Só consulta: licença inativa', off: 'Não disponível para você' };

// Um passo por vez. O passo fica no endereço: abrir uma parte e voltar continua de onde parou
export default function Tour() {
  const session = useSession();
  const { user } = session;
  const { start } = useGuide();
  const saved = savedGuide(user.id); // parou no meio do guiado
  const [params, setParams] = useSearchParams();
  const [part, setPart] = useState(params.get('parte')); // muda na hora; o endereço vem logo depois
  const title = useRef(null);
  const moved = useRef(false);
  const steps = tourFor(session);
  const at = Math.max(0, steps.findIndex((s) => s.id === part));
  const step = steps[at], last = at === steps.length - 1;
  const Icon = ICONS[step.icon];
  const go = (i) => { moved.current = true; setPart(steps[i].id); setParams({ parte: steps[i].id }, { replace: true }); };
  useEffect(() => markTour(user.id), [user.id]);
  useEffect(() => { if (moved.current) { window.scrollTo(0, 0); title.current?.focus({ preventScroll: true }); } }, [step.id]);
  const free = steps.filter((s) => s.status !== 'off').length;

  return (
    <div className="tour">
      <header>
        <h1>Conheça o Lumus</h1>
        <p className="muted">{user.guest_of ? `Sua conta é convidada: o tour mostra tudo o que existe, e o cadeado marca o que não está disponível para você.` : free < steps.length || steps.some((s) => s.status === 'part') ? 'O cadeado marca o que ainda não está disponível para você, e por quê.' : 'Tudo o que você pode fazer aqui, uma parte por vez.'}</p>
      </header>
      <section className="panel tour-start">
        <div><h2>Tour guiado</h2><p>O Lumus leva você a cada tela e destaca onde tocar.</p></div>
        <div className="chips">
          {saved && <button type="button" className="btn lime" onClick={() => start({ resume: true })}><Compass aria-hidden size={20} /> Continuar de onde parei</button>}
          <button type="button" className={saved ? 'btn ghost' : 'btn lime'} onClick={() => start()}>{!saved && <Compass aria-hidden size={20} />} {saved ? 'Começar de novo' : 'Começar o tour guiado'}</button>
        </div>
      </section>
      <div className="tour-body">
        <article className={`panel tour-step ${step.status}`} aria-label={step.title}>
          <div className="tour-top" style={{ background: step.color }}><Icon aria-hidden size={52} /><small>{at + 1} de {steps.length}</small></div>
          <div className="tour-bar" aria-hidden><i style={{ width: `${((at + 1) / steps.length) * 100}%` }} /></div>
          <p className="tour-status">{step.status === 'off' ? <LockKeyhole aria-hidden size={16} /> : <Check aria-hidden size={16} />} {STATUS[step.status]}</p>
          <h2 ref={title} tabIndex={-1}>{step.title}</h2>
          <p>{step.text}</p>
          <ul>{step.points.map((p) => (
            <li key={p.text} className={p.why ? 'locked' : ''}>{p.why ? <LockKeyhole aria-hidden size={18} /> : <Check aria-hidden size={18} />}
              <span>{p.why && <span className="sr-only">Não disponível: </span>}{p.text}</span></li>
          ))}</ul>
          {[...new Set(step.points.map((p) => p.why).filter(Boolean))].map((why) => <p key={why} className="tour-why"><LockKeyhole aria-hidden size={18} /> <span>{why}</span></p>)}
          <div className="tour-nav">
            <button type="button" className="btn ghost" disabled={!at} onClick={() => go(at - 1)}><ArrowLeft aria-hidden size={18} /> Voltar</button>
            {last ? <Link className="btn" to="/">Terminar</Link> : <button type="button" className="btn" onClick={() => go(at + 1)}>Próximo <ArrowRight aria-hidden size={18} /></button>}
          </div>
          {step.status !== 'off' && (step.id !== 'financas' || session.areas.financas) && <button type="button" className="btn ghost tour-show" onClick={() => start({ only: step.id })}><MousePointerClick aria-hidden size={20} /> Mostrar onde tocar</button>}
          {step.status !== 'off' && <Link className="link tour-open" to={step.id === 'financas' && !session.areas.financas ? '/areas' : step.to}>Abrir {step.title}</Link>}
        </article>
        <nav className="tour-index" aria-label="Partes do tour">
          <h2>Todas as partes</h2>
          <ul>{steps.map((s, i) => { const I = ICONS[s.icon]; return (
            <li key={s.id}><button type="button" aria-current={i === at ? 'step' : undefined} onClick={() => go(i)}><i className="area-dot" style={{ background: s.color }}><I aria-hidden size={16} /></i><span>{s.title}</span>{s.status === 'off' && <LockKeyhole role="img" aria-label="Não disponível" size={16} />}</button></li>
          ); })}</ul>
        </nav>
      </div>
    </div>
  );
}
