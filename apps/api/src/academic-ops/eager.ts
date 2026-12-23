/**
 * Starts a query now so it shares a database round trip with the others in flight. A failure surfaces only
 * where the result is awaited, so callers keep deciding which error the user sees first.
 */
export function eager<T>(run: () => PromiseLike<T> | T): Promise<T> {
  const started = (async () => run())();
  started.catch(() => undefined);
  return started;
}
