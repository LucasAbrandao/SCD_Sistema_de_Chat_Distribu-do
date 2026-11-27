import type { User } from '@scd/contracts';
import type { createChat, ChatState } from './controller';
import { GroupForm } from './GroupForm';
import { UserSearch } from './UserSearch';

type Props = {
  user: User;
  state: ChatState;
  connection: string;
  actions: Pick<
    ReturnType<typeof createChat>,
    | 'openGroup'
    | 'cancelGroup'
    | 'setGroupName'
    | 'removeGroupMember'
    | 'search'
    | 'addGroupMember'
    | 'create'
    | 'createGroup'
    | 'sync'
  >;
  choose: (id: string | null) => void;
  logout: () => void;
  query: string;
  setQuery: (query: string) => void;
};
export function ConversationList({
  user,
  state,
  connection,
  actions,
  choose,
  logout,
  query,
  setQuery,
}: Props) {
  return (
    <aside className={`chat-list ${state.selected ? 'mobile-hidden' : ''}`}>
      <div className="chat-top">
        <div>
          <p className="eyebrow">SEU ESPAÇO</p>
          <h2>Olá, {user.username}</h2>
        </div>
        <button className="secondary compact" onClick={() => logout()}>
          Sair da conta
        </button>
      </div>
      <p className="connection" role="status">
        ● {connection}
      </p>
      <button
        className="secondary"
        onClick={() => {
          setQuery('');
          if (state.groupOpen) actions.cancelGroup();
          else actions.openGroup();
        }}
      >
        {state.groupOpen ? 'Cancelar grupo' : 'Criar grupo'}
      </button>
      <GroupForm state={state} actions={actions} />
      <UserSearch state={state} query={query} setQuery={setQuery} actions={actions} />
      {state.groupOpen && (
        <>
          <button disabled={state.groupBusy} onClick={() => void actions.createGroup()}>
            {state.groupPending ? 'Criando…' : 'Criar grupo'}
          </button>
          {state.groupError && (
            <p className="notice" role="alert">
              {state.groupError}
            </p>
          )}
        </>
      )}
      {state.namesError && (
        <p className="notice">Nomes indisponíveis. Tentando novamente na próxima atualização.</p>
      )}
      <h3>Conversas</h3>
      {state.listError && (
        <p className="notice">
          {state.listError}{' '}
          <button className="link" onClick={() => actions.sync()}>
            Tentar novamente
          </button>
        </p>
      )}
      {state.listLoading && (
        <p className="muted" role="status">
          Carregando conversas…
        </p>
      )}
      {!state.listLoading && !state.listError && !state.conversations.length && (
        <p className="muted">Nenhuma conversa ainda. Busque alguém para começar.</p>
      )}
      {state.conversations.map((c) => (
        <button
          className={`person ${c.id === state.selected ? 'selected' : ''}`}
          key={c.id}
          onClick={() => choose(c.id)}
        >
          {c.type === 'group'
            ? c.name
            : c.participantIds
                .filter((id) => id !== user.id)
                .map((id) => state.users[id] || id)
                .join(', ')}{' '}
          <span>{c.type === 'group' ? 'Grupo' : 'Privada'} →</span>
        </button>
      ))}
    </aside>
  );
}
