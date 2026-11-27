import { invalid, uuid } from './conversations.js';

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
