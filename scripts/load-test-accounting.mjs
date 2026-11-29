import { performance } from 'node:perf_hooks';

export function percentiles(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const rank = (p) => (sorted.length ? sorted[Math.ceil(p * sorted.length) - 1] : null);
  return { n: sorted.length, p50: rank(0.5), p95: rank(0.95), p99: rank(0.99) };
}

// All timestamps use the same monotonic clock, including events arriving before ack.
export class Accounting {
  constructor({ now = () => performance.now(), deadline = 5000, onUnauthorized = () => {} } = {}) {
    this.now = now;
    this.onUnauthorized = onUnauthorized;
    this.deadline = deadline;
    this.attempts = new Map();
    this.unknown = 0;
    this.unauthorized = 0;
    this.inconsistent = 0;
    this.duplicates = 0;
    this.rawEvents = 0;
    this.historyDuplicates = 0;
    this.positions = new Map();
    this.messageIds = new Map();
  }
  plan({ senderId, clientMessageId, conversationId, content, members }) {
    const key = `${senderId}:${clientMessageId}`;
    if (this.attempts.has(key)) throw Error('duplicate planned attempt');
    this.attempts.set(key, {
      senderId,
      clientMessageId,
      conversationId,
      content,
      members,
      events: new Map(),
    });
  }
  emit(senderId, clientMessageId) {
    const attempt = this.attempts.get(`${senderId}:${clientMessageId}`);
    if (!attempt || attempt.sent !== undefined) throw Error('invalid emission');
    attempt.sent = this.now();
  }
  match(message) {
    if (!message || typeof message !== 'object') {
      this.inconsistent++;
      return null;
    }
    const a = this.attempts.get(`${message.senderId}:${message.clientMessageId}`);
    if (!a || a.sent === undefined) {
      this.unknown++;
      return null;
    }
    if (
      message.conversationId !== a.conversationId ||
      message.content !== a.content ||
      !message.id ||
      !/^[1-9]\d*$/.test(String(message.position))
    ) {
      this.inconsistent++;
      return null;
    }
    if (
      (a.messageId && a.messageId !== message.id) ||
      (a.position && a.position !== String(message.position))
    ) {
      this.inconsistent++;
      return null;
    }
    const attemptKey = `${message.senderId}:${message.clientMessageId}`;
    if (this.messageIds.has(message.id) && this.messageIds.get(message.id) !== attemptKey) {
      this.inconsistent++;
      return null;
    }
    this.messageIds.set(message.id, attemptKey);
    a.messageId ??= message.id;
    a.position ??= String(message.position);
    const positionKey = `${a.conversationId}:${message.position}`;
    if (this.positions.has(positionKey) && this.positions.get(positionKey) !== message.id)
      this.inconsistent++;
    this.positions.set(positionKey, message.id);
    return a;
  }
  event(recipientId, message) {
    this.rawEvents++;
    const identified =
      message && this.attempts.get(`${message.senderId}:${message.clientMessageId}`);
    if (identified?.sent !== undefined && !identified.members.includes(recipientId)) {
      this.unauthorized++;
      this.onUnauthorized();
    }
    const a = this.match(message);
    if (!a || !a.members.includes(recipientId)) return;
    if (a.events.has(recipientId)) {
      this.duplicates++;
      return;
    }
    a.events.set(recipientId, this.now() - a.sent);
  }
  timeout(senderId, clientMessageId) {
    const a = this.attempts.get(`${senderId}:${clientMessageId}`);
    if (a && a.ack === undefined && !a.error) a.timedOut = true;
  }
  ack(senderId, clientMessageId, response) {
    const a = this.attempts.get(`${senderId}:${clientMessageId}`);
    if (!a || a.sent === undefined) throw Error('unknown ack');
    if (!response?.ok) {
      a.error = response?.error?.code ?? 'UNKNOWN';
      return;
    }
    const matched = this.match(response.message);
    if (matched !== a) return;
    a.ackAt = this.now();
    a.ack = a.ackAt - a.sent;
    a.lateAck = !!a.timedOut || a.ack > this.deadline;
  }
  history(message) {
    const a = this.match(message);
    if (!a) return;
    if (a.persisted) this.historyDuplicates++;
    a.persisted = true;
  }
  summary(windowEnd = Infinity) {
    const list = [...this.attempts.values()];
    const deliveries = [],
      echoes = [],
      lateDeliveries = [];
    let emitted = 0,
      ackOk = 0,
      ackTimeout = 0,
      lateAck = 0,
      persisted = 0,
      missing = 0,
      missingPersisted = 0,
      onTime = 0,
      late = 0;
    const errors = {};
    for (const a of list) {
      if (a.sent !== undefined) emitted++;
      if (a.ack !== undefined && !a.lateAck) ackOk++;
      if (a.timedOut) ackTimeout++;
      if (a.lateAck) lateAck++;
      if (a.persisted) persisted++;
      if (a.error) errors[a.error] = (errors[a.error] ?? 0) + 1;
      for (const member of a.members) {
        const latency = a.events.get(member);
        if (latency === undefined) {
          missing++;
          if (a.persisted) missingPersisted++;
          continue;
        }
        if (latency <= this.deadline) onTime++;
        else late++;
        if (member === a.senderId) echoes.push(latency);
        else {
          deliveries.push(latency);
          if (latency > this.deadline) lateDeliveries.push(latency);
        }
      }
    }
    return {
      planned: list.length,
      emitted,
      ackOk,
      ackTimeout,
      lateAck,
      errors,
      persisted,
      expectedPairs: list.reduce((n, a) => n + a.members.length, 0),
      emittedWithinWindow: list.filter((a) => a.sent !== undefined && a.sent < windowEnd).length,
      ackWithinWindow: list.filter((a) => a.ackAt !== undefined && a.ackAt < windowEnd).length,
      pushWithinWindow: list.reduce(
        (n, a) =>
          n + [...a.events.values()].filter((latency) => a.sent + latency < windowEnd).length,
        0,
      ),
      expectedRecipientPairs: list.reduce((n, a) => n + a.members.length - 1, 0),
      expectedEchoes: list.length,
      expectedPersistedPairs: list
        .filter((a) => a.persisted)
        .reduce((n, a) => n + a.members.length, 0),
      observedPairs: deliveries.length + echoes.length,
      observedRecipients: deliveries.length,
      observedEchoes: echoes.length,
      missing,
      missingPersisted,
      onTime,
      late,
      rawEvents: this.rawEvents,
      duplicates: this.duplicates,
      unknown: this.unknown,
      unauthorized: this.unauthorized,
      inconsistent: this.inconsistent,
      historyDuplicates: this.historyDuplicates,
      ackLatency: percentiles(
        list.filter((a) => a.ack !== undefined && !a.lateAck).map((a) => a.ack),
      ),
      deliveryLatency: percentiles(deliveries),
      echoLatency: percentiles(echoes),
      lateDeliveryLatency: percentiles(lateDeliveries),
    };
  }
}
