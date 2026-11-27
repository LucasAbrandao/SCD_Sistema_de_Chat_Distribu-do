import type { User } from '@scd/contracts';
import type { createChat, ChatState } from './controller';
import { MessageList } from './MessageList';
import { MessageComposer } from './MessageComposer';

type Props = {
  user: User;
  state: ChatState;
  connection: string;
  actions: Pick<ReturnType<typeof createChat>, 'sync' | 'retry' | 'send'>;
  choose: (id: string | null) => void;
  draft: string;
  setDraft: (draft: string) => void;
  error: string;
  setError: (error: string) => void;
};
export function ChatRoom({
  user,
  state,
  connection,
  actions,
  choose,
  draft,
  setDraft,
  error,
  setError,
}: Props) {
  const selected = state.conversations.find((c) => c.id === state.selected);
  const title =
    selected?.type === 'group'
      ? selected.name
      : selected?.participantIds
          .filter((id) => id !== user.id)
          .map((id) => state.users[id] || id)
          .join(', ') || 'Conversa';
  return (
    <section
      className={`chat-room ${!state.selected ? 'mobile-hidden' : ''}`}
      aria-label="Mensagens"
    >
      {state.selected ? (
        <>
          <div className="room-heading">
            <button className="secondary compact back" onClick={() => choose(null)}>
              ← Conversas
            </button>
            <h2>{title}</h2>
            {selected?.type === 'group' && (
              <p className="members">
                Participantes:{' '}
                {selected.participantIds.map((id) => state.users[id] || id).join(', ')}
              </p>
            )}
            <p className="room-connection">● {connection}</p>
          </div>
          <MessageList user={user} state={state} actions={actions} />
          <MessageComposer
            connection={connection}
            draft={draft}
            setDraft={setDraft}
            error={error}
            setError={setError}
            actions={actions}
          />
        </>
      ) : (
        <div className="empty">
          <span aria-hidden="true">◇</span>
          <h3>Suas conversas</h3>
          <p>Escolha uma conversa ou busque um usuário para começar.</p>
        </div>
      )}
    </section>
  );
}
