export interface KeyedDebouncer {
  schedule(key: string): void;
  flush(key: string): void;
  flushAll(): void;
  cancel(key: string): void;
  hasPending(): boolean;
}

export function createKeyedDebouncer(
  delayMs: number,
  run: (key: string) => void,
): KeyedDebouncer {
  const timers = new Map<string, ReturnType<typeof setTimeout>>();

  function schedule(key: string): void {
    const previo = timers.get(key);
    if (previo !== undefined) {
      clearTimeout(previo);
    }
    const temporizador = setTimeout(() => {
      timers.delete(key);
      run(key);
    }, delayMs);
    timers.set(key, temporizador);
  }

  function flush(key: string): void {
    const temporizador = timers.get(key);
    if (temporizador === undefined) {
      return;
    }
    clearTimeout(temporizador);
    timers.delete(key);
    run(key);
  }

  function flushAll(): void {
    for (const key of Array.from(timers.keys())) {
      flush(key);
    }
  }

  function cancel(key: string): void {
    const temporizador = timers.get(key);
    if (temporizador !== undefined) {
      clearTimeout(temporizador);
      timers.delete(key);
    }
  }

  function hasPending(): boolean {
    return timers.size > 0;
  }

  return { schedule, flush, flushAll, cancel, hasPending };
}
