import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { CheckCheck, Clock, FileText, MapPin, Mic, Plus, SendHorizontal, Trash2 } from 'lucide-react';
import { AttachButtons, PendingList, Photo, PhotoView, usePending } from '../components/Attachments.jsx';
import AudioPlayer from '../components/AudioPlayer.jsx';
import AudioRecorder from '../components/AudioRecorder.jsx';
import Avatar from '../components/Avatar.jsx';
import { LocationCard, LocationView, ShareLocation, TripCard } from '../components/ChatLocation.jsx';
import { Quote, ReplyBar, ReplyRow } from '../components/ChatReply.jsx';
import { useConfirm } from '../components/Confirm.jsx';
import Navigation, { WatchTrip } from '../components/Navigation.jsx';
import ScheduleForm from '../components/ScheduleForm.jsx';
import ScheduledList, { useScheduled } from '../components/ScheduledList.jsx';
import { api } from '../lib/api.js';
import { audioUrl, canRecord } from '../lib/audio.js';
import { useChat } from '../lib/chat.js';
import { fileText, isImage, openFile, sizeText } from '../lib/files.js';
import { splitLinks } from '../lib/links.js';
import { whenText } from '../lib/schedule.js';
import { today } from '../lib/scope.js';
import { useSession } from '../session.js';

const dayOf = (iso) => new Date(iso).toLocaleDateString('sv');
const dayLabel = (day) => (day === today() ? 'Hoje' : day === today(-1) ? 'Ontem' : new Date(`${day}T12:00`).toLocaleDateString('pt-BR', { day: 'numeric', month: 'long', year: 'numeric' }));

const linked = (text) => splitLinks(text).map((p, i) => (p.href ? <a key={i} href={p.href} target="_blank" rel="noopener noreferrer">{p.text}</a> : p.text));

// Com conta convidada, uma aba para cada conversa. O endereço diz qual está aberta
export default function Mensagens() {
  const { partner, guests } = useSession();
  const { unreadFrom } = useChat();
  const com = useSearchParams()[0].get('com');
  const peer = guests?.find((g) => g.id === com) || partner;
  const tabs = guests?.length > 0 && (
    <nav className="tabs" aria-label="Conversas">
      {[partner, ...guests].filter(Boolean).map((p) => (
        <Link key={p.id} to={p === partner ? '/mensagens' : `/mensagens?com=${p.id}`} className={p === peer ? 'active' : ''} aria-current={p === peer ? 'page' : undefined}>
          {p.name}{unreadFrom(p.id) > 0 && <em className="badge" aria-label={`${unreadFrom(p.id)} não lidas`}>{unreadFrom(p.id)}</em>}
        </Link>
      ))}
    </nav>
  );
  return <Conversa key={peer?.id} peer={peer} tabs={tabs} />;
}

function Conversa({ peer, tabs }) {
  const { user, partner, pin } = useSession();
  const { messages: all, quotes, reach, more, error, unreadFrom, send, sendAudio, sendFile, older, markRead, remove } = useChat();
  const [confirm, confirmModal] = useConfirm();
  const [picked, setPicked] = useState(null); // ids marcados para apagar; null fora da seleção
  const messages = all?.filter((m) => m.sender_id === peer?.id || m.recipient_id === peer?.id);
  const unread = unreadFrom(peer?.id);
  const ready = !pin || (peer === partner ? pin.partner_ready : pin.guests_ready?.includes(peer.id));
  const [text, setText] = useState('');
  const [fail, setFail] = useState('');
  const [busy, setBusy] = useState(false);
  const [recording, setRecording] = useState(false);
  const [local, setLocal] = useState(null); // { share } escolhe o que enviar, { view } abre a localização recebida, { route } a rota até ela, { trip } a rota que a outra pessoa compartilhou
  const files = usePending();
  const [menu, setMenu] = useState(false); // no celular, os botões ficam atrás do +
  const [photo, setPhoto] = useState(null);
  const [reply, setReply] = useState(null); // id da mensagem que a pessoa está respondendo
  const [goal, setGoal] = useState(null); // id da mensagem citada que ela tocou para ver
  const [lit, setLit] = useState(null);
  const box = useRef(null);
  const field = useRef(null);
  const atEnd = useRef(true);
  const last = messages?.at(-1)?.id;
  const answered = messages?.find((m) => m.id === reply); // some se a mensagem for apagada
  const nameOf = (m) => (m.sender_id === user.id ? 'você' : peer.name);
  const later = useScheduled();
  const waiting = (later.rows || []).filter((r) => r.recipient_id === peer?.id);
  const [plan, setPlan] = useState(null); // {} agenda uma nova; { row } abre a que já existe
  useEffect(() => { later.reload(); }, [last, later.reload]); // a que acabou de chegar pode ser uma agendada

  // Só conta como lida com a conversa à vista
  useEffect(() => {
    const read = () => { if (unread && !document.hidden) markRead(peer.id).catch(() => {}); };
    read();
    document.addEventListener('visibilitychange', read);
    return () => document.removeEventListener('visibilitychange', read);
  }, [unread, markRead, peer]);
  // Mensagem nova desce a conversa, menos se a pessoa estiver relendo as antigas
  useLayoutEffect(() => { if (atEnd.current && box.current) box.current.scrollTop = box.current.scrollHeight; }, [last, reply]);
  useLayoutEffect(() => { const f = field.current; if (!f) return; f.style.height = 'auto'; f.style.height = `${Math.min(f.scrollHeight + 2, 140)}px`; }, [text, picked, recording]);

  useEffect(() => {
    const row = goal && document.getElementById(`m-${goal}`);
    if (!row) return;
    row.scrollIntoView({ block: 'center' }); row.focus({ preventScroll: true });
    setGoal(null); setLit(goal);
  }, [goal, all]);
  useEffect(() => { if (!lit) return undefined; const timer = setTimeout(() => setLit(null), 1600); return () => clearTimeout(timer); }, [lit]);
  const show = async (id) => {
    setGoal(id);
    if (!messages.some((m) => m.id === id)) try { await reach(id); } catch (err) { setGoal(null); setFail(err.message); }
  };
  const answer = (id) => { setReply(id); setFail(''); field.current?.focus(); };

  const submit = async (e) => {
    e?.preventDefault();
    const body = text.trim();
    if ((!body && !files.items.length) || busy || files.reading) return;
    setBusy(true); setFail(''); files.setError(''); setMenu(false); atEnd.current = true;
    try {
      // O texto é a legenda do primeiro. O que já foi sai da lista, para tentar de novo só o resto
      let caption = body;
      let to = answered?.id; // só a primeira leva a citação
      for (const f of files.items) { await sendFile(f, caption, peer.id, to); to = null; setReply(null); files.drop(f.id); if (caption) { caption = ''; setText(''); } }
      if (caption) { await send(caption, peer?.id, to); setText(''); setReply(null); }
    } catch (err) { setFail(`Não enviou: ${err.message}`); }
    setBusy(false);
    field.current?.focus();
  };
  const submitAudio = async (blob, seconds) => { atEnd.current = true; await sendAudio(blob, seconds, peer.id, answered?.id); setReply(null); setFail(''); setRecording(false); };
  const loadOlder = async () => {
    const before = box.current.scrollHeight;
    try { await older(); requestAnimationFrame(() => { if (box.current) box.current.scrollTop += box.current.scrollHeight - before; }); } catch (err) { setFail(err.message); }
  };
  const pick = (id) => setPicked((old) => (old.includes(id) ? old.filter((x) => x !== id) : [...old, id]));
  const chosen = messages?.filter((m) => picked?.includes(m.id)) || [];
  const removePicked = async () => {
    const n = chosen.length;
    if (!await confirm({ title: n === 1 ? 'Apagar esta mensagem?' : `Apagar ${n} mensagens?`, text: `Some para você e para ${peer.name}. Não dá para desfazer.`, action: 'Apagar' })) return;
    setBusy(true); setFail('');
    try { await remove(chosen); setPicked(null); } catch (err) { setFail(`Não apagou: ${err.message}`); }
    setBusy(false);
  };
  // No computador, Enter envia; no celular ele pula linha e o botão envia
  const onKey = (e) => {
    if (e.key === 'Escape' && reply) { e.preventDefault(); setReply(null); }
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing && matchMedia('(pointer: fine)').matches) submit(e);
  };

  const Bubble = picked ? 'label' : 'div';
  let day;
  return (
    <>
    <div className="chat">
      {tabs}
      <header className="chat-head">{peer && <Avatar person={peer} size={48} />}<div><h1>{peer?.name || 'Mensagens'}</h1><p className="muted">{peer && !ready ? `${peer.name} ainda não entrou no Lumus. As mensagens ficam esperando aqui.` : 'Só vocês dois veem esta conversa.'}</p></div>
        {!user.guest_of && messages?.length > 0 && !picked && <button type="button" className="btn ghost" data-guide="chat-apagar" aria-label="Apagar mensagens" title="Apagar mensagens" onClick={() => setPicked([])}><Trash2 aria-hidden size={20} /></button>}
      </header>
      <div className="chat-box" ref={box} role="log" aria-label="Conversa" tabIndex={0} onScroll={(e) => { const b = e.currentTarget; atEnd.current = b.scrollHeight - b.scrollTop - b.clientHeight < 80; }}>
        {more && <button type="button" className="link" onClick={loadOlder}>Ver mensagens anteriores</button>}
        {!messages && !error && <p className="muted">Carregando…</p>}
        {messages?.length === 0 && <p className="muted chat-empty">Nenhuma mensagem ainda. Mande a primeira.</p>}
        {messages?.map((m) => {
          const d = dayOf(m.created_at);
          const head = d !== day && <p className="chat-day">{dayLabel(d)}</p>;
          day = d;
          const mine = m.sender_id === user.id;
          const quoted = m.reply_to && (messages.find((x) => x.id === m.reply_to) || quotes[m.reply_to]);
          return (
            <div key={m.id} className="chat-line" data-guide="mensagem">
              {head}
              <ReplyRow id={m.id} mine={mine} lit={lit === m.id} label={m.body.slice(0, 60)} onReply={peer && !picked ? () => answer(m.id) : undefined}>
              <Bubble className={`bubble${mine ? ' mine' : ''}`}>
                {picked && <input type="checkbox" aria-label={`Marcar: ${m.body.slice(0, 60)}`} checked={picked.includes(m.id)} onChange={() => pick(m.id)} />}
                {m.reply_to && <Quote name={quoted ? nameOf(quoted).replace('você', 'Você') : ''} text={quoted?.body || 'Mensagem anterior'} onOpen={picked ? undefined : () => show(m.reply_to)} />}
                {m.audio_path && !picked ? <AudioPlayer load={() => audioUrl(m.audio_path, (p) => api.getMedia('chat-audio', p))} seconds={m.audio_seconds} label={`áudio de ${mine ? 'você' : peer.name}`} />
                : m.lat != null && !picked ? <LocationCard onOpen={() => setLocal({ view: m })} />
                : m.file_path && !picked ? <FileMessage message={m} onOpen={() => (isImage(m.file_path) ? setPhoto({ path: m.file_path, name: m.file_name }) : openFile('chat-files', m.file_path, m.file_name).catch((e) => setFail(e.message)))} />
                : m.trip_id && !picked ? <TripCard message={m} onWatch={(trip) => setLocal({ trip })} />
                /* Na seleção, tocar marca a mensagem em vez de abrir o link */
                : <p>{picked ? m.body : linked(m.body)}</p>}
                <small>{new Date(m.created_at).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}{mine && m.read_at && <> · lida <CheckCheck aria-hidden size={14} /></>}</small>
              </Bubble>
              </ReplyRow>
            </div>
          );
        })}
      </div>
      {(fail || files.error || error) && <p role="alert" className="error">{fail || files.error || error}</p>}
      {!picked && waiting.length > 0 && <details className="chat-later"><summary><Clock aria-hidden size={18} /> {waiting.length === 1 ? `1 agendada: ${whenText(waiting[0]).toLowerCase()}` : `${waiting.length} agendadas`}</summary>
        <ScheduledList rows={waiting} reload={later.reload} onOpen={(row) => setPlan({ row })} onError={setFail} /></details>}
      {confirmModal}
      {!picked && answered && <ReplyBar name={nameOf(answered)} text={answered.body} onCancel={() => { setReply(null); field.current?.focus(); }} />}
      {picked ? (
        <div className="chat-pick">
          <p role="status">{chosen.length ? `${chosen.length} ${chosen.length === 1 ? 'marcada' : 'marcadas'}` : 'Marque o que quer apagar'}</p>
          <button type="button" className="btn ghost" onClick={() => setPicked(null)}>Cancelar</button>
          <button type="button" className="btn risk" disabled={busy || !chosen.length} onClick={removePicked}>Apagar</button>
        </div>
      ) : recording ? <AudioRecorder onSend={submitAudio} onClose={() => setRecording(false)} onError={setFail} /> : <form onSubmit={submit} onPaste={files.onPaste}>
        {(files.items.length > 0 || files.reading) && <ul className="file-list" data-busy aria-label="Para enviar"><PendingList files={files} disabled={busy} />{files.reading && <li role="status">Preparando…</li>}</ul>}
        {peer && <button type="button" className="btn ghost chat-plus" data-guide="chat-mais" aria-label="Mais opções" aria-expanded={menu} onClick={() => setMenu(!menu)}><Plus aria-hidden size={22} /></button>}
        <textarea ref={field} data-guide="chat-campo" rows="1" aria-label="Mensagem" placeholder={files.items.length ? 'Legenda' : 'Mensagem'} maxLength={4000} value={text} onChange={(e) => setText(e.target.value)} onKeyDown={onKey} />
        {peer && <div data-guide="chat-opcoes" className={menu ? 'chat-tools open' : 'chat-tools'} onClick={() => setMenu(false)}>
        <AttachButtons files={files} />
        {!user.guest_of && !files.items.length && !answered && <button type="button" className="btn ghost" aria-label="Agendar mensagem" title="Agendar mensagem" onClick={() => setPlan({})}><Clock aria-hidden size={20} /><span>Agendar mensagem</span></button>}
        {!text.trim() && !files.items.length && <button type="button" className="btn ghost" aria-label="Enviar localização ou rota" title="Enviar localização ou rota" onClick={() => { setFail(''); setLocal({ share: true }); }}><MapPin aria-hidden size={20} /><span>{user.guest_of ? 'Enviar localização' : 'Localização ou rota'}</span></button>}
        </div>}
        {/* Some quando há texto, para dar espaço; Enviar não muda de lugar */}
        {peer && !text.trim() && !files.items.length && canRecord() && <button type="button" className="btn ghost" data-guide="chat-audio" aria-label="Gravar áudio" title="Gravar áudio" onClick={() => { setFail(''); setRecording(true); }}><Mic aria-hidden size={20} /></button>}
        <button className="btn" aria-label="Enviar" disabled={busy || files.reading || (!text.trim() && !files.items.length)}><SendHorizontal aria-hidden size={20} /></button>
      </form>}
    </div>
    {photo && <PhotoView bucket="chat-files" file={photo} onClose={() => setPhoto(null)} />}
    {local?.share && <ShareLocation peer={peer} reply={answered?.id} onClose={() => setLocal(null)} onSent={() => { atEnd.current = true; setReply(null); }} onError={setFail} />}
    {local?.view && <LocationView message={local.view} name={local.view.sender_id === user.id ? '' : peer.name} onClose={() => setLocal(null)} onRoute={user.guest_of || local.view.sender_id === user.id ? undefined : (route) => setLocal({ route })} />}
    {local?.trip && <WatchTrip trip={local.trip} onClose={() => setLocal(null)} />}
    {local?.route && <Navigation dest={local.route} onClose={() => setLocal(null)} />}
    {plan && <ScheduleForm row={plan.row} peer={peer} text={text} onClose={() => setPlan(null)} onSaved={async () => { if (!plan.row) setText(''); setPlan(null); await later.reload(); }} />}
    </>
  );
}

function FileMessage({ message: m, onOpen }) {
  const image = isImage(m.file_path);
  return (
    <>
      {image ? <button type="button" className="chat-photo" aria-label="Abrir foto" onClick={onOpen}><Photo bucket="chat-files" path={m.file_path} name="" /></button>
        : <button type="button" className="chat-place" onClick={onOpen}><i><FileText aria-hidden size={22} /></i><span><strong>{m.file_name}</strong><em>{sizeText(m.file_size)}</em></span></button>}
      {m.body !== fileText(m.file_path, m.file_name) && <p>{linked(m.body)}</p>}
    </>
  );
}
