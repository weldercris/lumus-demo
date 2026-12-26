import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api, supabase } from '../lib/api.js';
import { fromRows, EMPTY, toArgs } from '../lib/access.js';
import AccessFields from '../components/AccessFields.jsx';
import { ICONS } from '../components/icons.js';

// O endereço de volta vem de quem pediu a conexão: só http(s) ou o esquema próprio de um aplicativo
const go = (url) => {
  if (/^(javascript|data|vbscript|blob|file):/i.test(url.trim())) throw new Error('Endereço de volta inválido.');
  window.location.replace(url);
};
const hostOf = (url) => {
  try { const u = new URL(url); return ['localhost', '127.0.0.1', '[::1]'].includes(u.hostname) ? 'um programa neste computador' : u.host || u.protocol; }
  catch { return 'endereço desconhecido'; }
};

// Tela que abre quando um assistente de IA (MCP) pede para se conectar
export default function Autorizar({ user, areas, signOut }) {
  const id = useSearchParams()[0].get('authorization_id');
  const [ask, setAsk] = useState(null);
  const [access, setAccess] = useState(EMPTY);
  const [topics, setTopics] = useState([]);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');

  useEffect(() => {
    let on = true;
    (async () => {
      if (!id || !supabase) throw new Error('Pedido de conexão não encontrado.');
      const { data, error } = await supabase.auth.oauth.getAuthorizationDetails(id);
      if (!on) return;
      if (error) throw new Error('Este pedido venceu ou não é válido. Comece de novo pelo assistente.');
      if (!data.authorization_id) return go(data.redirect_url); // já autorizado antes
      // Reconexão começa do que já estava permitido
      const [rows, chosen, tops] = await Promise.all([api.list('assistants'), api.list('assistant_access'), api.list('topics', ['created_at', true])]);
      if (!on) return;
      setTopics(tops); setAccess(fromRows(rows.find((r) => r.client_id === data.client.id), chosen)); setAsk(data);
    })().catch((e) => on && setMsg(e.message));
    return () => { on = false; };
  }, [id]);

  async function answer(allow) {
    const args = allow && toArgs(ask.client.id, access, topics);
    if (allow && !access.all && !access.calendar && !args.p_access.length) return setMsg('Escolha ao menos uma área, um tópico ou a agenda.');
    setBusy(true); setMsg('');
    try {
      const { oauth } = supabase.auth;
      // A permissão que vale no banco vem antes: sem ela, o assistente conecta e não lê nada
      if (allow) await api.rpc('set_assistant_access', args);
      const { data, error } = allow
        ? await oauth.approveAuthorization(id, { skipBrowserRedirect: true })
        : await oauth.denyAuthorization(id, { skipBrowserRedirect: true });
      if (error) {
        if (allow) await supabase.from('assistants').delete().eq('client_id', ask.client.id);
        throw new Error('Não deu certo. Comece de novo pelo assistente.');
      }
      go(data.redirect_url);
    } catch (e) { setMsg(e.message); setBusy(false); }
  }

  return (
    <main className="consent">
      <ICONS.marca aria-hidden size={48} />
      {!ask ? <p role="status">{msg || 'Carregando…'}</p> : (
        <>
          <h1>Conectar {ask.client.name || 'assistente'} ao Lumus?</h1>
          <p>Você vai voltar para <strong>{hostOf(ask.redirect_uri)}</strong>. O nome acima foi informado por quem pediu: só permita se você acabou de iniciar esta conexão.</p>
          <div className="panel">
            <p>Escolha o que ele pode ver do que {user.name} vê no Lumus. Ele <strong>nunca</strong> edita ou apaga o que existe, nem vê anotações de terapia ou arquivos anexados.</p>
          </div>
          <fieldset disabled={busy}><AccessFields value={access} onChange={setAccess} areas={areas} topics={topics} /></fieldset>
          <p className="muted">O que o assistente ler passa pela empresa dele. Você pode mudar isso ou desconectar quando quiser, em Ajustes.</p>
          {msg && <p role="alert" className="error">{msg}</p>}
          <div className="actions">
            <button className="btn ghost" disabled={busy} onClick={() => answer(false)}>Negar</button>
            <button className="btn" disabled={busy} onClick={() => answer(true)}>Permitir</button>
          </div>
          <button className="link" disabled={busy} onClick={signOut}>Entrar como outra pessoa</button>
        </>
      )}
    </main>
  );
}
