import { toUSVString } from 'node:util';
import { RegistrationError } from './errors.js';
import { UUID } from '@scd/security';
export function validateRegistration(input: unknown): { username: string; password: string } {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw invalid();
  const values = input as Record<string, unknown>;
  if (
    Object.keys(values).length !== 2 ||
    typeof values.username !== 'string' ||
    values.username.length < 3 ||
    values.username.length > 32 ||
    /[^a-z0-9_]/.test(values.username) ||
    typeof values.password !== 'string' ||
    toUSVString(values.password) !== values.password ||
    [...values.password].length < 12 ||
    [...values.password].length > 128
  )
    throw invalid();
  return { username: values.username, password: values.password };
}
const invalid = () => new RegistrationError('VALIDATION_ERROR', 'Username ou senha inválidos.');
const invalidUsers = () =>
  new RegistrationError('VALIDATION_ERROR', 'Parâmetros de usuários inválidos.');
export function parseUserSearch(url: string) {
  const params = new URL(url, 'http://auth.local').searchParams;
  for (const key of params.keys())
    if (!['q', 'limit', 'after'].includes(key) || params.getAll(key).length !== 1)
      throw invalidUsers();
  const q = params.get('q') ?? '';
  const limit = params.get('limit') ?? '20';
  const after = params.get('after');
  // '%' cannot occur in a username; rejecting it preserves literal prefix semantics.
  if (
    q.length > 32 ||
    /[^a-z0-9_]/.test(q) ||
    !/^(?:[1-9]|[1-9][0-9]|100)$/.test(limit) ||
    (after !== null && !UUID.test(after))
  )
    throw invalidUsers();
  return { q, limit: Number(limit), after };
}
export function parseUserIds(input: unknown): string[] {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw invalidUsers();
  const object = input as Record<string, unknown>;
  if (
    Object.keys(object).length !== 1 ||
    !Array.isArray(object.ids) ||
    object.ids.length < 1 ||
    object.ids.length > 100 ||
    object.ids.some((id) => typeof id !== 'string' || !UUID.test(id))
  )
    throw invalidUsers();
  const ids = (object.ids as string[]).map((id) => id.toLowerCase());
  if (new Set(ids).size !== ids.length) throw invalidUsers();
  return ids;
}
