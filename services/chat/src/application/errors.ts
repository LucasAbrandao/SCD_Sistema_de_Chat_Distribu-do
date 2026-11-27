import type { ErrorCode } from '@scd/contracts';
export class ApplicationError extends Error {
  constructor(
    public code: ErrorCode,
    message = 'Não foi possível concluir a operação.',
  ) {
    super(message);
  }
}
export const invalid = () => new ApplicationError('VALIDATION_ERROR', 'Entrada inválida.');
export const unavailable = () => new ApplicationError('DEPENDENCY_UNAVAILABLE');
export function checkExpiry(exp: number) {
  if (Date.now() >= exp * 1000)
    throw new ApplicationError('UNAUTHENTICATED', 'Autenticação necessária.');
}
