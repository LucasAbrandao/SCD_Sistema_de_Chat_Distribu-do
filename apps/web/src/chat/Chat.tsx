import React from 'react';
import type { User } from '@scd/contracts';
import type { createSession } from '../session';
import { createChat, type ChatState } from './controller';

export function Chat({ user, session, connection }: { user: User; session: ReturnType<typeof createSession>; connection: string }) {
  const [state, setState] = React.useState<ChatState | null>(null);
  const [draft, setDraft] = React.useState('');
  const [query, setQuery] = React.useState('');
  const [error, setError] = React.useState('');
  const control = React.useRef<ReturnType<typeof createChat> | null>(null);
  React.useEffect(() => { const c = createChat(session, user, setState); control.current = c; return () => { c.dispose(); control.current = null; }; }, [session, user]);
  if (!state) return <p>Carregando conversas…</p>;
  const selected = state.conversations.find(c => c.id === state.selected);
  const title = selected?.participantIds.filter(id => id !== user.id).map(id => state.users[id] || id).join(', ') || 'Conversa';
  const choose = (id: string | null) => { setDraft(''); setError(''); control.current?.select(id); };
  return <section className="chat" aria-label="Chat privado">
    <aside className={`chat-list ${state.selected ? 'mobile-hidden' : ''}`}>
      <div className="chat-top"><div><p className="eyebrow">SEU ESPAÇO</p><h2>Olá, {user.username}</h2></div><button className="secondary compact" onClick={() => session.logout()}>Sair da conta</button></div>
      <p className="connection" role="status">● {connection}</p>
      <form onSubmit={e => { e.preventDefault(); void control.current?.search(query); }}><label htmlFor="search">Nova conversa: buscar usuário</label><div className="search-row"><input id="search" value={query} maxLength={32} pattern="[a-z0-9_]*" onChange={e => setQuery(e.target.value)} placeholder="Nome de usuário"/><button className="compact" type="submit">Buscar</button></div></form>
      {state.searchLoading && <p className="muted" role="status">Buscando usuários…</p>}
      {state.searched && !state.searchLoading && !state.searchError && !state.results.length && <p className="muted">Nenhum usuário encontrado.</p>}
      {state.searchError && <p className="notice" role="alert">{state.searchError}</p>}
      {state.results.map(u => <button className="person" key={u.id} onClick={() => void control.current?.create(u)}>{u.username} <span>Conversar →</span></button>)}
      {state.namesError && <p className="notice">Nomes indisponíveis. Tentando novamente na próxima atualização.</p>}
      <h3>Conversas</h3>{state.listError && <p className="notice">{state.listError} <button className="link" onClick={() => control.current?.sync()}>Tentar novamente</button></p>}
      {state.listLoading && <p className="muted" role="status">Carregando conversas…</p>}
      {!state.listLoading && !state.listError && !state.conversations.length && <p className="muted">Nenhuma conversa ainda. Busque alguém para começar.</p>}
      {state.conversations.map(c => <button className={`person ${c.id === state.selected ? 'selected' : ''}`} key={c.id} onClick={() => choose(c.id)}>{c.participantIds.filter(id => id !== user.id).map(id => state.users[id] || id).join(', ')} <span>→</span></button>)}
    </aside>
    <section className={`chat-room ${!state.selected ? 'mobile-hidden' : ''}`} aria-label="Mensagens">
      {state.selected ? <><div className="room-heading"><button className="secondary compact back" onClick={() => choose(null)}>← Conversas</button><h2>{title}</h2><p className="room-connection">● {connection}</p></div>
        <div className="messages" aria-live="polite">{state.loading && <p className="muted">Carregando histórico…</p>}{state.historyError && <p className="notice">{state.historyError} <button className="link" onClick={() => control.current?.sync()}>Tentar novamente</button></p>}{!state.loading && !state.messages.length && <p className="muted">Ainda não há mensagens.</p>}
        {state.messages.map(m => <article className={`message ${m.senderId === user.id ? 'mine' : ''}`} key={m.id}><div className="message-meta"><strong>{state.users[m.senderId] || m.senderId}</strong><time dateTime={m.createdAt} title={new Date(m.createdAt).toLocaleString()}>{new Date(m.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</time></div><p>{m.content}</p><small>Persistida</small></article>)}
        {state.attempts.filter(a => a.conversationId === state.selected && a.state !== 'persisted').map(a => <article className="message mine" key={a.clientMessageId}><div className="message-meta"><strong>{user.username}</strong></div><p>{a.content}</p><small>{a.state === 'pending' ? 'Enviando…' : a.error || 'Erro no envio'}</small>{a.state !== 'pending' && <button className="link" onClick={() => control.current?.retry(a.clientMessageId)}>Tentar novamente</button>}</article>)}</div>
        <form className="composer" onSubmit={e => { e.preventDefault(); if (control.current?.send(draft)) { setDraft(''); setError(''); } else setError('Digite uma mensagem válida de até 4000 caracteres.'); }}><label htmlFor="message">Mensagem</label><textarea id="message" value={draft} onChange={e => setDraft(e.target.value)} rows={2} placeholder="Escreva sua mensagem"/>{error && <p className="notice" role="alert">{error}</p>}<button type="submit" disabled={!draft || connection !== 'Conexão autenticada'}>Enviar</button></form></> : <div className="empty"><span aria-hidden="true">◇</span><h3>Suas conversas</h3><p>Escolha uma conversa ou busque um usuário para começar.</p></div>}
    </section>
  </section>;
}
