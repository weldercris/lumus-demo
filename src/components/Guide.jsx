import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { ArrowLeft, ArrowRight, LockKeyhole, X } from 'lucide-react';
import { guideFor, saveGuide, savedGuide } from '../lib/guide.js';
import { markTour } from '../lib/tour.js';
import { useSession } from '../session.js';
import './guide.css';

const WIDE = '(min-width: 900px)';
const GAP = 14, EDGE = 12, PAD = 6;
const EVERY = 60;
const SLOW = 100, MISSING = 12; // tentativas: tela que não carrega, e elemento que não está na tela pronta. Conta tentativas, não tempo, porque um celular lento atrasa as duas coisas
const visible = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== 'hidden'; };
const pickOne = (selector, last) => { const all = [...document.querySelectorAll(selector)].filter(visible); return last ? all.at(-1) : all[0]; };
const mark = (name) => `[data-guide="${name}"]`;

// Onde fica o caminho até a tela, do mais direto ao mais escondido, e como explicar
function findNav({ nav, place }, wide) {
  const link = `a[href="${nav}"]`;
  const options = wide ? [
    [`.topbar-links ${link}`, `Toque em ${place}, no menu do topo.`],
    [`.topbar-account ${link}`, `Toque neste ícone, no alto da tela, para abrir ${place}.`],
    ['.topbar-more > button', `Toque em Mais, no topo, e escolha ${place}.`],
    ['.topbar-account a[href="/areas"]', `${place} fica entre as suas áreas. Toque neste ícone para ver todas.`],
  ] : [
    [`.tabbar ${link}`, 'Toque aqui, no menu de baixo.'],
    [`#mais[open] ${link}`, `Toque em Mais e escolha ${place}.`],
    ['#mais[open] a[href="/areas?gerenciar=1"]', `${place} fica entre as suas áreas. Toque em Áreas, no menu de baixo, para ver todas.`],
  ];
  for (const [selector, how] of options) { const el = pickOne(selector); if (el) return { el, how }; }
  return null;
}

// Camada por cima do app: um dialog de tela inteira, então nada atrás dele recebe toque por engano
export default function Guide({ run, onClose, setSheet }) {
  const session = useSession();
  const { user } = session;
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const here = useRef(pathname);
  here.current = pathname;
  const stops = useMemo(() => guideFor(session, run.only), [run]); // eslint-disable-line react-hooks/exhaustive-deps
  const [at, setAt] = useState(() => Math.max(0, run.resume ? stops.findIndex((s) => s.key === savedGuide(user.id)) : 0));
  const [shown, setShown] = useState(null); // { stop, el, how, miss }: só troca quando a tela nova está pronta
  const [box, setBox] = useState(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [wide, setWide] = useState(() => matchMedia(WIDE).matches);
  const [again, setAgain] = useState(0); // o elemento saiu da tela: procura outro
  const dir = useRef(1);
  const dialog = useRef(null), card = useRef(null), title = useRef(null);

  const close = useCallback(() => { setSheet(false); onClose(); }, [setSheet, onClose]);
  const go = useCallback((step) => { dir.current = step; setAt((i) => Math.min(stops.length - 1, Math.max(0, i + step))); }, [stops]);

  useEffect(() => { markTour(user.id); dialog.current.showModal(); }, [user.id]);
  useEffect(() => {
    const mq = matchMedia(WIDE), change = () => setWide(mq.matches);
    mq.addEventListener('change', change);
    window.addEventListener('popstate', close); // o voltar do aparelho sai do tour
    return () => { mq.removeEventListener('change', change); window.removeEventListener('popstate', close); };
  }, [close]);

  // Vai até a tela, espera o elemento e só então mostra a parada
  useEffect(() => {
    const stop = stops[at];
    if (stop.only && stop.only !== (wide ? 'desktop' : 'mobile')) { go(dir.current); return undefined; }
    if (!run.only) saveGuide(user.id, stop.end || !at ? '' : stop.key);
    let timer, tries = 0, moved = false, pressed = false, sheet = false;
    // Elemento alto ou tela baixa: vai para logo abaixo do cabeçalho, para o cartão caber embaixo
    const align = (el) => {
      if (!el.isConnected) return;
      const high = !sheet && (window.innerHeight < 760 || el.offsetHeight > window.innerHeight * 0.35);
      el.scrollIntoView({ block: high ? 'start' : 'center', inline: 'nearest', behavior: 'instant' });
      const top = el.getBoundingClientRect().top;
      if (high && window.scrollY && top < 84) window.scrollBy({ top: top - 84, behavior: 'instant' });
    };
    const show = (found) => {
      if (found?.el) { align(found.el); timer = setTimeout(() => align(found.el), 400); } // de novo, se os dados chegaram e empurraram a tela
      // A folha Mais abriu depois do tour: ele precisa voltar para cima dela
      if (sheet && !document.querySelector('.ringing[open]')) { dialog.current.close(); dialog.current.showModal(); }
      setShown({ stop, ...found });
    };
    const look = () => {
      if (stop.to && here.current !== stop.to) {
        if (++tries > SLOW) { go(dir.current); return; }
        if (!moved) { moved = true; navigate(stop.to, { replace: true }); }
        timer = setTimeout(look, EVERY); return;
      }
      if (moved) { moved = false; tries = 0; } // chegou: a espera pelo elemento começa agora
      if (!stop.nav && !stop.at) { setSheet(false); show(null); return; }
      let found = null;
      if (stop.nav) {
        const inBar = wide || pickOne(`.tabbar a[href="${stop.nav}"]`);
        if (!sheet) setSheet(!inBar);
        sheet = !inBar;
        if (inBar || document.querySelector('#mais[open]')) found = findNav(stop, wide);
      } else {
        setSheet(false);
        if (stop.open) { const fold = document.getElementById(stop.open); if (fold?.tagName === 'DETAILS') fold.open = true; }
        const el = pickOne(mark(stop.at), stop.last);
        if (el) found = { el };
        else if (stop.press && !pressed) { const tab = pickOne(mark(stop.press)); if (tab) { pressed = true; tab.click(); } }
      }
      if (found) { show(found); return; }
      const loading = [...document.querySelectorAll('main .muted')].some((p) => p.textContent === 'Carregando…');
      if (++tries < (loading ? SLOW : MISSING)) { timer = setTimeout(look, EVERY); return; }
      if (stop.miss) show({ miss: true });
      else if (stop.nav) show(null);
      else go(dir.current);
    };
    look();
    return () => clearTimeout(timer);
  }, [at, again, wide, stops, run, user.id, go, navigate, setSheet]);

  // O destaque acompanha o elemento: rolagem, animação do menu, tela que muda de tamanho
  useEffect(() => {
    let frame, last = '', gone = 0;
    const follow = () => {
      const el = shown?.el;
      const r = el?.isConnected && visible(el) ? el.getBoundingClientRect() : null;
      const next = r && { x: Math.max(4, r.left - PAD), y: Math.max(4, r.top - PAD), r: Math.min(innerWidth - 4, r.right + PAD), b: Math.min(innerHeight - 4, r.bottom + PAD) };
      const view = JSON.stringify([next, innerWidth, innerHeight]);
      if (view !== last) { last = view; setBox(next && next.b > next.y && next.r > next.x ? next : null); }
      gone = el && !r ? gone + 1 : 0;
      if (gone === 30) setAgain((n) => n + 1);
      frame = requestAnimationFrame(follow);
    };
    follow();
    return () => cancelAnimationFrame(frame);
  }, [shown]);
  useLayoutEffect(() => { const c = card.current; if (c && (c.offsetHeight !== size.h || c.offsetWidth !== size.w)) setSize({ w: c.offsetWidth, h: c.offsetHeight }); });
  useEffect(() => { if (shown) title.current?.focus({ preventScroll: true }); }, [shown]);

  const stop = shown?.stop;
  const place = () => {
    const vw = window.innerWidth, vh = window.innerHeight, { w, h } = size;
    const mid = (v, max) => Math.min(max, Math.max(EDGE, v));
    if (!box) return { left: (vw - w) / 2, top: Math.max(EDGE, (vh - h) / 2) };
    const left = mid((box.x + box.r) / 2 - w / 2, vw - w - EDGE);
    if (vh - box.b >= h + GAP + EDGE) return { left, top: box.b + GAP };
    if (box.y >= h + GAP + EDGE) return { left, top: box.y - GAP - h };
    const top = mid((box.y + box.b) / 2 - h / 2, vh - h - EDGE);
    if (vw - box.r >= w + GAP + EDGE) return { left: box.r + GAP, top };
    if (box.x >= w + GAP + EDGE) return { left: box.x - GAP - w, top };
    return { left, top: vh - h - EDGE };
  };
  const finish = () => { close(); navigate(run.only ? `/tour?parte=${run.only}` : user.guest_of ? '/mensagens' : '/', { replace: true }); };
  const keys = (e) => { if (e.key === 'ArrowRight' && !stop?.end) go(1); if (e.key === 'ArrowLeft') go(-1); };
  const mine = stop?.part ? stops.filter((s) => s.part === stop.part && (!s.only || s.only === (wide ? 'desktop' : 'mobile'))) : [];
  const number = stop ? stops.indexOf(stop) : 0;
  // Pular leva à próxima parte, ou ao fim
  const skip = () => { dir.current = 1; const next = stops.findIndex((s, i) => i > number && s.part !== stop.part); setAt(next < 0 ? stops.length - 1 : next); };

  return (
    <dialog ref={dialog} className={`guide${box ? '' : ' dim'}`} aria-labelledby="guia-titulo" onKeyDown={keys} onCancel={(e) => { e.preventDefault(); close(); }} onClose={() => { if (dialog.current && !dialog.current.open) close(); }}>
      {box && <button type="button" className="guide-spot" tabIndex={-1} aria-hidden style={{ left: box.x, top: box.y, width: box.r - box.x, height: box.b - box.y }} onClick={() => go(1)} />}
      {stop && <div ref={card} className="guide-card" style={place()}>
        <div className="guide-bar" aria-hidden><i style={{ width: `${((number + 1) / stops.length) * 100}%` }} /></div>
        <div className="guide-top">
          <small>{stop.part ? `${stop.part.title}${mine.length > 1 ? ` · ${mine.indexOf(stop) + 1} de ${mine.length}` : ''}` : 'Tour do Lumus'}</small>
          {stop.part && !run.only && <button type="button" className="link guide-skip" aria-label={`Pular ${stop.part.title}`} onClick={skip}>Pular parte</button>}
          <button type="button" className="guide-x" aria-label="Sair do tour" title="Sair do tour" onClick={close}><X aria-hidden size={22} /></button>
        </div>
        <div className="guide-text">
          <h2 id="guia-titulo" ref={title} tabIndex={-1}>{stop.title}</h2>
          <p>{shown.miss ? stop.miss : stop.text}</p>
          {shown.how && <p className="guide-how">{shown.how}</p>}
          {stop.nav && stop.part.status === 'read' && <p className="guide-lock"><LockKeyhole aria-hidden size={18} /> <span>Sua licença está inativa: aqui dá só para consultar.</span></p>}
          {stop.locked && <div className="guide-lock"><LockKeyhole aria-hidden size={18} /> <span>Não disponível para você: {stop.locked.join(', ')}. {stop.why.join(' ')}</span></div>}
        </div>
        <div className="guide-nav">
          {number > 0 && !stop.end && <button type="button" className="btn ghost" aria-label="Voltar" onClick={() => go(-1)}><ArrowLeft aria-hidden size={20} /></button>}
          {stop.end ? <button type="button" className="btn" onClick={finish}>{run.only ? 'Voltar ao tour' : 'Terminar'}</button>
            : <button type="button" className="btn" onClick={() => go(1)}>{number ? 'Próximo' : 'Começar'} <ArrowRight aria-hidden size={20} /></button>}
        </div>
      </div>}
    </dialog>
  );
}
