import { useEffect, useState } from 'react';
import { Compass } from 'lucide-react';
import { Link, useLocation } from 'react-router-dom';
import { api, isDemo, supabase } from '../lib/api.js';
import DemoPeople from '../components/DemoPeople.jsx';
import Appearance, { THEMES } from '../components/Appearance.jsx';
import Access from '../components/Access.jsx';
import Avatar from '../components/Avatar.jsx';
import Pair, { licenseText } from '../components/Pair.jsx';
import PhotoField from '../components/PhotoField.jsx';
import Assistants from '../components/Assistants.jsx';
import ChatCleanup from '../components/ChatCleanup.jsx';
import Fold from '../components/Fold.jsx';
import { disablePush, enablePush } from '../lib/push.js';
import { shownAreas } from '../lib/areas.js';
import { defaultVisibility } from '../lib/scope.js';
import { appTheme, useTheme } from '../lib/theme.js';
import { useSession } from '../session.js';

export default function Ajustes() {
  const { user, partner, guests, prefs: screen, areas, pin, signOut, reload } = useSession();
  const [start] = useState(useLocation().hash.slice(1)); // /ajustes#ia abre direto na seção
  const [name, setName] = useState(user.name);
  const [prefs, setPrefs] = useState({ push: true, telegram: true });
  const [linked, setLinked] = useState(false);
  const [code, setCode] = useState('');
  const [totp, setTotp] = useState(null);
  const [mfaOn, setMfaOn] = useState(false);
  const [token, setToken] = useState('');
  const theme = useTheme(appTheme);
  const [msg, setMsg] = useState('');
  const [waiting, setWaiting] = useState(0); // tarefas dos assistentes que esperam a pessoa

  useEffect(() => {
    api.list('preferences', ['user_id', true]).then((r) => r[0] && setPrefs({ push: r[0].push, telegram: r[0].telegram })).catch(() => {});
    api.list('telegram_links', ['user_id', true]).then((r) => setLinked(Boolean(r[0]?.chat_id))).catch(() => {});
    if (!isDemo) supabase.auth.mfa.listFactors().then(({ data }) => setMfaOn(Boolean(data?.totp.length)));
  }, []);

  useEffect(() => { if (start) document.getElementById(start)?.scrollIntoView(); }, [start]);

  const run = async (fn, ok) => { try { setMsg(''); await fn(); setMsg(ok); } catch (e) { setMsg(e.message); } };
  const toggle = (k) => run(async () => {
    const next = { ...prefs, [k]: !prefs[k] };
    await api.upsert('preferences', { user_id: user.id, ...next });
    setPrefs(next);
  }, 'Preferência salva.');

  // O que sugerir em registros novos
  const saveScreen = (patch) => run(async () => {
    await api.upsert('preferences', { user_id: user.id, area_visibility: screen.visibility, ...patch });
    await reload();
  }, 'Preferência salva.');
  const WHO = { private: 'só eu vejo', shared: `${partner?.name || 'o outro'} pode ver`, couple: 'os dois editam' };
  const on = [prefs.push && 'App', prefs.telegram && linked && 'Telegram'].filter(Boolean).join(' e ');
  const fold = (id) => ({ id, group: 'ajustes', open: start === id });

  const startMfa = () => run(async () => {
    if (isDemo) throw new Error('Indisponível no modo demonstração.');
    // Remove tentativas não confirmadas antes de criar outra
    const { data: factors } = await supabase.auth.mfa.listFactors();
    for (const f of factors.all.filter((x) => x.status === 'unverified')) await supabase.auth.mfa.unenroll({ factorId: f.id });
    const { data, error } = await supabase.auth.mfa.enroll({ factorType: 'totp' });
    if (error) throw error;
    setTotp(data);
  }, 'Escaneie o QR no seu app autenticador.');

  const confirmMfa = () => run(async () => {
    const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId: totp.id, code: token });
    if (error) throw error;
    setTotp(null); setMfaOn(true);
  }, 'Segundo fator ativado.');

  return (
    <>
      <h1>Ajustes e acessos</h1>
      <Link className="btn ghost tour-link" to="/tour"><Compass aria-hidden size={20} /> Fazer o tour do Lumus</Link>
      {msg && <p role="status" className="notice saved">{msg}</p>}

      {isDemo && <DemoPeople />}
      <div className="settings">
      <Fold {...fold('voce')} icon="social" lead={user.photo && <Avatar person={user} size={36} />} title="Você" hint={partner ? `${user.name}, junto com ${partner.name}` : user.name}>
      <PhotoField run={run} />
      <form className="quick" onSubmit={(e) => { e.preventDefault(); run(async () => { await api.update('profiles', user.id, { name }); await reload(); }, 'Nome salvo.'); }}>
        <input aria-label="Seu nome" value={name} required onChange={(e) => setName(e.target.value)} />
        <button className="btn">Salvar</button>
      </form>
      </Fold>
      <Fold {...fold('aparencia')} icon="aparencia" title="Aparência" hint={`Tema: ${THEMES[theme].toLowerCase()}`}><Appearance /></Fold>
      {pin && <Fold {...fold('dupla')} icon="casal" title="Dupla e licença" hint={pin.offer && !partner ? `${pin.offer.name}: convite para dividir` : `${partner ? `Você e ${partner.name}` : 'Só você'} · ${licenseText(pin)}`}><Pair pin={pin} partner={partner} run={run} reload={reload} /></Fold>}
      <Fold {...fold('areas')} icon="areas" title="Quem vê o que você cria" hint="A sugestão de cada área para registros novos">
        <p className="muted">Cada área mostra o que é seu e o que é dos dois. O que é só seu, só você vê. Escolha o que vem marcado nos registros novos; o que já foi criado não muda, e Finanças são sempre dos dois. Para criar, ordenar ou ocultar, vá em <Link to="/areas?gerenciar=1">Gerenciar áreas</Link>.</p>
        <div>
        {shownAreas(areas).filter((a) => a.visibility !== 'private' && a.id !== 'financas').map(({ id, ...a }) => {
          return (
            <Fold key={id} group="ajustes-area" icon={a.icon} title={a.name} hint={WHO[defaultVisibility(screen, id)]}>
              <label><span>Meus registros novos</span>
                <select value={defaultVisibility(screen, id)} onChange={(e) => saveScreen({ area_visibility: { ...screen.visibility, [id]: e.target.value } })}>
                  <option value="private">Só eu vejo</option>
                  <option value="shared">{partner?.name || 'O outro'} pode ver</option>
                  <option value="couple">Os dois veem e editam</option>
                </select>
              </label>
            </Fold>
          );
        })}
        </div>
      </Fold>
      <Fold {...fold('avisos')} icon="avisos" title="Avisos" hint={on ? `Ligados: ${on}` : 'Desligados'}>
      <label className="switch"><span>Notificação do app</span><input type="checkbox" checked={prefs.push} onChange={() => toggle('push')} /></label>
      <button className="btn ghost" data-guide="ativar-avisos" onClick={() => run(enablePush, 'Este aparelho vai receber avisos.')}>Ativar neste aparelho</button>
      <label className="switch"><span>Telegram {linked ? '(vinculado)' : '(não vinculado)'}</span><input type="checkbox" checked={prefs.telegram} onChange={() => toggle('telegram')} /></label>
      <button className="btn ghost" onClick={() => run(async () => setCode(await api.rpc('telegram_code')), 'Envie a mensagem abaixo para o seu bot em até 10 minutos.')}>Vincular Telegram</button>
      {code && <p className="code">/start {code}</p>}
      <button className="btn ghost" onClick={() => run(() => api.rpc('test_notification'), 'Aviso de teste criado. Chega em até 1 minuto.')}>Enviar aviso de teste</button>
      </Fold>
      <Fold {...fold('mensagens')} icon="mensagens" title="Mensagens" hint="Apagar conversas"><ChatCleanup run={run} /></Fold>
      <Fold {...fold('seguranca')} icon="seguranca" title="Entrada e segurança" hint={partner && pin && !pin.partner_ready ? `Falta o primeiro acesso de ${partner.name}` : `Telefone, PIN e segundo fator${mfaOn ? ' (ativo)' : ''}`}>
      <Access pin={pin} partner={partner} guests={guests} run={run} reload={reload} />
      {mfaOn ? <p className="muted">Segundo fator ativo.</p> : <button className="btn ghost" onClick={startMfa}>Ativar segundo fator (app autenticador)</button>}
      {totp && (
        <div className="panel">
          <img style={{ background: '#fff' }} alt="QR code do segundo fator" width="180" height="180" src={totp.totp.qr_code} />
          <p className="code">{totp.totp.secret}</p>
          <div className="quick">
            <input aria-label="Código de 6 dígitos" inputMode="numeric" value={token} onChange={(e) => setToken(e.target.value)} />
            <button className="btn" onClick={confirmMfa}>Confirmar</button>
          </div>
        </div>
      )}
      </Fold>
      <Fold {...fold('ia')} icon="escritorio" title="Assistentes de IA" hint={waiting ? <span className="ai-waiting">{waiting === 1 ? '1 tarefa espera você' : `${waiting} tarefas esperam você`}</span> : 'Tarefas, conexões e permissões'}>
        <Assistants run={run} onWaiting={setWaiting} />
        <p className="muted">Sem conectar nada, você também pode gerar um texto e colar em qualquer IA.</p>
        <Link className="btn ghost" data-guide="ia-resumo" to="/resumo">Gerar resumo</Link>
      </Fold>
      </div>
      {!isDemo && <button className="link danger" onClick={async () => { await disablePush().catch(() => {}); await signOut(); }}>Sair</button>}
    </>
  );
}
