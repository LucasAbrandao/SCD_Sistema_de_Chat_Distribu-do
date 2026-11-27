import type pg from 'pg';
import { RegistrationError } from '../domain/registration.js';
export class UserRepository {
  constructor(private pool: pg.Pool) {}
  async create(id: string, username: string, passwordHash: string): Promise<{ id: string; username: string }> {
    try {
      const result = await this.pool.query('INSERT INTO auth.users(id,username,password_hash) VALUES ($1,$2,$3) RETURNING id,username', [id, username, passwordHash]);
      return result.rows[0];
    } catch (error) {
      if ((error as { code?: string }).code === '23505') throw new RegistrationError(409, 'CONFLICT', 'Username já cadastrado.');
      throw error;
    }
  }
}
