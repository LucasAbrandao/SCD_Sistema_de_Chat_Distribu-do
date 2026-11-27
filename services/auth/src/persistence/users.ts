import type { User, UserSearchResult, ResolveUsersResult } from '@scd/contracts';
import type pg from 'pg';
import { RegistrationError } from '../domain/registration.js';
export class UserRepository {
  constructor(private pool: pg.Pool) {}
  async findCredentials(
    username: string,
  ): Promise<{ id: string; username: string; password_hash: string } | undefined> {
    return (
      await this.pool.query<{ id: string; username: string; password_hash: string }>(
        'SELECT id,username,password_hash FROM auth.users WHERE username=$1',
        [username],
      )
    ).rows[0];
  }
  async search({
    q,
    limit,
    after,
  }: {
    q: string;
    limit: number;
    after: string | null;
  }): Promise<UserSearchResult> {
    // left() avoids SQL wildcard semantics entirely, including underscore.
    const rows: { id: string; username: string }[] = (
      await this.pool.query<User>(
        'SELECT id,username FROM auth.users WHERE left(username,length($1))=$1 AND ($2::uuid IS NULL OR id>$2::uuid) ORDER BY id LIMIT $3',
        [q, after, limit + 1],
      )
    ).rows;
    return {
      items: rows.slice(0, limit),
      nextCursor: rows.length > limit ? rows[limit - 1].id : null,
    };
  }
  async resolve(ids: string[]): Promise<ResolveUsersResult> {
    const users: { id: string; username: string }[] = (
      await this.pool.query<User>(
        'SELECT id,username FROM auth.users WHERE id=ANY($1::uuid[]) ORDER BY id',
        [ids],
      )
    ).rows;
    const found = new Set(users.map((user) => user.id));
    return { users, missingIds: ids.filter((id) => !found.has(id)) };
  }
  async create(
    id: string,
    username: string,
    passwordHash: string,
  ): Promise<{ id: string; username: string }> {
    try {
      const result = await this.pool.query<User>(
        'INSERT INTO auth.users(id,username,password_hash) VALUES ($1,$2,$3) RETURNING id,username',
        [id, username, passwordHash],
      );
      return result.rows[0];
    } catch (error) {
      if ((error as { code?: string }).code === '23505')
        throw new RegistrationError(409, 'CONFLICT', 'Username já cadastrado.');
      throw error;
    }
  }
}
