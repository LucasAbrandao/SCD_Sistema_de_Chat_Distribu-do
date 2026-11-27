import type { createChat, ChatState } from './controller';
type Props = {
  state: Pick<
    ChatState,
    | 'groupOpen'
    | 'groupPending'
    | 'searchLoading'
    | 'searched'
    | 'searchError'
    | 'results'
    | 'groupMembers'
  >;
  query: string;
  setQuery: (query: string) => void;
  actions: Pick<ReturnType<typeof createChat>, 'search' | 'addGroupMember' | 'create'>;
};
export function UserSearch({ state, query, setQuery, actions }: Props) {
  return (
    <>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void actions.search(query);
        }}
      >
        <label htmlFor="search">
          {state.groupOpen ? 'Buscar participantes' : 'Nova conversa: buscar usuário'}
        </label>
        <div className="search-row">
          <input
            id="search"
            value={query}
            maxLength={32}
            pattern="[a-z0-9_]*"
            disabled={state.groupPending}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Nome de usuário"
          />
          <button className="compact" type="submit" disabled={state.groupPending}>
            Buscar
          </button>
        </div>
      </form>
      {state.searchLoading && (
        <p className="muted" role="status">
          Buscando usuários…
        </p>
      )}
      {state.searched && !state.searchLoading && !state.searchError && !state.results.length && (
        <p className="muted">Nenhum usuário encontrado.</p>
      )}
      {state.searchError && (
        <p className="notice" role="alert">
          {state.searchError}
        </p>
      )}
      {state.results.map((u) => (
        <button
          className="person"
          key={u.id}
          disabled={
            state.groupPending || (state.groupOpen && state.groupMembers.some((m) => m.id === u.id))
          }
          onClick={() => (state.groupOpen ? actions.addGroupMember(u) : void actions.create(u))}
        >
          {u.username} <span>{state.groupOpen ? 'Adicionar' : 'Conversar →'}</span>
        </button>
      ))}
    </>
  );
}
