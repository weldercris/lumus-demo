import { useState } from 'react';
import Appearance from '../components/Appearance.jsx';
import Access from '../components/Access.jsx';
import { disablePush, enablePush } from '../lib/push.js';
import { useSession } from '../session.js';

// Ajustes da conta convidada: avisos neste aparelho, telefone e PIN
export default function Convidado() {
  const { user, partner, pin, signOut, reload } = useSession();
  const [msg, setMsg] = useState('');
  const run = async (fn, ok) => { try { setMsg(''); await fn(); setMsg(ok); } catch (e) { setMsg(e.message); } };
  return (
    <>
      <h1>Ajustes</h1>
      {msg && <p role="status" className="notice saved">{msg}</p>}
      <p>Você está na conta <strong>{user.name}</strong>, que só conversa com {partner?.name}.</p>
      <button className="btn ghost" data-guide="ativar-avisos" onClick={() => run(enablePush, 'Este aparelho vai receber avisos.')}>Ativar avisos neste aparelho</button>
      <section data-guide="ajustes-aparencia"><h2>Aparência</h2><Appearance /></section>
      <Access pin={pin} run={run} reload={reload} />
      <button className="link danger" onClick={async () => { await disablePush().catch(() => {}); await signOut(); }}>Sair</button>
    </>
  );
}
