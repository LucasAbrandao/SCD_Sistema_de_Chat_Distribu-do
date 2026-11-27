import type { createChat, ChatState } from './controller';
type Props = {
  state: Pick<ChatState, 'groupOpen' | 'groupName' | 'groupPending' | 'groupMembers'>;
  actions: Pick<ReturnType<typeof createChat>, 'setGroupName' | 'removeGroupMember'>;
};
export function GroupForm({ state, actions }: Props) {
  return (
    <>
      {state.groupOpen && (
        <div className="group-form">
          <label htmlFor="group-name">Nome do grupo</label>
          <input
            id="group-name"
            value={state.groupName}
            disabled={state.groupPending}
            onChange={(e) => actions.setGroupName(e.target.value)}
          />
          <p className="muted">Participantes: você e {state.groupMembers.length} selecionado(s)</p>
          {state.groupMembers.map((u) => (
            <button
              className="person"
              disabled={state.groupPending}
              key={u.id}
              onClick={() => actions.removeGroupMember(u.id)}
            >
              {u.username}
              <span>Remover</span>
            </button>
          ))}
        </div>
      )}
    </>
  );
}
