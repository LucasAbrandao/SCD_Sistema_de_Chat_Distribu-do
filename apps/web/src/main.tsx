import React from 'react';
import { createRoot } from 'react-dom/client';
import { createSession, type SessionState } from './session';
import './style.css';
import { Chat } from './chat/Chat';
function App() {
  const [session, setSession] = React.useState<SessionState>({
    user: null,
    pending: false,
    notice: '',
    connection: '',
  });
  const [username, setUsername] = React.useState('');
  const [password, setPassword] = React.useState('');
  const [health, setHealth] = React.useState('Verificando serviços…');
  const controller = React.useMemo(() => createSession(setSession), []);
  const heading = React.useRef<HTMLHeadingElement>(null);
  React.useEffect(() => {
    const check = () => controller.checkExpiry();
    window.addEventListener('focus', check);
    document.addEventListener('visibilitychange', check);
    return () => {
      controller.dispose();
      window.removeEventListener('focus', check);
      document.removeEventListener('visibilitychange', check);
    };
  }, [controller]);
  React.useEffect(() => {
    heading.current?.focus();
  }, [session.user]);
  React.useEffect(() => {
    const abort = new AbortController();
    void Promise.all(
      ['/api/auth/health', '/api/chat/health'].map(async (url) => {
        if (!(await fetch(url, { signal: abort.signal })).ok) throw new Error();
      }),
    ).then(
      () => setHealth('Serviços disponíveis'),
      () => {
        if (!abort.signal.aborted) setHealth('Serviços indisponíveis');
      },
    );
    return () => abort.abort();
  }, []);
  return (
    <main className="shell">
      <header>
        <a className="brand" href="/" aria-label="Chat distribuído, início">
          <span className="brand-icon" aria-hidden="true">
            ◈
          </span>{' '}
          SCD<span className="brand-sub">CHAT DISTRIBUÍDO</span>
        </a>
        <span className="health" role="status">
          {health}
        </span>
      </header>
      {session.user ? (
        <Chat user={session.user} session={controller} connection={session.connection} />
      ) : (
        <div className="layout">
          <section className="intro">
            <p className="eyebrow">SISTEMAS DISTRIBUÍDOS · CEFET-MG</p>
            <h1>
              Um ponto de
              <br />
              encontro.
              <br /> <span>Múltiplas conexões.</span>
            </h1>
            <p className="lead">
              Seu espaço para se conectar.
              <br />
              Entre com sua conta para começar.
            </p>
            <div className="network" aria-hidden="true">
              <i />
              <i />
              <i />
              <i />
              <span>◈</span>
            </div>
            <p className="project-note">Projeto acadêmico · 2026</p>
          </section>
          <section className="card" aria-labelledby="card-title">
            <p className="eyebrow">BEM-VINDO DE VOLTA</p>
            <h2 id="card-title" ref={heading} tabIndex={-1}>
              Entre na sua conta
            </h2>
            <>
              <p className="muted">Use o usuário e a senha fornecidos pela dupla.</p>
              <form
                onSubmit={(event) => {
                  event.preventDefault();
                  const secret = password;
                  setPassword('');
                  void controller.login(username, secret);
                }}
              >
                <label htmlFor="username">Usuário</label>
                <input
                  id="username"
                  name="username"
                  autoComplete="username"
                  autoCapitalize="none"
                  spellCheck={false}
                  required
                  pattern="[a-z0-9_]{3,32}"
                  maxLength={32}
                  value={username}
                  disabled={session.pending}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="seu_usuario"
                />
                <label htmlFor="password">Senha</label>
                <input
                  id="password"
                  name="password"
                  type="password"
                  autoComplete="current-password"
                  required
                  value={password}
                  disabled={session.pending}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Sua senha"
                />
                {session.notice && (
                  <p className="notice" role="alert">
                    {session.notice}
                  </p>
                )}
                <button disabled={session.pending || !username || !password} type="submit">
                  {session.pending ? 'Entrando…' : 'Entrar'}
                  <span aria-hidden="true">→</span>
                </button>
              </form>
            </>
            <p className="session-note">
              Sua sessão fica apenas nesta aba. Atualizar a página exige entrar novamente.
            </p>
          </section>
        </div>
      )}
      <footer>
        Conexões que aproximam. <span>Uma construção em equipe.</span>
      </footer>
    </main>
  );
}
createRoot(document.getElementById('root')!).render(<App />);
