import { Suspense, lazy, useCallback, useEffect, useState } from 'react';
import { Navigate, Route, Routes, useLocation, useParams } from 'react-router-dom';
import { api, configured, isDemo, supabase } from './lib/api.js';
import DemoWelcome from './components/DemoWelcome.jsx';
import { demoUser } from './lib/demo.js';
import { withPhotos } from './lib/photo.js';
import { Session } from './session.js';
import Layout from './components/Layout.jsx';
import Login, { CreatePin } from './pages/Login.jsx';
import Hoje from './pages/Hoje.jsx';
import Areas from './pages/Areas.jsx';
import Area from './pages/Area.jsx';
import Agenda from './pages/Agenda.jsx';
import Tour from './pages/Tour.jsx';
import Relogio from './pages/Relogio.jsx';
import Ringing from './components/Ringing.jsx';
import { ClockProvider } from './lib/clock.js';
import Automacoes from './pages/Automacoes.jsx';
import Avisos from './pages/Avisos.jsx';
import Ajustes from './pages/Ajustes.jsx';
import Autorizar from './pages/Autorizar.jsx';
import Mensagens from './pages/Mensagens.jsx';
import Convidado from './pages/Convidado.jsx';
import { sweepFiles } from './components/Attachments.jsx';
import PushPrompt from './components/PushPrompt.jsx';
import { ChatContext, useChatState } from './lib/chat.js';
import { LocationContext, useLocationState } from './lib/location.js';
import Novidades from './pages/Novidades.jsx';
import { areaHref, buildAreas } from './lib/areas.js';
import { readPrefs } from './lib/scope.js';
import Resumo from './pages/Resumo.jsx';
import Usuarios from './pages/Usuarios.jsx';

// Separada do resto por causa do mapa, que é pesado
const Localizacao = lazy(() => import('./pages/Localizacao.jsx'));
// Esta, por causa do leitor de .xlsx
const Financas = lazy(() => import('./pages/Financas.jsx'));

function LocationProvider({ userId, guest, children }) {
  return <LocationContext.Provider value={useLocationState(userId, guest)}>{children}</LocationContext.Provider>;
}
function ChatProvider({ userId, children }) {
  return <ChatContext.Provider value={useChatState(userId)}>{children}</ChatContext.Provider>;
}

// O Escritório virou uma parte de Ajustes; os avisos ainda apontam para /escritorio?agente=...
function ToTasks() {
  return <Navigate to={`/ajustes${useLocation().search}#ia`} replace />;
}

// Sobre nós saiu: o que é dos dois fica na própria área
function ToArea() {
  return <Navigate to={areaHref(useParams().id) + useLocation().search} replace />;
}

export default function App() {
  const [state, setState] = useState({ status: 'loading' });

  const { pathname } = useLocation();

  const load = useCallback(async () => {
    if (isDemo) {
      const prefs = readPrefs((await api.list('preferences'))[0]);
      return setState({ status: 'ok', userId: demoUser(), pin: await api.rpc('pin_status'), people: await withPhotos(await api.list('profiles', ['name', true])), prefs, areas: buildAreas(await api.list('areas', ['created_at', true]), prefs) });
    }
    const { data: { session } } = await supabase.auth.getSession();
    if (!session) return setState({ status: 'login' });
    // Quem ativou o segundo fator precisa confirmar o código antes de ver dados
    const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
    if (aal?.nextLevel === 'aal2' && aal.currentLevel !== 'aal2') return setState({ status: 'mfa' });
    try {
      const people = await withPhotos(await api.list('profiles', ['name', true]));
      const prefs = readPrefs((await api.list('preferences', ['user_id', true]))[0]);
      const areas = buildAreas(await api.list('areas', ['created_at', true]), prefs);
      const member = people.some((p) => p.id === session.user.id);
      // Quem já estava dentro antes do PIN existir cadastra o seu agora
      const pin = member ? await api.rpc('pin_status') : null;
      setState({ prefs, areas, pin, status: !member ? 'denied' : pin.phone ? 'ok' : 'pin', userId: session.user.id, people });
    } catch (e) {
      setState({ status: 'error', message: e.message });
    }
  }, []);

  useEffect(() => {
    if (!configured) return;
    load();
    if (isDemo) return;
    // setTimeout: não chamar o Supabase de dentro do callback de auth
    const { data } = supabase.auth.onAuthStateChange((event) => {
      if (event === 'SIGNED_IN' || event === 'SIGNED_OUT') setTimeout(load, 0);
    });
    return () => data.subscription.unsubscribe();
  }, [load]);

  // Uma vez por abertura: apaga os arquivos de registros que não existem mais
  const member = state.status === 'ok' && !state.people.find((p) => p.id === state.userId)?.guest_of && state.userId;
  useEffect(() => { if (member) sweepFiles().catch(() => {}); }, [member]);

  if (!configured) return <p className="center">Falta configurar o arquivo .env (veja o README).</p>;
  if (state.status === 'loading') return <p className="center">Carregando…</p>;
  if (state.status === 'login' || state.status === 'mfa') return <Login mfa={state.status === 'mfa'} onDone={load} />;
  if (state.status === 'pin') return <CreatePin onDone={load} />;
  const signOut = async () => { if (!isDemo) await supabase.auth.signOut(); };
  if (state.status !== 'ok') {
    return (
      <div className="center">
        <p>{state.status === 'denied' ? 'Esta conta não tem acesso ao Lumus.' : state.message}</p>
        <button className="btn" onClick={signOut}>Sair</button>
      </div>
    );
  }

  const user = state.people.find((p) => p.id === state.userId);
  const session = { user, prefs: state.prefs, areas: state.areas, pin: state.pin, signOut, reload: load };
  // Conta convidada: só a conversa com quem a criou. O banco também não entrega mais nada a ela
  if (user.guest_of) {
    const host = state.people.find((p) => p.id === user.guest_of);
    return (
      <Session.Provider value={{ ...session, partner: host, people: state.people, guests: [] }}>
        <ChatProvider key={user.id} userId={user.id}>
          <LocationProvider userId={user.id} guest>
          <Layout>
            <Routes>
              <Route path="/mensagens" element={<Mensagens />} />
              <Route path="/ajustes" element={<Convidado />} />
              <Route path="/tour" element={<Tour />} />
              <Route path="*" element={<Navigate to="/mensagens" replace />} />
            </Routes>
          </Layout>
          </LocationProvider>
        </ChatProvider>
        <PushPrompt />
      </Session.Provider>
    );
  }
  if (!isDemo && pathname === '/oauth/consent') return <Autorizar user={user} areas={state.areas} signOut={signOut} />;
  const people = state.people.filter((p) => !p.guest_of);
  const guests = state.people.filter((p) => p.guest_of === user.id);
  const partner = people.find((p) => p.id !== user.id);
  return (
    <Session.Provider value={{ ...session, partner, people, guests }}>
      <ChatProvider key={user.id} userId={user.id}>
      <LocationProvider userId={user.id}>
      <ClockProvider userId={user.id}>
      <Layout>
        <Routes>
          <Route path="/" element={<>{isDemo && <DemoWelcome />}<Hoje /></>} />
          <Route path="/areas" element={<Areas />} />
          <Route path="/area/:id" element={<Area />} />
          <Route path="/casa" element={<Area fixed="casa" />} />
          <Route path="/nos" element={<Navigate to="/areas" replace />} />
          <Route path="/nos/:id" element={<ToArea />} />
          <Route path="/mensagens" element={<Mensagens />} />
          <Route path="/localizacao" element={<Suspense fallback={<p className="muted">Carregando…</p>}><Localizacao /></Suspense>} />
          <Route path="/area/financas/*" element={<Suspense fallback={<p className="muted">Carregando…</p>}><Financas /></Suspense>} />
          <Route path="/financas/importar" element={<Navigate to="/area/financas/planilha" replace />} />
          <Route path="/relogio" element={<Relogio />} />
          <Route path="/automacoes" element={<Automacoes />} />
          <Route path="/agenda" element={<Agenda />} />
          <Route path="/escritorio" element={<ToTasks />} />
          <Route path="/avisos" element={<Avisos />} />
          <Route path="/ajustes" element={<Ajustes />} />
          <Route path="/tour" element={<Tour />} />
          <Route path="/novidades" element={<Novidades />} />
          <Route path="/usuarios" element={<Usuarios />} />
          <Route path="/resumo" element={<Resumo />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Layout>
      <Ringing />
      </ClockProvider>
      </LocationProvider>
      </ChatProvider>
      <PushPrompt />
    </Session.Provider>
  );
}
