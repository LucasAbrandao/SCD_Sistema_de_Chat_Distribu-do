import { UUID } from '@scd/security';
import { invalid } from './errors.js';
export function uuid(value: unknown): string {
  if (typeof value !== 'string' || !UUID.test(value)) throw invalid();
  return value.toLowerCase();
}
export function creation(body: unknown, user: string) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw invalid();
  const obj = body as Record<string, unknown>;
  if (!Array.isArray(obj.participantIds)) throw invalid();
  const ids = obj.participantIds.map(uuid);
  if (new Set(ids).size !== ids.length || !ids.includes(user.toLowerCase())) throw invalid();
  if (obj.type === 'private') {
    if (Object.keys(obj).sort().join(',') !== 'participantIds,type' || ids.length !== 2)
      throw invalid();
    return { type: 'private' as const, ids: ids.sort() };
  }
  if (
    obj.type === 'group' &&
    Object.keys(obj).sort().join(',') === 'name,participantIds,type' &&
    typeof obj.name === 'string' &&
    ids.length >= 2 &&
    ids.length <= 100
  ) {
    const name = obj.name.trim();
    if (
      // eslint-disable-next-line no-control-regex -- NUL must be rejected by this validator.
      /[\u0000\uD800-\uDFFF]/u.test(name.replace(/[\uD800-\uDBFF][\uDC00-\uDFFF]/g, '')) ||
      [...name].length < 1 ||
      [...name].length > 100
    )
      throw invalid();
    return { type: 'group' as const, ids: ids.sort(), name };
  }
  throw invalid();
}
export function pagination(url: string, kind: 'conversations' | 'messages') {
  if (/%(?![0-9a-fA-F]{2})/.test(url)) throw invalid();
  const params = new URL(url, 'http://localhost').searchParams;
  for (const key of params.keys())
    if (!['limit', 'after'].includes(key) || params.getAll(key).length !== 1) throw invalid();
  const limit = params.get('limit') ?? (kind === 'messages' ? '50' : '20');
  if (!/^(?:[1-9]|[1-9][0-9]|100)$/.test(limit)) throw invalid();
  const after = params.get('after');
  if (kind === 'conversations')
    return { limit: Number(limit), after: after === null ? null : uuid(after) };
  if (
    after !== null &&
    (!/^(?:0|[1-9][0-9]*)$/.test(after) || BigInt(after) > 9223372036854775807n)
  )
    throw invalid();
  return { limit: Number(limit), after: after ?? '0' };
}

export function messageInput(value: unknown) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw invalid();
  const obj = value as Record<string, unknown>;
  if (Object.keys(obj).sort().join(',') !== 'clientMessageId,content,conversationId')
    throw invalid();
  if (
    typeof obj.content !== 'string' ||
    !obj.content.trim() ||
    [...obj.content].length > 4000 ||
    // eslint-disable-next-line no-control-regex -- NUL must be rejected by this validator.
    /[\u0000\uD800-\uDFFF]/u.test(obj.content.replace(/[\uD800-\uDBFF][\uDC00-\uDFFF]/g, ''))
  )
    throw invalid();
  return {
    conversationId: uuid(obj.conversationId),
    clientMessageId: uuid(obj.clientMessageId),
    content: obj.content,
  };
}
