// The standard adapter does not observe publish's promise. Contain only
// publication failures; persisted messages remain recoverable by history.
export function containRedisPublication<T extends { publish: (...args: any[]) => Promise<number> }>(client: T): T {
  return new Proxy(client, {
    get(target, property) {
      if (property === 'publish') return (...args: Parameters<T['publish']>) => target.publish(...args).catch(() => 0);
      const value = Reflect.get(target, property, target);
      return typeof value === 'function' ? value.bind(target) : value;
    },
  });
}
