import type { User } from '@scd/contracts';
import type { createChat, ChatState } from './controller';
type Props = {
  user: User;
  state: Pick<
    ChatState,
    'loading' | 'historyError' | 'messages' | 'attempts' | 'selected' | 'users'
  >;
  actions: Pick<ReturnType<typeof createChat>, 'sync' | 'retry'>;
};
export function MessageList({ user, state, actions }: Props) {
  return (
    <div className="messages" aria-live="polite">
      {state.loading && <p className="muted">Carregando histórico…</p>}
      {state.historyError && (
        <p className="notice">
          {state.historyError}{' '}
          <button className="link" onClick={() => actions.sync()}>
            Tentar novamente
          </button>
        </p>
      )}
      {!state.loading && !state.messages.length && <p className="muted">Ainda não há mensagens.</p>}
      {state.messages.map((m) => (
        <article className={`message ${m.senderId === user.id ? 'mine' : ''}`} key={m.id}>
          <div className="message-meta">
            <strong>{state.users[m.senderId] || m.senderId}</strong>
            <time dateTime={m.createdAt} title={new Date(m.createdAt).toLocaleString()}>
              {new Date(m.createdAt).toLocaleTimeString([], {
                hour: '2-digit',
                minute: '2-digit',
              })}
            </time>
          </div>
          <p>{m.content}</p>
          <small>Persistida</small>
        </article>
      ))}
      {state.attempts
        .filter((a) => a.conversationId === state.selected && a.state !== 'persisted')
        .map((a) => (
          <article className="message mine" key={a.clientMessageId}>
            <div className="message-meta">
              <strong>{user.username}</strong>
            </div>
            <p>{a.content}</p>
            <small>{a.state === 'pending' ? 'Enviando…' : a.error || 'Erro no envio'}</small>
            {a.state !== 'pending' && (
              <button className="link" onClick={() => actions.retry(a.clientMessageId)}>
                Tentar novamente
              </button>
            )}
          </article>
        ))}
    </div>
  );
}
