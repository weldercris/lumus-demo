import { useState } from 'react';
import { supabase } from '../lib/api.js';
import { ICONS } from '../components/icons.js';
import PinForm, { PhoneInput, PinInput } from '../components/PinFields.jsx';
import { enterWithPin, firstAccess, fullPhone, maskPhone, rememberPhone, savedPhone } from '../lib/pin.js';

const TEXT = {
  mfa: 'Digite o código do seu app autenticador.',
  pin: 'A vida de vocês dois em um só lugar. Acesso apenas por convite.',
  first: 'Peça o código à outra pessoa: ela gera em Ajustes. Depois escolha o seu PIN.',
};

function Frame({ text, children }) {
  return (
    <div className="login">
      <div>
        <ICONS.marca aria-hidden size={72} />
        <h1>Lumus</h1>
        <p>{text}</p>
        {children}
      </div>
    </div>
  );
}

// Quem já está dentro e ainda não tem PIN cadastra agora. Sem botão de sair: sem PIN não haveria como voltar
export const CreatePin = ({ onDone }) => (
  <Frame text="A entrada agora é por telefone e PIN. Cadastre os seus para continuar.">
    <PinForm action="Salvar e continuar" onDone={onDone} />
  </Frame>
);

export default function Login({ mfa, onDone }) {
  const [known, setKnown] = useState(savedPhone);
  const [phone, setPhone] = useState(maskPhone(known));
  const [first, setFirst] = useState(false);
  const [pin, setPin] = useState('');
  const [again, setAgain] = useState('');
  const [code, setCode] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault();
    if (first && pin !== again) return setMsg('Os dois PINs não são iguais.');
    setBusy(true); setMsg('');
    try {
      if (mfa) {
        const { data, error } = await supabase.auth.mfa.listFactors();
        if (error) throw error;
        const res = await supabase.auth.mfa.challengeAndVerify({ factorId: data.totp[0].id, code: code.trim() });
        if (res.error) throw res.error;
        await onDone();
      } else if (first) await firstAccess(fullPhone(phone), code, pin);
      else await enterWithPin(fullPhone(phone), pin);
      setCode(''); // a tela do segundo fator reaproveita este campo
    } catch (err) { setMsg(err.message); if (!first) setPin(''); }
    setBusy(false);
  }
  const swap = (toFirst) => { setFirst(toFirst); setMsg(''); setPin(''); setAgain(''); setCode(''); };
  const otherPhone = () => { rememberPhone(''); setKnown(''); setPhone(''); setMsg(''); };

  return (
    <Frame text={TEXT[mfa ? 'mfa' : first ? 'first' : 'pin']}>
      <form onSubmit={submit}>
        {!mfa && (known && !first
          ? <p><strong>{phone}</strong> <button type="button" className="link" onClick={otherPhone}>Trocar</button></p>
          : <PhoneInput value={phone} onChange={setPhone} />)}
        {(mfa || first) && (
          <label>
            <span>{mfa ? 'Código' : 'Código de primeiro acesso'}</span>
            <input key={mfa ? 'mfa' : 'first'} inputMode={mfa ? 'numeric' : 'text'} autoComplete="one-time-code" autoCapitalize="characters" required value={code} onChange={(e) => setCode(e.target.value)} />
          </label>
        )}
        {!mfa && <PinInput label={first ? 'Escolha um PIN de 4 números' : 'PIN'} fresh={first} value={pin} onChange={setPin} />}
        {!mfa && first && <PinInput label="Repita o PIN" fresh value={again} onChange={setAgain} />}
        {msg && <p role="alert">{msg}</p>}
        <button className="btn lime" disabled={busy}>Entrar</button>
        {!mfa && <button type="button" className="link" onClick={() => swap(!first)}>{first ? 'Já tenho PIN' : 'Primeiro acesso'}</button>}
        {mfa && <button type="button" className="link" onClick={() => supabase.auth.signOut()}>Sair</button>}
      </form>
    </Frame>
  );
}
