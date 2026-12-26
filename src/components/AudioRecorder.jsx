import { useEffect, useRef, useState } from 'react';
import { SendHorizontal, Square, Trash2 } from 'lucide-react';
import { clock, extOf, MAX_SECONDS, micError, pickType, plainType } from '../lib/audio.js';
import AudioPlayer from './AudioPlayer.jsx';

// No lugar do campo de escrever: grava, deixa ouvir antes e envia. Sair da tela descarta e solta o microfone
export default function AudioRecorder({ onSend, onClose, onError }) {
  const [phase, setPhase] = useState('asking'); // asking, rec, ready, sending
  const [time, setTime] = useState(0);
  const [take, setTake] = useState(null); // { blob, url, seconds }
  const rec = useRef(null);
  const sendNow = useRef(false);
  const calls = useRef({});
  calls.current = { onSend, onClose, onError };

  const deliver = async (t) => {
    setPhase('sending');
    try { await calls.current.onSend(t.blob, t.seconds); } catch (e) { sendNow.current = false; calls.current.onError(`Não enviou: ${e.message}`); setPhase('ready'); }
  };

  useEffect(() => {
    let live = true, stream, timer, lock, url;
    const free = () => { clearInterval(timer); stream?.getTracks().forEach((t) => t.stop()); lock?.release().catch(() => {}); lock = null; };
    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true } });
        if (!live) return free();
        const mimeType = pickType((t) => MediaRecorder.isTypeSupported(t));
        const r = new MediaRecorder(stream, { ...(mimeType && { mimeType }), audioBitsPerSecond: 48000 });
        const parts = [];
        let from = 0;
        r.ondataavailable = (e) => { if (e.data.size) parts.push(e.data); };
        // Também para sozinha: no limite de tempo ou se uma ligação tomar o microfone. O que gravou fica
        r.onstop = () => {
          free();
          if (!live) return;
          const type = plainType(r.mimeType || parts[0]?.type || '');
          const blob = new Blob(parts, { type });
          const length = (Date.now() - from) / 1000;
          if (!blob.size || !extOf(type) || length < 0.7) { calls.current.onError(length < 0.7 ? 'Áudio curto demais. Grave de novo.' : 'Este navegador não gravou o áudio.'); calls.current.onClose(); return; }
          url = URL.createObjectURL(blob);
          const done = { blob, url, seconds: Math.min(MAX_SECONDS, Math.max(1, Math.round(length))) };
          setTake(done);
          if (sendNow.current) deliver(done); else setPhase('ready');
        };
        r.onerror = () => { if (r.state !== 'inactive') r.stop(); };
        rec.current = r;
        from = Date.now();
        r.start();
        setPhase('rec');
        timer = setInterval(() => {
          const s = (Date.now() - from) / 1000;
          setTime(Math.min(s, MAX_SECONDS));
          if (s >= MAX_SECONDS && r.state !== 'inactive') r.stop();
        }, 200);
        // Tela apagada interromperia a gravação no celular
        try { const l = await navigator.wakeLock?.request('screen'); if (live && r.state === 'recording') lock = l; else l?.release(); } catch { /* sem suporte ou bateria fraca */ }
      } catch (e) {
        free();
        if (live) { calls.current.onError(micError(e)); calls.current.onClose(); }
      }
    })();
    return () => { live = false; if (rec.current?.state === 'recording') rec.current.stop(); rec.current = null; free(); if (url) URL.revokeObjectURL(url); };
  }, []);

  const stop = () => { if (rec.current?.state === 'recording') rec.current.stop(); };
  const send = () => { onError(''); if (take) deliver(take); else { sendNow.current = true; stop(); } };
  return (
    <div className="chat-rec" data-busy role="group" aria-label="Gravar áudio">
      <button type="button" className="btn ghost" aria-label="Descartar áudio" title="Descartar" disabled={phase === 'sending'} onClick={onClose}><Trash2 aria-hidden size={20} /></button>
      {take ? <AudioPlayer load={async () => take.url} seconds={take.seconds} label="áudio gravado" />
        : <p><i aria-hidden className={phase === 'rec' ? 'on' : ''} /><span role="status">{phase === 'asking' ? 'Libere o microfone…' : 'Gravando'}</span>{phase !== 'asking' && <strong>{clock(time)}</strong>}</p>}
      {!take && <button type="button" className="btn ghost" aria-label="Parar e ouvir antes" title="Parar e ouvir antes" disabled={phase !== 'rec'} onClick={stop}><Square aria-hidden size={18} /></button>}
      <button type="button" className="btn" aria-label="Enviar áudio" title="Enviar" disabled={phase === 'asking' || phase === 'sending'} onClick={send}><SendHorizontal aria-hidden size={20} /></button>
    </div>
  );
}
