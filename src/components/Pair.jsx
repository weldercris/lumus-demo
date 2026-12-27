import { useState } from 'react';
import { api } from '../lib/api.js';
import { fullPhone, maskPhone } from '../lib/pin.js';
import { fmtDate } from '../lib/scope.js';
import CodeCard from './CodeCard.jsx';
import { useConfirm } from './Confirm.jsx';
import { PhoneInput } from './PinFields.jsx';

export const licenseText = (pin) => (!pin?.licensed ? 'Licença inativa: só consulta' : pin.until ? `Licença até ${fmtDate(pin.until)}` : 'Licença ativa');

// Ajustes: com quem a pessoa divide o espaço, convite e licença
export default function Pair({ pin, partner, run, reload }) {
  const [v, setV] = useState({ name: '', phone: '' });
  const [code, setCode] = useState(null);
  const [confirm, confirmModal] = useConfirm();
  const { offer, invite } = pin;

  const answer = async (ok) => {
    if (ok && !await confirm({ title: `Dividir o espaço com ${offer.name}?`, action: 'Aceitar', text: offer.joining
      ? `Você entra no espaço de ${offer.name}. O que você já tem passa a ser só seu, e suas finanças atuais ficam guardadas, fora da vista, enquanto a dupla existir. O que ${offer.name} já marcou como visível você passa a ver.`
      : `${offer.name} passa a ver suas finanças e tudo o que você marcou como visível ou dos dois. O que é só seu continua só seu.` })) return;
    run(async () => { await api.rpc('answer_pair', { p_ok: ok }); await reload(); }, ok ? 'Aceito. A dupla começa quando os dois aceitarem.' : 'Convite recusado.');
  };
  const send = (e) => {
    e.preventDefault();
    run(async () => {
      const phone = fullPhone(v.phone);
      const out = await api.rpc('invite_partner', { p_phone: phone, p_name: v.name });
      if (out.error) throw new Error(out.error);
      setCode({ code: out.code, name: v.name.trim(), phone });
      await reload();
    }, 'Convite criado.');
  };
  const leave = async () => {
    if (await confirm({ title: `Deixar de dividir com ${partner.name}?`, action: 'Separar', text: `Cada um fica com o que criou e deixa de ver o que é do outro. As finanças feitas juntos ficam ${pin.joined ? `com ${partner.name}` : 'com você'}. Se precisar, baixe antes o backup das áreas.` })) {
      run(async () => { await api.rpc('leave_pair'); await reload(); }, 'Pronto. Cada um está no próprio espaço.');
    }
  };

  return (
    <>
      <p>{licenseText(pin)}.{!pin.licensed && ' Você vê tudo o que é seu, mas não cria nem muda nada. Fale com quem administra o Lumus.'}</p>
      {offer && !partner && (
        <div className="panel">
          <p><strong>{offer.name}</strong> {offer.mine_ok ? 'ainda precisa aceitar dividir o espaço com você.' : 'e você foram convidados a dividir o mesmo espaço no Lumus.'}</p>
          <div className="chips">
            {!offer.mine_ok && <button type="button" className="btn" onClick={() => answer(true)}>Aceitar</button>}
            <button type="button" className="btn ghost" onClick={() => answer(false)}>{offer.mine_ok ? 'Desistir' : 'Recusar'}</button>
          </div>
        </div>
      )}
      {partner && <p>Você divide o espaço com <strong>{partner.name}</strong>. O que cada um marca como só seu, o outro não vê.</p>}
      {partner && <button type="button" className="link danger" onClick={leave}>Deixar de dividir com {partner.name}</button>}
      {!partner && !offer && code && <div className="panel"><CodeCard {...code} /></div>}
      {!partner && !offer && invite && (
        <div className="panel">
          <p>Convite de <strong>{invite.name}</strong>, {maskPhone(invite.phone)}, {new Date(invite.expires_at) > new Date() ? 'esperando o primeiro acesso.' : 'venceu.'} Perdeu o código? Cancele e convide de novo.</p>
          <button type="button" className="btn ghost" onClick={() => run(async () => { await api.rpc('cancel_invite'); setCode(null); await reload(); }, 'Convite cancelado.')}>Cancelar convite</button>
        </div>
      )}
      {!partner && !offer && !invite && (pin.can_invite && pin.licensed ? (
        <form className="panel" data-guide="dupla-convidar" onSubmit={send}>
          <p><strong>Convidar alguém para dividir com você</strong></p>
          <p className="muted">A pessoa passa a ver suas finanças e tudo o que você marcou como visível ou dos dois. O que é só seu continua só seu.</p>
          <label><span>Nome</span><input type="text" required maxLength={40} value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} /></label>
          <PhoneInput label="Telefone, com DDD" value={v.phone} onChange={(phone) => setV({ ...v, phone })} />
          <button className="btn">Criar convite</button>
        </form>
      ) : <p className="muted">Você usa o Lumus só. Para convidar alguém, peça a vaga a quem administra.</p>)}
      {confirmModal}
    </>
  );
}
