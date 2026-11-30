import type { ResolveUsersResult, User } from '@scd/contracts';
import { uuid } from '../application/validation.js';
import { unavailable } from '../application/errors.js';
export async function resolveUsers(base: string, token: string, ids: string[]) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 2000);
  try {
    const response = await fetch(new URL('/internal/users/resolve', base), {
      method: 'POST',
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
      body: JSON.stringify({ ids }),
      redirect: 'error',
      signal: controller.signal,
    });
    if (response.status !== 200) throw unavailable();
    const body: unknown = await response.json();
    if (!body || typeof body !== 'object' || Array.isArray(body)) throw unavailable();
    const data = body as Record<string, unknown>;
    if (
      Object.keys(data).sort().join(',') !== 'missingIds,users' ||
      !Array.isArray(data.users) ||
      !Array.isArray(data.missingIds)
    )
      throw unavailable();
    const seen: string[] = [];
    const users: User[] = [];
    const missingIds: string[] = [];
    for (const user of data.users) {
      if (
        !user ||
        typeof user !== 'object' ||
        Array.isArray(user) ||
        Object.keys(user).sort().join(',') !== 'id,username' ||
        typeof user.username !== 'string' ||
        !/^[a-z0-9_]{3,32}$/.test(user.username)
      )
        throw unavailable();
      const id = uuid(user.id);
      seen.push(id);
      users.push({ id, username: user.username });
    }
    for (const value of data.missingIds) {
      const id = uuid(value);
      seen.push(id);
      missingIds.push(id);
    }
    if (
      seen.length !== ids.length ||
      new Set(seen).size !== ids.length ||
      seen.some((id) => !ids.includes(id))
    )
      throw unavailable();
    const validated: ResolveUsersResult = { users, missingIds };
    return validated.missingIds.length === 0;
  } catch {
    throw unavailable();
  } finally {
    clearTimeout(timer);
  }
}
