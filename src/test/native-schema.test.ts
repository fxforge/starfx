import { createScope, withResolvers } from "effection";
import {
  createSchema,
  createSchemaWithStorage,
  createSnapshotSlot,
  createStore,
  expectSnapshotSlot,
  type Schema,
  scopeSelectors,
  select,
  slice,
} from "../store/index.js";
import { expect, test } from "../test.js";

test("a custom schema can publish its own snapshot through a slot", async () => {
  const [scope, destroy] = createScope();
  const custom = {
    initialState: { status: "idle" },
    snapshotSlot: createSnapshotSlot<{ status: string }>(),
  } satisfies Schema<{ status: string }>;
  const defaults = createSchema({ count: slice.num()("count") });
  const store = createStore({
    scope,
    schema: { default: defaults, custom },
  });
  const seen: string[] = [];
  store.subscribe(() => seen.push(store.getState().custom.status));

  try {
    const result = await store.run(function* () {
      const slot = yield* expectSnapshotSlot(custom.snapshotSlot);
      slot.replaceSnapshot({ status: "ready" });
      expect(store.getState().custom.status).toBe("ready");
      expect(seen).toEqual([]);
      slot.notify();
    });

    expect(result.ok).toBe(true);
    expect(seen).toEqual(["ready"]);
    expect(store.getState().custom.status).toBe("ready");
  } finally {
    await destroy();
  }
});

test("slice selectors read the schema-local snapshot inside a registry", async () => {
  const schema = createSchema({
    items: slice.table<{ id: string; label: string }>()("items"),
  });
  const store = createStore({
    schema: {
      default: createSchema(),
      plan: schema,
    },
  });

  await store.run(() =>
    schema.update(schema.items.add({ first: { id: "first", label: "Plan" } })),
  );

  expect(
    schema.items.selectById(store.getState().plan, { id: "first" }),
  ).toEqual({ id: "first", label: "Plan" });
});

const counters = {
  count: <Name extends string>(name: Name) => ({
    name,
    schema: "counter",
    initialState: 0,
    add: (amount: number) => ({ amount }),
    select: (state: Record<Name, number>, multiple: number) =>
      state[name] * multiple,
    describe: () => ({ name: "Counter" }),
  }),
};

test("native storage is scoped to each store and publishes immutable snapshots once", async () => {
  const [one, closeOne] = createScope();
  const [two, closeTwo] = createScope();
  const updates: ((value: number) => void)[] = [];
  const closed: number[] = [];
  const schema = createSchemaWithStorage(counters, (initial, scope) => {
    const id = scope === one ? 1 : 2;
    let snapshot = { count: initial.count + id };
    let notify = () => {};
    const publish = (count: number) => {
      if (snapshot.count !== count) snapshot = { count };
      notify();
    };
    updates.push(publish);
    return {
      getSnapshot: () => snapshot,
      subscribe(listener) {
        notify = listener;
        listener();
        return () => closed.push(id);
      },
      *write(batch: readonly { amount: number }[]) {
        publish(batch.reduce((n, write) => n + write.amount, snapshot.count));
      },
    };
  });
  const flat = createStore({ schema, scope: one });
  const defaults = createSchema();
  const keyed = createStore({
    schema: { default: defaults, plan: schema },
    scope: two,
  });
  const fromPlan = scopeSelectors(
    (state: ReturnType<typeof keyed.getState>) => state.plan,
  );
  const scaled = fromPlan(schema.count.select);
  function checkTypes() {
    // @ts-expect-error The adapter expects numeric amounts.
    schema.update({ amount: "wrong" });
    // @ts-expect-error A native default does not provide Immer updates.
    flat.update(() => {});
    // @ts-expect-error Scoped selectors preserve additional arguments.
    scaled(keyed.getState(), "wrong");
  }
  void checkTypes;
  try {
    expect((await flat.run(schema.ready)).ok).toBe(true);
    expect((await keyed.run(schema.ready)).ok).toBe(true);
    expect(updates).toHaveLength(2);
    expect(schema.count.describe().name).toBe("Counter");
    const before = keyed.getState();
    expect(flat.getState().count).toBe(1);
    expect(scaled(before, 2)).toBe(4);
    const observed: number[] = [];
    keyed.subscribe(() => observed.push(keyed.getState().plan.count));
    const write = schema.count.add(3);
    const batch = [write, write] as const;
    expect((await keyed.run(() => schema.update(batch))).ok).toBe(true);
    expect((await flat.run(() => schema.update(write))).ok).toBe(true);
    expect(flat.getState().count).toBe(4);
    expect(keyed.getState().default).toBe(before.default);
    expect(scaled(before, 2)).toBe(4);
    updates[1](8);
    updates[1](9);
    expect(observed).toEqual([8, 9]);
    expect(await keyed.run(() => select(scaled, 3))).toMatchObject({
      ok: true,
      value: 27,
    });
  } finally {
    await closeOne();
    await closeTwo();
  }
  expect(closed).toEqual([1, 2]);
  updates[1](100);
  expect(keyed.getState().plan.count).toBe(9);
});

test("native writes wait for restore while other schemas can update", async () => {
  const [scope, destroy] = createScope();
  const restored = withResolvers<number>("test restore");
  const schema = createSchemaWithStorage(counters, function* () {
    let snapshot = { count: yield* restored.operation };
    let notify = () => {};
    return {
      getSnapshot: () => snapshot,
      subscribe(listener: () => void) {
        notify = listener;
        return () => {};
      },
      *write(batch: readonly { amount: number }[]) {
        snapshot = { count: snapshot.count + batch[0].amount };
        notify();
      },
    };
  });
  // @ts-expect-error Async storage also constrains the write type.
  schema.update({ amount: "wrong" });
  const ui = createSchema({ clicks: slice.num() });
  const store = createStore({ schema: { default: ui, plan: schema }, scope });
  try {
    const pending = store.run(() => schema.update(schema.count.add(1)));
    await store.run(() => ui.update(ui.clicks.increment()));
    expect(store.getState()).toEqual({
      default: { clicks: 1 },
      plan: { count: 0 },
    });
    restored.resolve(10);
    expect((await pending).ok).toBe(true);
    expect(store.getState().plan.count).toBe(11);
  } finally {
    await destroy();
  }
});

test("a failed initial read closes storage and rejects readiness and writes", async () => {
  const [scope, destroy] = createScope();
  const error = new Error("invalid snapshot");
  let closed = 0;
  const schema = createSchemaWithStorage(counters, () => ({
    getSnapshot() {
      throw error;
    },
    subscribe() {
      return () => closed++;
    },
    *write() {
      throw new Error("unexpected write");
    },
  }));
  const store = createStore({ schema, scope });
  try {
    expect(await store.run(schema.ready)).toMatchObject({ ok: false, error });
    expect(
      await store.run(() => schema.update(schema.count.add(1))),
    ).toMatchObject({ ok: false, error });
  } finally {
    await destroy();
  }
  expect(closed).toBe(1);
});
