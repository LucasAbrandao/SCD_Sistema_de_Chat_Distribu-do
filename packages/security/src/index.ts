import { jwtVerify, type CryptoKey, type KeyObject } from 'jose';

export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const TOKEN_SECONDS = 3600;
export type VerificationKey = CryptoKey | KeyObject | Uint8Array;
export interface Identity {
  sub: string;
  iat: number;
  exp: number;
}

// Technical token policy only: no user persistence or application authorization.
// JOSE validates optional nbf too; unsupported critical headers are rejected.
export function createTokenVerifier(key: VerificationKey) {
  return async (token: string): Promise<Identity> => {
    const { payload } = await jwtVerify(token, key, {
      algorithms: ['RS256'],
      issuer: 'scd-auth',
      audience: 'scd-chat',
      requiredClaims: ['sub', 'iat', 'exp'],
      maxTokenAge: TOKEN_SECONDS,
    });
    const { sub, iat, exp } = payload;
    const now = Math.floor(Date.now() / 1000);
    if (
      typeof sub !== 'string' ||
      !UUID.test(sub) ||
      typeof iat !== 'number' ||
      typeof exp !== 'number' ||
      !Number.isSafeInteger(iat) ||
      !Number.isSafeInteger(exp) ||
      iat > now ||
      exp - iat !== TOKEN_SECONDS ||
      payload.iss !== 'scd-auth' ||
      payload.aud !== 'scd-chat'
    ) {
      throw new Error('Invalid identity claims');
    }
    return { sub: sub.toLowerCase(), iat, exp };
  };
}
