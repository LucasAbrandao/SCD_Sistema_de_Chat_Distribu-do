import { hostname } from 'node:os';
import { randomUUID } from 'node:crypto';
export type Sink = (entry: {
  service: string;
  instance: string;
  operation: string;
  code: string;
  requestId: string;
}) => void | Promise<void>;
export type Operation =
  | 'http'
  | 'register'
  | 'login'
  | 'users'
  | 'resolve'
  | 'create-conversation'
  | 'list-conversations'
  | 'history'
  | 'health'
  | 'handshake'
  | 'message:send'
  | 'redis:publish'
  | 'redis:idle'
  | 'postgres:idle';
export type Code =
  | 'UNAUTHENTICATED'
  | 'VALIDATION_ERROR'
  | 'FORBIDDEN'
  | 'CONFLICT'
  | 'NOT_FOUND'
  | 'NOT_IMPLEMENTED'
  | 'DEPENDENCY_UNAVAILABLE'
  | 'INTERNAL_ERROR'
  | 'PUBLICATION_FAILED';
export const newCorrelation = () => randomUUID();
export function report(
  operation: Operation,
  code: Code,
  requestId: string = newCorrelation(),
  sink: Sink = (entry) => console.error(JSON.stringify(entry)),
) {
  try {
    const safeCode = [
      'UNAUTHENTICATED',
      'VALIDATION_ERROR',
      'FORBIDDEN',
      'CONFLICT',
      'NOT_FOUND',
      'NOT_IMPLEMENTED',
      'DEPENDENCY_UNAVAILABLE',
      'INTERNAL_ERROR',
      'PUBLICATION_FAILED',
    ].includes(code)
      ? code
      : 'INTERNAL_ERROR';
    const result = sink({
      service: 'auth',
      instance: hostname(),
      operation,
      code: safeCode,
      requestId,
    });
    if (result) void Promise.resolve(result).catch(() => {});
  } catch {
    /* diagnostics never affects the operation */
  }
}
