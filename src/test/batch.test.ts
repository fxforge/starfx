import { expectStore, parallel } from "../index.js";
import {
  createBatchMdw,
  createSchema,
  createStore,
  slice,
} from "../store/index.js";
import { expect, test } from "../test.js";

test("should batch notify subscribers based on mdw", async () => {
  const schema = createSchema(
    {
      cache: slice.table({ empty: {} })("cache"),
      loaders: slice.loaders()("loaders"),
    },
    { middleware: [createBatchMdw(queueMicrotask)] },
  );
  const store = createStore({ schema });
  let counter = 0;
  store.subscribe(() => {
    counter += 1;
  });
  await store.run(function* () {
    const group = yield* parallel([
      () => schema.update(schema.cache.add({ "1": "one" })),
      () => schema.update(schema.cache.add({ "2": "two" })),
      () => schema.update(schema.cache.add({ "3": "three" })),
      () => schema.update(schema.cache.add({ "4": "four" })),
      () => schema.update(schema.cache.add({ "5": "five" })),
      () => schema.update(schema.cache.add({ "6": "six" })),
    ]);
    yield* group;
    // make sure it will still notify subscribers after batched round
    yield* schema.update(schema.cache.add({ "7": "seven" }));
  });
  expect(counter).toBe(2);
});

test("publishes each namespace snapshot before a batched notification", async () => {
  const published: boolean[] = [];
  const schema = createSchema(
    { count: slice.num()("count") },
    {
      middleware: [
        function* (ctx, next) {
          const store = yield* expectStore();
          published.push(store.getState().default === ctx.getState?.());
          yield* next();
        },
        createBatchMdw(queueMicrotask),
      ],
    },
  );
  const metadata = createSchema({ count: slice.num()("count") });
  const store = createStore({ schema: { default: schema, metadata } });
  const initial = store.getState();
  const observed: ReturnType<typeof store.getState>[] = [];
  store.subscribe(() => observed.push(store.getState()));

  await store.run([
    () => schema.update(schema.count.increment()),
    () => schema.update(schema.count.increment()),
  ]);

  expect(published).toEqual([true, true]);
  expect(observed.map((state) => state.default.count)).toEqual([2]);
  expect(observed[0].metadata).toBe(initial.metadata);
  expect(initial.default.count).toBe(0);
});
