import { useCallback, useEffect, useState } from 'react';
import { useChat } from '../lib/chat.js';
import { useSession } from '../session.js';
import { useConfirm } from './Confirm.jsx';

// Ajustes: quantas mensagens há em cada conversa e apagar todas de uma vez
export default function ChatCleanup({ run }) {
  const { partner, guests } = useSession();
  const { messages, count, clear } = useChat();
  const [totals, setTotals] = useState({});
  const [confirm, confirmModal] = useConfirm();
  const people = [partner, ...guests].filter(Boolean);
  const ids = people.map((p) => p.id).join();
  const load = useCallback(async () => setTotals(Object.fromEntries(await Promise.all(ids.split(',').filter(Boolean).map(async (id) => [id, await count(id)])))), [ids, count]);
  useEffect(() => { load().catch(() => {}); }, [load, messages?.length]);

  const erase = async (p) => {
    if (!await confirm({ title: `Apagar a conversa com ${p.name}?`, text: `Todas as mensagens somem para você e para ${p.name}. Não dá para desfazer.`, action: 'Apagar tudo' })) return;
    run(() => clear(p.id), 'Conversa apagada.');
  };
  return (
    <>
      <p className="muted">Para apagar só algumas, abra a conversa e toque na lixeira.</p>
      {people.map((p) => (
        <div key={p.id} className="chat-total">
          <p><strong>{p.name}</strong><br /><span className="muted">{totals[p.id] === undefined ? 'Contando…' : totals[p.id] === 1 ? '1 mensagem' : `${totals[p.id]} mensagens`}</span></p>
          <button type="button" className="btn risk" disabled={!totals[p.id]} aria-label={`Apagar a conversa com ${p.name}`} onClick={() => erase(p)}>Apagar conversa</button>
        </div>
      ))}
      {confirmModal}
    </>
  );
}
