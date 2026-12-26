import { useCallback, useEffect, useRef, useState } from 'react';
import { ClipboardPaste, Download, FileText, Paperclip, X } from 'lucide-react';
import { api } from '../lib/api.js';
import { audioUrl as blobUrl, forgetAudio as forgetBlobs, keepAudio as keepBlob } from '../lib/audio.js';
import { ACCEPT, canReadClipboard, clipboardPhotos, isImage, openFile, pastedFiles, prepare, sizeText } from '../lib/files.js';

const BUCKET = 'anexos';
const MAX = 10; // por vez

// O que foi escolhido ou colado e ainda não subiu
export function usePending() {
  const [items, setItems] = useState([]);
  const [reading, setReading] = useState(false);
  const [error, setError] = useState('');
  const now = useRef([]);
  now.current = items;
  useEffect(() => () => now.current.forEach((i) => i.url && URL.revokeObjectURL(i.url)), []);
  const add = async (files) => {
    const list = [...files];
    if (!list.length) return;
    setError(''); setReading(true);
    const bad = [];
    if (now.current.length + list.length > MAX) bad.push(`São até ${MAX} arquivos por vez.`);
    for (const f of list.slice(0, Math.max(0, MAX - now.current.length))) { try { const ready = await prepare(f); setItems((o) => [...o, ready]); } catch (e) { bad.push(e.message); } }
    setError(bad.join(' ')); setReading(false);
  };
  const drop = useCallback((id) => setItems((o) => o.filter((i) => { if (i.id === id && i.url) URL.revokeObjectURL(i.url); return i.id !== id; })), []);
  const onPaste = (e) => { const files = pastedFiles(e.clipboardData); if (files.length) { e.preventDefault(); add(files); } };
  const fromClipboard = async () => { setError(''); try { await add(await clipboardPhotos()); } catch (e) { setError(e.message); } };
  return { items, reading, error, setError, add, drop, onPaste, fromClipboard };
}

// Anexos de um registro. Tudo só vale ao salvar: commit(id) sobe os novos e apaga os retirados
export function useRecordFiles(table, row) {
  const pending = usePending();
  const [saved, setSaved] = useState([]);
  const [gone, setGone] = useState([]);
  const id = row?.id;
  useEffect(() => { if (id) api.attachments(table, id).then(setSaved).catch((e) => pending.setError(`Não carregou os anexos: ${e.message}`)); }, [table, id]); // eslint-disable-line react-hooks/exhaustive-deps
  const commit = async (record) => {
    for (const a of gone) {
      await api.remove('attachments', a.id);
      await api.removeMedia(BUCKET, [a.path]).catch(() => {}); // o que sobrar, o app apaga depois (sweepFiles)
      forgetBlobs([a.path]);
      setGone((o) => o.filter((x) => x !== a));
    }
    for (const i of pending.items) {
      try {
        const path = await api.newPath(i.ext);
        await api.putMedia(BUCKET, path, i.blob);
        await api.insert('attachments', { table_name: table, record_id: record, path, name: i.name, size: i.size });
        if (i.url) keepBlob(path, i.blob);
      } catch (e) { throw new Error(`O registro foi salvo, mas “${i.name}” não subiu: ${e.message} Toque em Salvar para tentar de novo.`); }
      pending.drop(i.id);
    }
  };
  return { ...pending, saved: saved.filter((a) => !gone.includes(a)), leave: (a) => setGone((o) => [...o, a]), dirty: pending.items.length > 0 || gone.length > 0, commit };
}

// Quantos anexos cada registro da lista tem
export function useFileCounts(table) {
  const [counts, setCounts] = useState({});
  const reload = useCallback(() => api.attachments(table).then((l) => setCounts(l.reduce((o, a) => ({ ...o, [a.record_id]: (o[a.record_id] || 0) + 1 }), {}))).catch(() => {}), [table]);
  useEffect(() => { reload(); }, [reload]);
  return [counts, reload];
}
export const FileCount = ({ n }) => (n ? <span className="tag files" role="img" aria-label={n === 1 ? '1 anexo' : `${n} anexos`}><Paperclip aria-hidden size={14} /> {n}</span> : null);

// Arquivos de registros apagados: o banco solta, e o app de quem enviou apaga
export async function sweepFiles() {
  const paths = await api.rpc('orphan_files');
  if (paths.length) await api.removeMedia(BUCKET, paths);
}

// A foto só é baixada quando chega perto da tela
export function Photo({ bucket, path, name }) {
  const [url, setUrl] = useState('');
  const [failed, setFailed] = useState(false);
  const box = useRef(null);
  useEffect(() => {
    let live = true;
    const see = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting) return;
      see.disconnect();
      blobUrl(path, (p) => api.getMedia(bucket, p)).then((u) => live && setUrl(u), () => live && setFailed(true));
    }, { rootMargin: '300px' });
    see.observe(box.current);
    return () => { live = false; see.disconnect(); };
  }, [bucket, path]);
  return <span ref={box} className="photo-box">{url ? <img src={url} alt={name} /> : <small>{failed ? 'Não carregou' : 'Carregando…'}</small>}</span>;
}

export function PhotoView({ bucket, file, onClose }) {
  const ref = useRef(null);
  const [error, setError] = useState('');
  useEffect(() => { ref.current.showModal(); }, []);
  return (
    <dialog ref={ref} className="confirm photo-view" onClose={(e) => { e.stopPropagation(); onClose(); }} aria-label={file.name}>
      <Photo bucket={bucket} path={file.path} name={file.name} />
      {error && <p role="alert" className="error">{error}</p>}
      <div className="actions"><button type="button" className="btn ghost" onClick={() => openFile(bucket, file.path, file.name).catch((e) => setError(e.message))}><Download aria-hidden size={18} /> Baixar</button><button type="button" className="btn" autoFocus onClick={onClose}>Fechar</button></div>
    </dialog>
  );
}

// Escolher do aparelho (no celular, também pela câmera) ou colar
export function AttachButtons({ files, className = 'btn ghost', label = 'Foto ou documento' }) {
  const input = useRef(null);
  return (
    <>
      <input ref={input} type="file" hidden multiple accept={ACCEPT} aria-label={label} onChange={(e) => { files.add([...e.target.files]); e.target.value = ''; }} />
      <button type="button" className={className} aria-label={label} title={label} onClick={() => input.current.click()}><Paperclip aria-hidden size={20} /><span>{label}</span></button>
      {canReadClipboard() && <button type="button" className={className} aria-label="Colar foto" title="Colar foto" onClick={files.fromClipboard}><ClipboardPaste aria-hidden size={20} /><span>Colar foto</span></button>}
    </>
  );
}

export function PendingList({ files, disabled }) {
  return files.items.map((i) => (
    <li key={i.id}>{i.url ? <img src={i.url} alt="" /> : <FileText aria-hidden size={22} />}<span><strong>{i.name}</strong><small>{sizeText(i.size)}</small></span>
      <button type="button" aria-label={`Tirar ${i.name}`} title="Tirar" disabled={disabled} onClick={() => files.drop(i.id)}><X aria-hidden size={18} /></button></li>
  ));
}

// Bloco dos formulários. files vem de useRecordFiles
export default function Attachments({ files, readOnly }) {
  const [view, setView] = useState(null);
  if (readOnly && !files.saved.length && !files.error) return null;
  const open = (a) => { if (isImage(a.path)) setView(a); else openFile(BUCKET, a.path, a.name).catch((e) => files.setError(e.message)); };
  return (
    <div className="group wide" role="group" aria-label="Anexos"><span>Anexos</span>
      <div className="file-row">
      {(files.saved.length > 0 || files.items.length > 0) && <ul className="file-list">
        {files.saved.map((a) => (
          <li key={a.id}><button type="button" className="file-open" onClick={() => open(a)}>{isImage(a.path) ? <Photo bucket={BUCKET} path={a.path} name="" /> : <FileText aria-hidden size={22} />}<span><strong>{a.name}</strong><small>{sizeText(a.size)}</small></span></button>
            {!readOnly && <button type="button" aria-label={`Tirar ${a.name}`} title="Tirar" onClick={() => files.leave(a)}><X aria-hidden size={18} /></button>}</li>
        ))}
        <PendingList files={files} />
      </ul>}
      {!readOnly && <div className="file-add"><AttachButtons files={files} /><small className="only-desktop">ou cole com Ctrl+V</small></div>}
      </div>
      {files.reading && <small role="status">Preparando…</small>}
      {files.error && <p role="alert" className="error">{files.error}</p>}
      {view && <PhotoView bucket={BUCKET} file={view} onClose={() => setView(null)} />}
    </div>
  );
}
