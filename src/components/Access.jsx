import { useState } from 'react';
import { api, isDemo } from '../lib/api.js';
import { fullPhone, maskPhone } from '../lib/pin.js';
import PinForm, { PhoneInput } from './PinFields.jsx';

// Ajustes: telefone e PIN de quem está usando, e o primeiro acesso da outra pessoa
export default function Access({ pin, partner, guests = [], run, reload }) {
  const [editing, setEditing] = useState(false);

  return (
    <>
      <div className="panel">
        <p>Você entra com <strong>{pin?.phone ? maskPhone(pin.phone) : 'telefone'}</strong> e o seu PIN.</p>
        {editing && <PinForm phone={pin?.phone} onDone={() => run(async () => { await reload(); setEditing(false); }, 'Telefone e PIN salvos.')} />}
        <button className="btn ghost" data-guide="trocar-pin" onClick={() => setEditing(!editing)}>{editing ? 'Cancelar' : 'Trocar telefone ou PIN'}</button>
      </div>
      {partner && pin && !pin.partner_ready && <Invite person={partner} run={run} />}
      {guests.filter((g) => pin && !pin.guests_ready?.includes(g.id)).map((g) => <Invite key={g.id} person={g} guest run={run} />)}
    </>
  );
}

function Invite({ person, guest, run }) {
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');
  const invite = (e) => {
    e.preventDefault();
    run(async () => {
      if (isDemo) throw new Error('Indisponível no modo demonstração.');
      setCode('');
      setCode(await api.rpc('pin_invite', { p_phone: fullPhone(phone), p_user: person.id }));
    }, 'Código criado. Vale por 24 horas e só uma vez.');
  };
  return (
    <form className="panel" onSubmit={invite}>
      <p><strong>Primeiro acesso de {person.name}</strong></p>
      <p className="muted">{guest ? 'Conta de teste: conversa só com você e não vê nada de vocês dois. ' : ''}Gere um código {guest ? 'para o telefone abaixo' : `e entregue só para ${person.name}`}. Na tela de entrada, em “Primeiro acesso”, ele serve para escolher o PIN.</p>
      <PhoneInput label={`Telefone de ${person.name}, com DDD`} value={phone} onChange={(v) => { setPhone(v); setCode(''); }} />
      <button className="btn ghost">{code ? 'Gerar outro código' : 'Gerar código'}</button>
      {code && <p className="code">{code}</p>}
    </form>
  );
}
