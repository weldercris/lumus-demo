import { useState } from 'react';
import { supabase } from '../lib/api.js';
import { ICONS } from '../components/icons.js';
import PinForm, { PhoneInput, PinInput } from '../components/PinFields.jsx';
import { askAccess, enterWithPin, firstAccess, fullPhone, maskPhone, rememberPhone, savedPhone } from '../lib/pin.js';

const TEXT = {
  mfa: 'Digite o código do seu app autenticador.',
  pin: 'Sua vida em um só lugar, só sua ou a dois.',
  first: 'Digite o telefone do convite e o código que você recebeu. Depois escolha o seu PIN.',
  ask: 'O acesso é liberado por quem administra o Lumus. Deixe seu nome e telefone para pedir.',
  asked: 'Pedido enviado. Se for aprovado, você recebe um código para entrar em Primeiro acesso.',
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
  const [mode, setMode] = useState('pin'); // pin | first | ask | asked
  const [name, setName] = useState('');
  const first = mode === 'first';
  const ask = mode === 'ask';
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
      } else if (ask) { await askAccess(fullPhone(phone), name.trim()); setMode('asked'); }
      else if (first) await firstAccess(fullPhone(phone), code, pin);
      else await enterWithPin(fullPhone(phone), pin);
      setCode(''); // a tela do segundo fator reaproveita este campo
    } catch (err) { setMsg(err.message); if (!first) setPin(''); }
    setBusy(false);
  }
  const swap = (to) => { setMode(to); setMsg(''); setPin(''); setAgain(''); setCode(''); };
  const otherPhone = () => { rememberPhone(''); setKnown(''); setPhone(''); setMsg(''); };

  if (!mfa && mode === 'asked') return <Frame text={TEXT.asked}><button type="button" className="btn lime" onClick={() => swap('first')}>Já tenho o código</button><button type="button" className="link" onClick={() => swap('pin')}>Voltar</button></Frame>;
  return (
    <Frame text={TEXT[mfa ? 'mfa' : mode]}>
      <form onSubmit={submit}>
        {!mfa && ask && <label><span>Seu nome</span><input type="text" autoComplete="name" required maxLength={40} value={name} onChange={(e) => setName(e.target.value)} /></label>}
        {!mfa && (known && mode === 'pin'
          ? <p><strong>{phone}</strong> <button type="button" className="link" onClick={otherPhone}>Trocar</button></p>
          : <PhoneInput value={phone} onChange={setPhone} />)}
        {(mfa || first) && (
          <label>
            <span>{mfa ? 'Código' : 'Código de primeiro acesso'}</span>
            <input key={mfa ? 'mfa' : 'first'} inputMode={mfa ? 'numeric' : 'text'} autoComplete="one-time-code" autoCapitalize="characters" required value={code} onChange={(e) => setCode(e.target.value)} />
          </label>
        )}
        {!mfa && !ask && <PinInput label={first ? 'Escolha um PIN de 4 números' : 'PIN'} fresh={first} value={pin} onChange={setPin} />}
        {!mfa && first && <PinInput label="Repita o PIN" fresh value={again} onChange={setAgain} />}
        {msg && <p role="alert">{msg}</p>}
        <button className="btn lime" disabled={busy}>{ask && !mfa ? 'Pedir acesso' : 'Entrar'}</button>
        {!mfa && mode !== 'pin' && <button type="button" className="link" onClick={() => swap('pin')}>Já tenho PIN</button>}
        {!mfa && !first && <button type="button" className="link" onClick={() => swap('first')}>Primeiro acesso, com código</button>}
        {!mfa && !ask && <button type="button" className="link" onClick={() => swap('ask')}>Pedir acesso</button>}
        {mfa && <button type="button" className="link" onClick={() => supabase.auth.signOut()}>Sair</button>}
      </form>
    </Frame>
  );
}
