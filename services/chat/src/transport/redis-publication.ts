import { newCorrelation, report, type Sink } from '../diagnostics.js';
let current: { requestId: string; sink?: Sink } | undefined;
export function withPublicationContext<T>(
  requestId: string,
  sink: Sink | undefined,
  action: () => T,
): T {
  const previous = current;
  current = { requestId, sink };
  try {
    return action();
  } finally {
    current = previous;
  }
}
// The standard adapter does not observe publish's promise. Contain only
// publication failures; persisted messages remain recoverable by history.
// The proxy must preserve the adapter client’s overloaded publish signature.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function containRedisPublication<T extends { publish: (...args: any[]) => Promise<number> }>(
  client: T,
): T {
  return new Proxy(client, {
    get(target, property) {
      if (property === 'publish')
        return (...args: Parameters<T['publish']>) => {
          const context = current ?? { requestId: newCorrelation(), sink: undefined };
          return target.publish(...args).catch(() => {
            report('redis:publish', 'PUBLICATION_FAILED', context.requestId, context.sink);
            return 0;
          });
        };
      const value = Reflect.get(target, property, target);
      return typeof value === 'function' ? value.bind(target) : value;
    },
  });
}
