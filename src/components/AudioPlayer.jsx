import { useEffect, useRef, useState } from 'react';
import { Pause, Play } from 'lucide-react';
import { clock } from '../lib/audio.js';

let playing = null; // um áudio por vez

// load devolve o endereço do arquivo; só é chamado quando a pessoa toca
export default function AudioPlayer({ load, seconds, label = 'áudio' }) {
  const el = useRef(null);
  const [on, setOn] = useState(false);
  const [at, setAt] = useState(0);
  const [busy, setBusy] = useState(false);
  const [fail, setFail] = useState('');
  useEffect(() => { const a = el.current; return () => { a.pause(); if (playing === a) playing = null; }; }, []);

  const ready = async () => { if (!el.current.getAttribute('src')) el.current.src = await load(); };
  const toggle = async () => {
    const a = el.current;
    if (on) { a.pause(); return; }
    setFail('');
    if (!a.getAttribute('src')) a.load(); // dentro do toque: o iPhone libera o som mesmo com o arquivo chegando depois
    setBusy(true);
    try {
      await ready();
      if (!a.isConnected) return;
      if (playing && playing !== a) playing.pause();
      playing = a;
      await a.play();
    } catch (e) {
      if (e.name === 'NotAllowedError') setFail('Toque de novo para ouvir.');
      else if (e.name !== 'AbortError') setFail('Não deu para tocar este áudio.');
    } finally { setBusy(false); }
  };
  const seek = async (v) => {
    setAt(v);
    try { await ready(); el.current.currentTime = v; } catch { setFail('Não deu para tocar este áudio.'); }
  };
  return (
    <div className="audio" data-busy={on || undefined}>
      <button type="button" aria-label={`${on ? 'Pausar' : 'Ouvir'} ${label}`} disabled={busy} onClick={toggle}>{on ? <Pause aria-hidden size={20} /> : <Play aria-hidden size={20} />}</button>
      <input type="range" aria-label={`Posição do ${label}`} aria-valuetext={`${clock(at)} de ${clock(seconds)}`} min="0" max={seconds} step="0.1" value={Math.min(at, seconds)} onChange={(e) => seek(Number(e.target.value))} />
      <span>{clock(on || at ? at : seconds)}</span>
      {fail && <em role="alert">{fail}</em>}
      <audio ref={el} preload="none" onPlay={() => setOn(true)} onPause={() => setOn(false)} onTimeUpdate={(e) => setAt(e.currentTarget.currentTime)} onEnded={() => { setOn(false); setAt(0); el.current.currentTime = 0; }} />
    </div>
  );
}
