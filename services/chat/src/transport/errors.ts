import { ApplicationError } from '../application/errors.js';

export function classify(error: unknown): ApplicationError {
  if (error instanceof ApplicationError) return error;
  const details = error as { code?: string; message?: string } | null;
  const dependency =
    /^(08|53|57)/.test(String(details?.code)) ||
    ['55P03', 'ECONNREFUSED', 'ECONNRESET', 'ETIMEDOUT', 'ENOTFOUND', 'EAI_AGAIN'].includes(
      details?.code ?? '',
    ) ||
    /timeout|connection terminated/i.test(String(details?.message));
  return new ApplicationError(dependency ? 'DEPENDENCY_UNAVAILABLE' : 'INTERNAL_ERROR');
}
export function status(code: ApplicationError['code']): number {
  return (
    (
      {
        UNAUTHENTICATED: 401,
        VALIDATION_ERROR: 400,
        DEPENDENCY_UNAVAILABLE: 503,
        NOT_FOUND: 404,
        FORBIDDEN: 403,
        CONFLICT: 409,
        NOT_IMPLEMENTED: 501,
        INTERNAL_ERROR: 500,
      } as Record<string, number>
    )[code] ?? 500
  );
}
