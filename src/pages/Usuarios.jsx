import { useCallback, useEffect, useRef, useState } from 'react';
import { Navigate } from 'react-router-dom';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { api } from '../lib/api.js';
import { fmtDate, today } from '../lib/scope.js';
import { fullPhone, maskPhone } from '../lib/pin.js';
import { PhoneInput } from '../components/PinFields.jsx';
import CodeCard from '../components/CodeCard.jsx';
import { useConfirm } from '../components/Confirm.jsx';
import { useSession } from '../session.js';

const phoneText = (p) => (p ? maskPhone(p) : 'sem telefone');
const day = (iso) => new Date(iso).toLocaleDateString('pt-BR');
function status(u) {
  if (u.admin) return 'Admin';
  if (!u.active) return 'Suspensa: só consulta';
  if (!u.licensed) return `Venceu em ${fmtDate(u.until)}: só consulta`;
  return u.until ? `Licença até ${fmtDate(u.until)}` : 'Licença sem prazo';
}

// Convite novo, aprovação de pedido ou licença de quem já usa
function PersonForm({ person, request, onClose, onDone }) {
  const ref = useRef(null);
  const [v, setV] = useState({ name: request?.name || '', phone: request ? maskPhone(request.phone) : '', active: person?.active ?? true, until: person?.until || '', invite: Boolean(person?.can_invite) });
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { ref.current.showModal(); }, []);
  const submit = async (e) => {
    e.preventDefault();
    setBusy(true); setError('');
    try {
      if (person) await api.rpc('admin_license', { p_user: person.id, p_active: v.active, p_until: v.until || null, p_can_invite: v.invite });
      else setCode(await api.rpc('admin_invite', { p_phone: fullPhone(v.phone), p_name: v.name, p_until: v.until || null, p_can_invite: v.invite }));
      await onDone();
      if (person) onClose();
    } catch (err) { setError(err.message); }
    setBusy(false);
  };
  const title = person ? person.name : request ? 'Aprovar pedido' : 'Convidar pessoa';
  return (
    <dialog ref={ref} onClose={onClose} aria-label={title}>
      {code ? (
        <div className="manage">
          <h2>Convite pronto</h2>
          <CodeCard code={code} name={v.name} phone={fullPhone(v.phone)} />
          <div className="actions"><button type="button" className="btn" onClick={onClose}>Fechar</button></div>
        </div>
      ) : (
        <form onSubmit={submit}>
          <h2>{title}</h2>
          <fieldset disabled={busy}>
            {!person && <label><span>Nome</span><input type="text" required maxLength={40} value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} /></label>}
            {!person && <PhoneInput label="Telefone, com DDD" value={v.phone} onChange={(phone) => setV({ ...v, phone })} />}
            {!person?.admin && <label><span>Licença até (vazio: sem prazo)</span><input type="date" min={person ? undefined : today()} value={v.until} onChange={(e) => setV({ ...v, until: e.target.value })} /></label>}
            <label className="inline"><input type="checkbox" checked={v.invite} onChange={(e) => setV({ ...v, invite: e.target.checked })} /><span>Pode convidar uma pessoa para dividir o espaço</span></label>
            {person && !person.admin && <label className="inline"><input type="checkbox" checked={v.active} onChange={(e) => setV({ ...v, active: e.target.checked })} /><span>Licença ativa</span></label>}
          </fieldset>
          {person && !person.admin && <p className="muted">Com a licença vencida ou suspensa, a pessoa continua vendo o que tem, mas não cria nem muda nada. Nada é apagado.</p>}
          {error && <p role="alert" className="error">{error}</p>}
          <div className="actions">
            <button type="button" className="btn ghost" onClick={onClose}>Fechar</button>
            <button className="btn" disabled={busy}>{person ? 'Salvar' : 'Gerar convite'}</button>
          </div>
        </form>
      )}
    </dialog>
  );
}

function PairForm({ person, options, onClose, onDone }) {
  const ref = useRef(null);
  const [host, setHost] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { ref.current.showModal(); }, []);
  const submit = async (e) => {
    e.preventDefault();
    setBusy(true); setError('');
    try { await api.rpc('admin_pair', { p_user: person.id, p_host: host }); await onDone(); onClose(); } catch (err) { setError(err.message); setBusy(false); }
  };
  return (
    <dialog ref={ref} className="confirm" onClose={onClose} aria-label={`Ligar ${person.name} a outra pessoa`}>
      <form onSubmit={submit}>
        <h2>Ligar {person.name} a outra pessoa</h2>
        <label><span>{person.name} entra no espaço de</span>
          <select required value={host} onChange={(e) => setHost(e.target.value)}><option value="">Escolha</option>{options.map((o) => <option key={o.id} value={o.id}>{o.name} · {phoneText(o.phone)}</option>)}</select></label>
        <p className="muted">As duas pessoas recebem um aviso e precisam aceitar. Só depois passam a dividir o espaço.</p>
        {error && <p role="alert" className="error">{error}</p>}
        <div className="actions"><button type="button" className="btn ghost" onClick={onClose}>Cancelar</button><button className="btn" disabled={busy}>Enviar</button></div>
      </form>
    </dialog>
  );
}

// Só do admin: pessoas, licenças e duplas. O conteúdo de cada um não aparece aqui nem chega do banco
export default function Usuarios() {
  const { user, pin } = useSession();
  const [data, setData] = useState(null);
  const [form, setForm] = useState(null);
  const [find, setFind] = useState('');
  const [error, setError] = useState('');
  const [confirm, confirmModal] = useConfirm();
  const load = useCallback(async () => { try { setData(await api.rpc('admin_overview')); setError(''); } catch (e) { setError(e.message); } }, []);
  useEffect(() => { if (pin?.admin) load(); }, [pin?.admin, load]);
  if (!pin?.admin) return <Navigate to="/" replace />;

  const run = async (fn, args) => { try { await api.rpc(fn, args); await load(); } catch (e) { setError(e.message); } };
  const users = data?.users || [];
  const nameOf = (id) => users.find((u) => u.id === id)?.name;
  const free = (u) => !u.partner && !u.offer;
  const plain = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const shown = users.filter((u) => plain(`${u.name} ${phoneText(u.phone)}`).includes(plain(find.trim())));
  const pair = (u) => {
    if (u.partner) return `Divide com ${nameOf(u.partner)}`;
    if (u.offer) return `Esperando aceite para dividir com ${nameOf(u.offer.user_id === u.id ? u.offer.host_id : u.offer.user_id)}`;
    return u.can_invite ? 'Só, pode convidar uma pessoa' : 'Só, sem vaga para convidar';
  };
  const unpair = async (u) => {
    const other = nameOf(u.partner) || nameOf(u.offer.user_id === u.id ? u.offer.host_id : u.offer.user_id);
    const ok = await confirm(u.partner
      ? { title: `Separar ${u.name} e ${other}?`, text: 'Cada um fica com o que criou e deixa de ver o que é do outro. As finanças feitas juntos ficam com quem convidou.', action: 'Separar' }
      : { title: 'Cancelar esta ligação?', text: `${u.name} e ${other} continuam separados.`, action: 'Cancelar ligação' });
    if (ok) run('admin_unpair', { p_user: u.id });
  };

  return (
    <>
      <h1>Usuários</h1>
      <p className="muted">Pessoas, licenças e duplas. O que cada um guarda no Lumus não aparece para você.</p>
      {error && <p role="alert" className="error">{error}</p>}
      <div className="tabs"><button className="new" data-guide="convidar-pessoa" onClick={() => setForm({ kind: 'person' })}><Plus aria-hidden size={18} /> Convidar pessoa</button></div>
      {!data && !error && <p className="muted">Carregando…</p>}

      {data?.requests.length > 0 && <section className="users" data-guide="pedidos">
        <h2>Pedidos de acesso</h2>
        <ul className="list">{data.requests.map((r) => (
          <li key={r.id}>
            <div className="who"><strong>{r.name}</strong><small>{phoneText(r.phone)} · {r.refused ? 'recusado' : `pediu em ${day(r.created_at)}`}</small></div>
            <span className="user-actions">
              <button className="btn" onClick={() => setForm({ kind: 'person', request: r })}>Aprovar</button>
              {r.refused ? <button className="btn ghost" onClick={() => run('admin_refuse', { p_id: r.id, p_delete: true })}>Apagar</button>
                : <button className="btn ghost" onClick={() => run('admin_refuse', { p_id: r.id, p_delete: false })}>Recusar</button>}
            </span>
          </li>))}</ul>
      </section>}

      {data?.invites.length > 0 && <section className="users">
        <h2>Convites esperando</h2>
        <ul className="list">{data.invites.map((i) => (
          <li key={i.id}>
            <div className="who"><strong>{i.name}</strong><small>{phoneText(i.phone)} · {new Date(i.expires_at) > new Date() ? `vale até ${day(i.expires_at)}` : 'venceu'}{i.host ? ` · convite de ${i.host}` : ''}</small></div>
            <button className="icon-btn danger" aria-label={`Cancelar convite de ${i.name}`} onClick={async () => { if (await confirm({ title: `Cancelar o convite de ${i.name}?`, text: 'O código deixa de valer.', action: 'Cancelar convite' })) run('admin_cancel_invite', { p_id: i.id }); }}><Trash2 aria-hidden size={20} /></button>
          </li>))}</ul>
      </section>}

      {data && <section className="users">
        <h2>Pessoas ({users.length})</h2>
        {users.length > 6 && <input type="search" aria-label="Buscar por nome ou telefone" placeholder="Buscar por nome ou telefone" value={find} onChange={(e) => setFind(e.target.value)} />}
        <ul className="list">{shown.map((u) => (
          <li key={u.id}>
            <div className="who"><strong>{u.name}{u.id === user.id ? ' (você)' : ''}</strong><small>{phoneText(u.phone)}</small>
              <small className={u.licensed ? '' : 'off'}>{status(u)}</small><small>{pair(u)}</small></div>
            <span className="user-actions">
              {free(u) && users.some((o) => o !== u && free(o)) && <button className="btn ghost" onClick={() => setForm({ kind: 'pair', person: u })}>Ligar a alguém</button>}
              {!free(u) && <button className="btn ghost" onClick={() => unpair(u)}>{u.partner ? 'Separar' : 'Cancelar ligação'}</button>}
              <button className="icon-btn" data-guide="licenca" aria-label={`Licença de ${u.name}`} onClick={() => setForm({ kind: 'person', person: u })}><Pencil aria-hidden size={20} /></button>
            </span>
          </li>))}</ul>
        {!shown.length && <p className="muted">Ninguém com esse nome ou telefone.</p>}
      </section>}
      {form?.kind === 'person' && <PersonForm person={form.person} request={form.request} onClose={() => setForm(null)} onDone={load} />}
      {form?.kind === 'pair' && <PairForm person={form.person} options={users.filter((o) => o.id !== form.person.id && free(o))} onClose={() => setForm(null)} onDone={load} />}
      {confirmModal}
    </>
  );
}
