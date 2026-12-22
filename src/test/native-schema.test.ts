import { createScope, spawn, withResolvers } from "effection";
import { take } from "../action.js";
import {
  createSchema,
  createSchemaWithStorage,
  createSelector,
  createSnapshotSlot,
  createStore,
  expectSnapshotSlot,
  type Schema,
  type SchemaStorage,
  slice,
} from "../store/index.js";
import { expect, test } from "../test.js";

type Snapshot = { items: readonly string[] };
class List {
  #items: string[] = [];
  add(item: string) {
    this.#items.push(item);
  }
  read() {
    return [...this.#items];
  }
}
type Write = (list: List) => void;
const empty: readonly string[] = [];
const slices = {
  items: (name: string) => ({
    name,
    schema: "test",
    initialState: empty,
    writes: {
      add:
        (item: string): Write =>
        (list) =>
          list.add(item),
    },
  }),
};

function fakeStorage() {
  const list = new List();
  const listeners = new Set<() => void>();
  let snapshot: Snapshot = { items: empty };
  function publish() {
    snapshot = { items: list.read() };
    for (const listener of listeners) listener();
  }
  const storage: SchemaStorage<Snapshot, Write> = {
    getSnapshot: () => snapshot,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    *write(updates) {
      updates.forEach((update) => {
        update(list);
      });
      publish();
    },
  };
  return {
    storage,
    external(item: string) {
      list.add(item);
      publish();
    },
    listenerCount: () => listeners.size,
    ping() {
      for (const listener of listeners) listener();
    },
  };
}

test("composes independent native snapshots, keeps old reads pure and unsubscribes", async () => {
  const [scope, destroy] = createScope();
  const a = fakeStorage();
  const b = fakeStorage();
  const alpha = createSchemaWithStorage(slices, () => a.storage);
  const beta = createSchemaWithStorage(slices, () => b.storage);
  const metadata = createSchema({ count: slice.num() });
  const store = createStore({
    scope,
    schema: { default: metadata, alpha, beta },
  });
  expect((await store.run(alpha.ready)).ok).toBe(true);
  expect((await store.run(beta.ready)).ok).toBe(true);
  const initial = store.getState();
  const selectAlpha = createSelector(
    [(state: typeof initial) => state.alpha.items],
    (items) => items.join(","),
  );
  expect(selectAlpha(initial)).toBe("");
  const snapshots: (typeof initial)[] = [];
  store.subscribe(() => snapshots.push(store.getState()));
  try {
    await store.run(function* () {
      yield* alpha.update([alpha.items.add("one"), alpha.items.add("two")]);
    });
    b.external("three");
    b.ping();
    await store.run(function* () {
      yield* metadata.update(metadata.count.increment());
    });

    expect(snapshots).toHaveLength(3);
    const [first, second, third] = snapshots;
    expect(first.alpha.items).toEqual(["one", "two"]);
    expect(first.beta).toBe(initial.beta);
    expect(second.alpha).toBe(first.alpha);
    expect(second.beta.items).toEqual(["three"]);
    expect(third.beta).toBe(second.beta);
    expect(third.alpha).toBe(first.alpha);
    expect(selectAlpha(third)).toBe("one,two");
    expect(selectAlpha(initial)).toBe("");
    expect(selectAlpha.recomputations()).toBe(2);
    expect(store.getState()).toBe(third);
  } finally {
    await destroy();
  }

  expect(a.listenerCount()).toBe(0);
  expect(b.listenerCount()).toBe(0);
  const lastSnapshot = store.getState();
  a.external("after teardown");
  expect(snapshots).toHaveLength(3);
  expect(store.getState()).toBe(lastSnapshot);
});

test("a custom schema needs only defaults and a context slot", async () => {
  const [scope, destroy] = createScope();
  const status = {
    initialState: { status: "idle" },
    snapshotSlot: createSnapshotSlot<{ status: string }>(),
  } satisfies Schema<{ status: string }>;
  const other = createSchema({ count: slice.num() });
  const namespace = "__proto__";
  const store = createStore({
    scope,
    schema: { default: status, [namespace]: other },
  });
  const seen: string[] = [];
  store.subscribe(() => seen.push(store.getState().default.status));
  try {
    const initial = store.getState();
    const updated = await store.run(function* () {
      const slot = yield* expectSnapshotSlot(status.snapshotSlot);
      const snapshot = { status: "ready" };
      slot.replaceSnapshot(snapshot);
      expect(store.getState().default).toBe(snapshot);
      expect(seen).toEqual([]);
      expect(store.getState()[namespace]).toBe(initial[namespace]);
      slot.notify();
    });
    expect(updated.ok).toBe(true);
    const current = store.getState();
    expect(store.getState()).toBe(current);
    expect(seen).toEqual(["ready"]);
    await store.run(() => other.update(other.count.increment()));
    expect(store.getState()[namespace].count).toBe(1);
    expect(current[namespace].count).toBe(0);
    expect(Object.getPrototypeOf(store.getState())).toBe(Object.prototype);
    expect(initial.default.status).toBe("idle");
    expect("update" in store).toBe(false);
  } finally {
    await destroy();
  }
});

test("a nested store cannot use an unregistered schema from its parent", async () => {
  const [scope, destroy] = createScope();
  const schema = createSchema({ count: slice.num() });
  const parent = createStore({ scope, schema });
  const [childScope, destroyChild] = createScope(scope);
  const child = createStore({ scope: childScope, schema: createSchema() });
  try {
    const result = await child.run(() =>
      schema.update(schema.count.increment()),
    );
    expect(result).toMatchObject({
      ok: false,
      error: {
        message: "Cannot update a schema that is not registered in this store.",
      },
    });
    expect(parent.getState().count).toBe(0);
  } finally {
    await destroyChild();
    await destroy();
  }
});

test("actions and unrelated writes run while a native schema opens", async () => {
  const [scope, destroy] = createScope();
  const backend = fakeStorage();
  backend.external("persisted");
  let opened = 0;
  const gate = withResolvers<void>();
  const handled = withResolvers<void>();
  const finished = withResolvers<void>();
  const other = createSchemaWithStorage(slices, () => fakeStorage().storage);
  const metadata = createSchema({ count: slice.num() });
  const schema = createSchemaWithStorage(slices, function* () {
    opened += 1;
    yield* gate.operation;
    return backend.storage;
  });
  const store = createStore({
    scope,
    schema: { default: metadata, slow: schema, other },
    tasks: [
      function* () {
        yield* take("add");
        yield* metadata.update(metadata.count.increment());
        yield* other.update(other.items.add("independent"));
        handled.resolve();
        yield* schema.update(schema.items.add("early"));
        finished.resolve();
      },
    ],
  });
  const snapshots: Snapshot[] = [];
  let last = store.getState().slow;
  store.subscribe(() => {
    const next = store.getState().slow;
    if (next !== last) snapshots.push(next);
    last = next;
  });
  try {
    expect(store.getState().slow).toBe(schema.initialState);
    expect(opened).toBe(1);
    expect(backend.listenerCount()).toBe(0);

    store.dispatch({ type: "add" });
    expect((await store.run(() => handled.operation)).ok).toBe(true);
    expect(store.getState()).toEqual({
      default: { count: 1 },
      other: { items: ["independent"] },
      slow: { items: [] },
    });

    const canceled = store.run(() =>
      schema.update(schema.items.add("canceled")),
    );
    await canceled.halt();
    gate.resolve();
    expect((await store.run(schema.ready)).ok).toBe(true);
    expect((await store.run(() => finished.operation)).ok).toBe(true);
    expect(opened).toBe(1);
    expect(snapshots.map((snapshot) => snapshot.items)).toEqual([
      ["persisted"],
      ["persisted", "early"],
    ]);
    expect(store.getInitialState().slow).toBe(schema.initialState);
    expect(backend.listenerCount()).toBe(1);
  } finally {
    await destroy();
  }
  expect(backend.listenerCount()).toBe(0);
});

test("startup failure rejects only the affected schema's waiters and writes", async () => {
  const [scope, destroy] = createScope();
  let started = false;
  const error = new Error("Storage unavailable");
  const failure = withResolvers<SchemaStorage<Snapshot, Write>>();
  const blocked = withResolvers<SchemaStorage<Snapshot, Write>>();
  const other = createSchemaWithStorage(slices, () => blocked.operation);
  const schema = createSchemaWithStorage(slices, function* () {
    const opening = yield* spawn(() => failure.operation);
    return yield* opening;
  });
  const store = createStore({
    scope,
    schema: { default: schema, other },
    tasks: [
      function* () {
        started = true;
      },
    ],
  });
  try {
    const waiting = store.run(() => schema.update(schema.items.add("no")));
    failure.reject(error);
    expect(await store.run(schema.ready)).toEqual({ ok: false, error });
    expect(await waiting).toEqual({ ok: false, error });
    expect(store.getState().default).toBe(schema.initialState);
    expect(started).toBe(true);
    blocked.resolve(fakeStorage().storage);
    expect((await store.run(other.ready)).ok).toBe(true);
  } finally {
    await destroy();
  }
});

test("closing the store rejects pending readiness", async () => {
  const [scope, destroy] = createScope();
  const [caller, destroyCaller] = createScope();
  const gate = withResolvers<SchemaStorage<Snapshot, Write>>();
  const schema = createSchemaWithStorage(slices, () => gate.operation);
  const store = createStore({ scope, schema });
  try {
    const waiting = caller.run(function* () {
      try {
        yield* store.getScope().expect(schema.snapshotSlot).ready;
      } catch (error) {
        return error;
      }
    });
    await destroy();
    expect(await waiting).toMatchObject({
      message: "Store closed before schema 'default' initialized.",
    });
  } finally {
    await destroyCaller();
  }
});

test("reusing schema definitions keeps writes and notifications local to each store", async () => {
  const [scopeA, destroyA] = createScope();
  const [scopeB, destroyB] = createScope();
  const schema = {
    default: createSchema({ count: slice.num() }),
    list: createSchemaWithStorage(slices, () => fakeStorage().storage),
  };
  const a = createStore({ scope: scopeA, schema });
  const b = createStore({ scope: scopeB, schema });
  await a.run(schema.list.ready);
  await b.run(schema.list.ready);
  const notifications: string[] = [];
  a.subscribe(() => notifications.push("a"));
  b.subscribe(() => notifications.push("b"));
  try {
    const initialB = b.getState();
    await a.run(function* () {
      yield* schema.default.update(schema.default.count.increment());
      yield* schema.list.update(schema.list.items.add("a"));
    });
    expect(b.getState()).toBe(initialB);
    await b.run(() => schema.list.update(schema.list.items.add("b")));
    expect(a.getState()).toEqual({
      default: { count: 1 },
      list: { items: ["a"] },
    });
    expect(b.getState()).toEqual({
      default: { count: 0 },
      list: { items: ["b"] },
    });
    expect(notifications).toEqual(["a", "a", "b"]);
  } finally {
    await destroyA();
    await destroyB();
  }
});

test("one native schema has a flat snapshot and no Immer write API", async () => {
  const [scope, destroy] = createScope();
  const { storage } = fakeStorage();
  const schema = createSchemaWithStorage(slices, () => storage);
  const store = createStore({ scope, schema });
  try {
    await store.run(() => schema.update(schema.items.add("one")));
    expect(store.getState().items).toEqual(["one"]);
    expect(store.getInitialState().items).toEqual([]);
    // @ts-expect-error Native writes only go through the schema.
    const unsupported = () => store.update(() => {});
    void unsupported;
  } finally {
    await destroy();
  }
});

function typecheckOnly() {
  const { storage } = fakeStorage();
  const schema = createSchemaWithStorage(slices, () => storage);
  const immer = createSchema({ count: slice.num() });
  // @ts-expect-error An Immer updater cannot write to a native List.
  schema.update(immer.count.increment());
  // @ts-expect-error A native write cannot update an Immer schema.
  immer.update(schema.items.add("wrong"));
  // @ts-expect-error Immer slice actions are not declared as native writes.
  createSchemaWithStorage({ items: slice.num() }, () => storage);
  createSchemaWithStorage(slices, () => ({
    ...storage,
    // @ts-expect-error Snapshot returned by backend must match the read shape.
    getSnapshot: () => ({ items: 0 }),
  }));
}
void typecheckOnly;

test("native and Immer selectors bind the same registry paths without changing shared slices", () => {
  const snapshot = { items: ["first", "second"] };
  const backend = fakeStorage();
  const items = {
    ...slices.items("items"),
    selectAt: (state: Snapshot, index: number) => state.items[index],
  };
  const fields = { items: () => items };
  const flat = createSchemaWithStorage(fields, () => backend.storage);
  const native = createSchemaWithStorage(fields, () => backend.storage, {
    namespace: "list",
  });
  const defaults = { items: ["Immer"] };
  const immer = createSchema(
    { items: slice.any(defaults.items) },
    { namespace: "default" },
  );
  const root = { default: defaults, list: snapshot };

  expect(flat.items.selectAt(snapshot, 0)).toBe("first");
  expect(native.items.selectAt(root, 1)).toBe("second");
  expect(immer.items.select(root)).toBe(defaults.items);
  expect(items.selectAt(snapshot, 0)).toBe("first");
  function checkTypes() {
    // @ts-expect-error Namespaced selectors require the registry snapshot.
    native.items.selectAt(snapshot, 0);
    // @ts-expect-error Namespacing must preserve selector arguments.
    native.items.selectAt(root, "0");
  }
  void checkTypes;
});

test("checks the whole command batch before passing values to the active binding", async () => {
  interface ItemWrites {
    add(item: string): { item: string };
  }
  const writes: ItemWrites = { add: (item) => ({ item }) };
  const fields = {
    items: (name: string) => ({
      name,
      schema: "items",
      initialState: empty,
      writes,
      select: (s: Snapshot) => () => s.items,
    }),
  };
  function open(): SchemaStorage<Snapshot, { item: string }> {
    let snapshot: Snapshot = { items: [] };
    let notify = () => {};
    return {
      getSnapshot: () => snapshot,
      subscribe(listener) {
        notify = listener;
        listener();
        return () => {
          notify = () => {};
        };
      },
      *write(commands) {
        snapshot = {
          items: [...snapshot.items, ...commands.map((c) => c.item)],
        };
        notify();
      },
    };
  }
  const schema = createSchemaWithStorage(fields, open);
  const other = createSchemaWithStorage(fields, open);
  const [scope, destroy] = createScope();
  const [second, destroySecond] = createScope();
  try {
    const a = createStore({ schema, scope });
    const b = createStore({ schema, scope: second });
    const first = schema.items.add("one");
    expect(
      await a.run(() => schema.update([first, other.items.add("two")])),
    ).toMatchObject({ ok: false });
    expect(a.getState().items).toEqual([]);
    const batch = [first, schema.items.add("three")] as const;
    expect((await a.run(() => schema.update(batch))).ok).toBe(true);
    expect((await b.run(() => schema.update(first))).ok).toBe(true);
    expect(schema.items.select(a.getState())()).toEqual(["one", "three"]);
    expect(b.getState().items).toEqual(["one"]);
  } finally {
    await destroy();
    await destroySecond();
  }
  function checkCommands() {
    // @ts-expect-error Grouped factories own their commands.
    schema.update({ item: "raw" });
    // @ts-expect-error Commands must match the adapter even before calling update.
    createSchemaWithStorage(fields, () => fakeStorage().storage);
    const wrongKey = createSchemaWithStorage({ other: fields.items }, () => ({
      ...open(),
      getSnapshot: () => ({ other: empty }),
    }));
    // @ts-expect-error A different field does not belong to this schema.
    schema.update(wrongKey.other.add("wrong"));
  }
  void checkCommands;
});

test("a failed first snapshot disconnects its subscription immediately", async () => {
  const backend = fakeStorage();
  const schema = createSchemaWithStorage(slices, () => ({
    ...backend.storage,
    getSnapshot(): Snapshot {
      throw new Error("Invalid snapshot");
    },
  }));
  const [scope, destroy] = createScope();
  try {
    const store = createStore({ schema, scope });
    expect(await store.run(schema.ready)).toMatchObject({
      ok: false,
      error: { message: "Invalid snapshot" },
    });
    expect(backend.listenerCount()).toBe(0);
    backend.ping();
  } finally {
    await destroy();
  }
});
