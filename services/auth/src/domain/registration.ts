import type { User } from '@scd/contracts';
import { randomUUID } from 'node:crypto';
import argon2 from 'argon2';
import { toUSVString } from 'node:util';
import type { UserRepository } from '../persistence/users.js';

export class RegistrationError extends Error {
  constructor(
    public status: number,
    public code: 'FORBIDDEN' | 'VALIDATION_ERROR' | 'CONFLICT',
    message: string,
  ) {
    super(message);
  }
}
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
const invalid = () =>
  new RegistrationError(400, 'VALIDATION_ERROR', 'Username ou senha inválidos.');
export async function register(
  input: unknown,
  enabled: boolean,
  users: UserRepository,
): Promise<User> {
  if (!enabled) throw new RegistrationError(403, 'FORBIDDEN', 'Cadastro desabilitado.');
  const { username, password } = validateRegistration(input);
  const passwordHash = await argon2.hash(password, {
    type: argon2.argon2id,
    memoryCost: 19456,
    timeCost: 2,
    parallelism: 1,
  });
  return users.create(randomUUID(), username, passwordHash);
}
