import type { createChat } from './controller';
type Props = {
  connection: string;
  draft: string;
  setDraft: (draft: string) => void;
  error: string;
  setError: (error: string) => void;
  actions: Pick<ReturnType<typeof createChat>, 'send'>;
};
export function MessageComposer({ connection, draft, setDraft, error, setError, actions }: Props) {
  return (
    <form
      className="composer"
      onSubmit={(e) => {
        e.preventDefault();
        if (actions.send(draft)) {
          setDraft('');
          setError('');
        } else setError('Digite uma mensagem válida de até 4000 caracteres.');
      }}
    >
      <label htmlFor="message">Mensagem</label>
      <textarea
        id="message"
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        rows={2}
        placeholder="Escreva sua mensagem"
      />
      {error && (
        <p className="notice" role="alert">
          {error}
        </p>
      )}
      <button type="submit" disabled={!draft || connection !== 'Conexão autenticada'}>
        Enviar
      </button>
    </form>
  );
}
