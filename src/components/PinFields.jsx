import { useState } from 'react';
import { fullPhone, maskPhone, savePin } from '../lib/pin.js';

export function PhoneInput({ label = 'Telefone, com DDD', value, onChange }) {
  return (
    <label>
      <span>{label}</span>
      <input type="tel" inputMode="tel" autoComplete="username" placeholder="(11) 91234-5678" required minLength={14} title="Telefone com DDD"
        value={value} onChange={(e) => onChange(maskPhone(e.target.value))} />
    </label>
  );
}

export function PinInput({ label = 'PIN', fresh = false, required = true, value, onChange, ...rest }) {
  return (
    <label>
      <span>{label}</span>
      <input type="password" inputMode="numeric" autoComplete={fresh ? 'new-password' : 'current-password'} pattern="[0-9]{4}" maxLength={4} title="4 números" required={required}
        value={value} onChange={(e) => onChange(e.target.value.replace(/\D/g, ''))} {...rest} />
    </label>
  );
}

// Cadastrar ou trocar telefone e PIN. Com "phone" já existe um PIN, e o atual é exigido
export default function PinForm({ phone: saved, action = 'Salvar', onDone }) {
  const [phone, setPhone] = useState(maskPhone(saved || ''));
  const [current, setCurrent] = useState('');
  const [pin, setPin] = useState('');
  const [again, setAgain] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault();
    if (pin !== again) return setMsg('Os dois PINs não são iguais.');
    setBusy(true); setMsg('');
    try {
      await savePin({ phone: fullPhone(phone), pin, current });
      setCurrent(''); setPin(''); setAgain('');
      await onDone();
    } catch (err) { setMsg(err.message); }
    setBusy(false);
  }

  return (
    <form className="pin-form" onSubmit={submit}>
      <PhoneInput value={phone} onChange={setPhone} />
      {saved && <PinInput label="PIN atual" value={current} onChange={setCurrent} />}
      <PinInput label={saved ? 'PIN novo (vazio mantém o atual)' : 'PIN de 4 números'} fresh required={!saved} value={pin} onChange={setPin} />
      <PinInput label="Repita o PIN" fresh required={!saved || Boolean(pin)} value={again} onChange={setAgain} />
      {msg && <p role="alert">{msg}</p>}
      <button className="btn lime" disabled={busy}>{action}</button>
    </form>
  );
}
