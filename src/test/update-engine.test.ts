import { createScope, Ok } from "../index.js";
import {
  createPersistor,
  createSchema,
  createStore,
  persistStoreMdw,
  slice,
} from "../store/index.js";
import { defaultLoaderItem } from "../store/slice/loaders.js";
import { expect, test } from "../test.js";

test("uses the default Immer update engine", async () => {
  const schema = createSchema({ count: slice.num()("count") });
  const store = createStore({ schema });

  await store.run(function* () {
    yield* schema.update(schema.count.increment());
  });

  expect(store.getState()).toEqual({ count: 1 });
});

test("each Immer schema applies its own patches without changing its neighbor", async () => {
  const schema = createSchema({ count: slice.num()("count") });
  const other = createSchema({ count: slice.num(5)("count") });
  const store = createStore({ schema: { default: other, local: schema } });
  const before = store.getState();

  await store.run(function* () {
    const ctx = yield* schema.update(schema.count.increment(2));
    expect(ctx.patches).toEqual([{ op: "replace", path: ["count"], value: 2 }]);
  });

  expect(store.getState().default).toBe(before.default);
  expect(store.getState().local).toEqual({ count: 2 });
});

test("Immer checks the whole batch for the declaring schema before applying writes", async () => {
  const schema = createSchema({ count: slice.num()("count") });
  const other = createSchema({ count: slice.num()("count") });
  const [scope, destroy] = createScope();
  const [second, destroySecond] = createScope();
  try {
    const a = createStore({ schema, scope });
    const b = createStore({ schema, scope: second });
    const addOne = schema.count.increment();
    const result = await a.run(() =>
      schema.update([addOne, other.count.increment()]),
    );
    expect(result).toMatchObject({
      ok: false,
      error: { message: "Write belongs to a different schema." },
    });
    expect(a.getState().count).toBe(0);
    await a.run(() => schema.update([addOne, schema.count.increment(2)]));
    await b.run(() => schema.update(addOne));
    expect(a.getState().count).toBe(3);
    expect(b.getState().count).toBe(1);
  } finally {
    await destroy();
    await destroySecond();
  }
});

test("table set and table and loader resets replace the whole slice", async () => {
  const users = { old: { id: "old" } };
  const newUsers = { new: { id: "new" } };
  const loaders = { old: defaultLoaderItem({ id: "old" }) };
  const schema = createSchema({
    users: slice.table({ initialState: users })("users"),
    loaders: slice.loaders(loaders)("loaders"),
  });
  const store = createStore({ schema });

  const result = await store.run(function* () {
    const set = yield* schema.update(schema.users.set(newUsers));
    yield* schema.update(schema.loaders.start({ id: "new" }));
    const reset = yield* schema.update([
      schema.users.reset(),
      schema.loaders.reset(),
    ]);
    return { set: set.patches, reset: reset.patches };
  });
  expect(result).toEqual(
    Ok({
      set: [{ op: "replace", path: ["users"], value: newUsers }],
      reset: [
        { op: "replace", path: ["users"], value: users },
        { op: "replace", path: ["loaders"], value: loaders },
      ],
    }),
  );
  expect(store.getState().users).toBe(users);
  expect(store.getState().loaders).toBe(loaders);
});

test("persistence middleware reads the schema that changed, not the default schema", async () => {
  const persisted: Partial<{ count: number }>[] = [];
  const persistor = createPersistor<{ count: number }>({
    adapter: {
      *getItem() {
        return Ok({});
      },
      *setItem(_key, state) {
        persisted.push(state);
        return Ok(undefined);
      },
      *removeItem() {
        return Ok(undefined);
      },
    },
  });
  const other = createSchema({ count: slice.num(5)("count") });
  const local = createSchema(
    { count: slice.num()("count") },
    { middleware: [persistStoreMdw(persistor)] },
  );
  const store = createStore({ schema: { default: other, local } });
  await store.run(function* () {
    yield* local.update(local.count.increment(2));
    yield* other.update(other.count.increment());
  });
  expect(persisted).toEqual([{ count: 2 }]);
});
