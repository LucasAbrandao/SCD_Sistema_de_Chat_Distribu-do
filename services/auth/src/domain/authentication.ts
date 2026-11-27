import type { LoginResult } from '@scd/contracts';
import argon2 from 'argon2';
import { SignJWT } from 'jose';
import { createPublicKey, type KeyObject } from 'node:crypto';
import { createTokenVerifier, TOKEN_SECONDS } from '@scd/security';
import { validateRegistration } from './registration.js';
import type { UserRepository } from '../persistence/users.js';

export class AuthenticationError extends Error {
  readonly status = 401;
  readonly code = 'UNAUTHENTICATED';
  constructor() {
    super('Autenticação necessária.');
  }
}
export function createAuthentication(privateKey: KeyObject) {
  if (
    privateKey.asymmetricKeyType !== 'rsa' ||
    (privateKey.asymmetricKeyDetails?.modulusLength ?? 0) < 2048
  )
    throw new Error('JWT exige chave RSA de ao menos 2048 bits.');
  const verify = createTokenVerifier(createPublicKey(privateKey));
  // Equal-cost verification for missing accounts avoids a trivial username timing oracle.
  const dummyHash = argon2.hash('dummy account password', {
    type: argon2.argon2id,
    memoryCost: 19456,
    timeCost: 2,
    parallelism: 1,
  });
  return {
    verify,
    async login(input: unknown, users: UserRepository): Promise<LoginResult> {
      const { username, password } = validateRegistration(input);
      const row = await users.findCredentials(username);
      const valid = await argon2.verify(row?.password_hash ?? (await dummyHash), password);
      if (!row || !valid) throw new AuthenticationError();
      const now = Math.floor(Date.now() / 1000);
      const accessToken = await new SignJWT({})
        .setProtectedHeader({ alg: 'RS256', typ: 'JWT' })
        .setIssuer('scd-auth')
        .setAudience('scd-chat')
        .setSubject(row.id)
        .setIssuedAt(now)
        .setExpirationTime(now + TOKEN_SECONDS)
        .sign(privateKey);
      return {
        accessToken,
        tokenType: 'Bearer',
        expiresIn: TOKEN_SECONDS,
        user: { id: row.id, username: row.username },
      };
    },
  };
}
export type Authentication = ReturnType<typeof createAuthentication>;
