import {
  createSchema,
  createStore,
  select,
  slice,
  updateStore,
} from "../index.js";
import { expect, test } from "../test.js";

test("the schema object supplies initial state, middleware, updates and reset", async () => {
  const eventOrder: string[] = [];
  const schema = createSchema(
    {
      cache: slice.table()("cache"),
      loaders: slice.loaders()("loaders"),
      count: slice.num(1)("count"),
      label: slice.str("start")("label"),
    },
    {
      middleware: [
        function* (ctx, next) {
          expect(ctx.result?.ok).toBe(true);
          expect(ctx.patches.length).toBeGreaterThan(0);
          eventOrder.push("before");
          yield* next();
          eventOrder.push("after");
        },
      ],
    },
  );
  type State = typeof schema.initialState;
  const store = createStore({ schema });
  expect(store.getInitialState()).toBe(schema.initialState);
  store.subscribe(() => eventOrder.push("notified"));
  await store.run(function* () {
    yield* schema.update(schema.count.increment());
    yield* store.update((state) => {
      state.label = "changed";
    });
    yield* updateStore<State>((state) => {
      state.count += 5;
    });
    expect(yield* select(schema.count.select)).toBe(7);
    yield* store.reset(["label"]);
  });
  expect(store.getState().count).toBe(1);
  expect(store.getState().label).toBe("changed");
  expect(eventOrder).toEqual(
    Array.from({ length: 4 }, () => ["before", "notified", "after"]).flat(),
  );
});
