import type { Resolve, Subscription } from "effection";
import { action, resource } from "effection";

/**
 * Create a durable publish-subscribe signal with replay semantics.
 *
 * @typeParam T - Value type sent to subscribers.
 * @typeParam TClose - Optional close value type.
 * @returns A resource-style `subscribe` plus `send` and `close` helpers. New subscribers will receive previously sent items (replayed).
 */
export function createReplaySignal<T, TClose>() {
  // single shared durable queue storage
  const queue = createDurableQueue<T, TClose>();

  const subscribe = resource<Subscription<T, TClose>>(function* (provide) {
    yield* provide(queue.stream());
  });

  function send(value: T) {
    queue.add(value);
  }

  function close(value?: TClose) {
    queue.close(value);
  }

  return { ...subscribe, send, close };
}

function createDurableQueue<T, TClose = never>() {
  type Item = IteratorResult<T, TClose>;

  const items: Item[] = [];

  const waiting = new Set<Resolve<void>>();

  function enqueue(item: Item) {
    items.push(item);
    for (const resolve of [...waiting]) resolve();
  }

  function stream(): Subscription<T, TClose> {
    let cursor = 0;
    return {
      *next() {
        while (cursor === items.length) {
          yield* action<void>((resolve) => {
            waiting.add(resolve);
            return () => waiting.delete(resolve);
          });
        }
        return items[cursor++];
      },
    };
  }

  return {
    add: (value: T) => enqueue({ done: false, value }),
    close: (value?: TClose) => enqueue({ done: true, value: value as TClose }),
    stream,
  };
}
