import type { User } from '@scd/contracts';
import { randomUUID } from 'node:crypto';
import argon2 from 'argon2';
import { validateRegistration } from './validation.js';
import { RegistrationError } from './errors.js';
import type { UserRepository } from '../persistence/users.js';

export async function register(
  input: unknown,
  enabled: boolean,
  users: UserRepository,
): Promise<User> {
  if (!enabled) throw new RegistrationError('FORBIDDEN', 'Cadastro desabilitado.');
  const { username, password } = validateRegistration(input);
  const passwordHash = await argon2.hash(password, {
    type: argon2.argon2id,
    memoryCost: 19456,
    timeCost: 2,
    parallelism: 1,
  });
  return users.create(randomUUID(), username, passwordHash);
}
