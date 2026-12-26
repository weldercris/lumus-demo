import { useEffect, useRef, useState } from 'react';
import { api } from '../lib/api.js';
import { enablePush } from '../lib/push.js';
import { ICONS } from './icons.js';

const KEY = 'lumus-avisos-depois';
const DAYS = 3;
const apple = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const installed = matchMedia('(display-mode: standalone)').matches || navigator.standalone;

// Logo depois de entrar: pede para ligar os avisos neste aparelho. O navegador só aceita o pedido a partir de um toque
export default function PushPrompt() {
  const [ask, setAsk] = useState(''); // '' | 'permitir' | 'instalar'
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const ref = useRef(null);

  useEffect(() => {
    if (!import.meta.env.VITE_VAPID_PUBLIC_KEY) return undefined;
    let on = true;
    (async () => {
      const [pref] = await api.list('preferences', ['user_id', true]);
      if (!on || pref?.push === false) return;
      const later = Date.now() < Number(localStorage.getItem(KEY) || 0);
      if (!('PushManager' in window) || !('Notification' in window)) { if (apple && !installed && !later) setAsk('instalar'); return; }
      // Já permitiu antes: religa sozinho, por exemplo depois de sair e entrar de novo
      if (Notification.permission === 'granted') await enablePush();
      else if (Notification.permission === 'default' && !later) setAsk('permitir');
    })().catch(() => {});
    return () => { on = false; };
  }, []);
  useEffect(() => { if (ask && !ref.current.open) ref.current.showModal(); }, [ask]);

  if (!ask) return null;
  const later = () => { localStorage.setItem(KEY, String(Date.now() + DAYS * 86400000)); setAsk(''); };
  const allow = async () => {
    setBusy(true); setError('');
    try { await enablePush(); setAsk(''); } catch (e) { setError(e.message); }
    setBusy(false);
  };
  return (
    <dialog ref={ref} className="confirm" onClose={later} aria-label="Ligar os avisos">
      <ICONS.avisos aria-hidden size={36} />
      <h2>Ligar os avisos neste aparelho?</h2>
      {ask === 'permitir'
        ? <p>Assim você fica sabendo na hora quando chegar mensagem, conta vencendo ou compromisso. Toque em Ligar avisos e depois em Permitir.</p>
        : <p>No iPhone, os avisos só funcionam com o Lumus instalado: no Safari, toque em Compartilhar e em Adicionar à Tela de Início. Depois abra o Lumus pelo ícone novo.</p>}
      {error && <p role="alert" className="error">{error}</p>}
      <div className="actions">
        <button type="button" className="btn ghost" onClick={later}>{ask === 'permitir' ? 'Agora não' : 'Entendi'}</button>
        {ask === 'permitir' && <button type="button" className="btn" disabled={busy} onClick={allow}>Ligar avisos</button>}
      </div>
    </dialog>
  );
}
