import React from 'react';
import type { User } from '@scd/contracts';
import type { createSession } from '../session';
import { createChat, type ChatState } from './controller';
import { ConversationList } from './ConversationList';
import { ChatRoom } from './ChatRoom';

export function Chat({
  user,
  session,
  connection,
}: {
  user: User;
  session: ReturnType<typeof createSession>;
  connection: string;
}) {
  const [state, setState] = React.useState<ChatState | null>(null);
  const [draft, setDraft] = React.useState('');
  const [query, setQuery] = React.useState('');
  const [error, setError] = React.useState('');
  const control = React.useRef<ReturnType<typeof createChat> | null>(null);
  React.useEffect(() => {
    const c = createChat(session, user, setState);
    control.current = c;
    return () => {
      c.dispose();
      control.current = null;
    };
  }, [session, user]);
  if (!state || !control.current) return <p>Carregando conversas…</p>;
  const choose = (id: string | null) => {
    setDraft('');
    setError('');
    control.current?.select(id);
  };
  return (
    <section className="chat" aria-label="Chat">
      <ConversationList
        user={user}
        state={state}
        connection={connection}
        actions={control.current}
        choose={choose}
        logout={session.logout}
        query={query}
        setQuery={setQuery}
      />
      <ChatRoom
        user={user}
        state={state}
        connection={connection}
        actions={control.current}
        choose={choose}
        draft={draft}
        setDraft={setDraft}
        error={error}
        setError={setError}
      />
    </section>
  );
}
