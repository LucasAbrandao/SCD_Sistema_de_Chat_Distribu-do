import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { validateRegistration } from '../services/auth/dist/application/validation.js';

export async function provisionUsers(users, baseUrl = 'http://localhost:8080') {
  if (!Array.isArray(users) || users.length === 0)
    throw new Error('Forneça uma lista não vazia de usuários fictícios.');
  const inputs = users.map(validateRegistration);
  if (new Set(inputs.map((user) => user.username)).size !== inputs.length)
    throw new Error('Usernames repetidos no arquivo.');
  const results = [];
  for (const input of inputs) {
    const response = await fetch(new URL('/api/auth/register', baseUrl), {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(input),
      signal: AbortSignal.timeout(10000),
    });
    if (response.status === 201) results.push({ username: input.username, status: 'created' });
    else if (response.status === 409 && (await response.json()).error?.code === 'CONFLICT')
      results.push({
        username: input.username,
        status: 'existing (preserved; supplied password not verified)',
      });
    else
      throw new Error(
        `Provisionamento interrompido (HTTP ${response.status}); contas já criadas são preservadas. Confirme cadastro habilitado e disponibilidade.`,
      );
  }
  return results;
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    if (!process.argv[2]) throw new Error('Uso: npm run provision:users -- /caminho/usuarios.json');
    const users = JSON.parse(await readFile(process.argv[2], 'utf8'));
    for (const result of await provisionUsers(users, process.env.BASE_URL))
      console.log(`${result.username}: ${result.status}`);
  } catch {
    console.error(
      'Provisionamento falhou. Confira arquivo JSON, cadastro habilitado e disponibilidade. Contas existentes não foram alteradas.',
    );
    process.exitCode = 1;
  }
}
