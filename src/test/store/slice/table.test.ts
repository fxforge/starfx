import { updateStore } from "../../../store/fx.js";
import { createSchema } from "../../../store/schema/index.js";
import { createTable, table } from "../../../store/slice/table.js";
import { createStore } from "../../../store/store.js";
import { expect, test } from "../../../test.js";

type TUser = {
  id: number;
  user: string;
};

const NAME = "table";
const empty = { id: 0, user: "" };
const slice = createTable<TUser>({
  name: NAME,
  empty,
});
const schema = createSchema({ [NAME]: slice });

const first = { id: 1, user: "A" };
const second = { id: 2, user: "B" };
const third = { id: 3, user: "C" };

test("sets up a table", async () => {
  const store = createStore({ schema });

  await store.run(function* () {
    yield* updateStore(slice.set({ [first.id]: first }));
  });
  expect(store.getState()[NAME]).toEqual({ [first.id]: first });
});

test("adds a row", async () => {
  const store = createStore({ schema });

  await store.run(function* () {
    yield* updateStore(slice.set({ [second.id]: second }));
  });
  expect(store.getState()[NAME]).toEqual({ 2: second });
});

test("removes a row", async () => {
  const namedSlice = table<TUser>({
    initialState: { [first.id]: first, [second.id]: second },
  })(NAME);
  const schema = createSchema({
    [NAME]: namedSlice,
  });
  const store = createStore({ schema });

  await store.run(function* () {
    yield* updateStore(namedSlice.remove(["1"]));
  });
  expect(store.getState()[NAME]).toEqual({ [second.id]: second });
});

test("updates a row", async () => {
  const store = createStore({ schema });
  await store.run(function* () {
    const updated = { id: second.id, user: "BB" };
    yield* updateStore(slice.patch({ [updated.id]: updated }));
  });
  expect(store.getState()[NAME]).toEqual({
    [second.id]: { ...second, user: "BB" },
  });
});

test("gets a row", async () => {
  const store = createStore({ schema });
  await store.run(function* () {
    yield* updateStore(
      slice.add({ [first.id]: first, [second.id]: second, [third.id]: third }),
    );
  });

  const row = slice.selectById(store.getState(), { id: "2" });
  expect(row).toEqual(second);
});

test("when the record doesnt exist, it returns empty record", () => {
  const store = createStore({ schema });

  const row = slice.selectById(store.getState(), { id: "2" });
  expect(row).toEqual(empty);
});

test("findById applies the empty factory without changing list lookups", () => {
  let calls = 0;
  const tbl = table<number>({
    empty: () => ++calls,
    initialState: { zero: 0, count: 4 },
  })("counts");
  const state = { counts: tbl.initialState };

  expect(tbl.empty).toBe(1);
  expect(tbl.findById(state.counts, { id: "missing" })).toBe(2);
  expect(tbl.selectById(state, { id: "zero" })).toBe(3);
  expect(
    tbl.findByIds(state.counts, { ids: ["zero", "missing", "count"] }),
  ).toEqual([4]);
  expect(tbl.selectTableAsList(state)).toEqual([4]);
});

test("merge appends to existing array fields and replaces scalars", async () => {
  const schema = createSchema({
    users: table({ initialState: { user: { name: "A", roles: ["admin"] } } })(
      "users",
    ),
  });
  const store = createStore({ schema });

  const result = await store.run(() =>
    schema.update(
      schema.users.merge({ user: { name: "B", roles: ["editor"] } }),
    ),
  );
  expect(result.ok).toBe(true);
  expect(store.getState().users).toEqual({
    user: { name: "B", roles: ["admin", "editor"] },
  });
});

test("gets all rows", async () => {
  const store = createStore({ schema });
  const data = { [first.id]: first, [second.id]: second, [third.id]: third };
  await store.run(function* () {
    yield* updateStore(slice.add(data));
  });
  expect(store.getState()[NAME]).toEqual(data);
});

// checking types of `result` here
test("with empty", async () => {
  const tbl = table<TUser>({ empty: first })("users");
  const schema = createSchema({
    users: tbl,
  });
  const store = createStore({ schema });

  expect(tbl.empty).toEqual(first);
  await store.run(function* () {
    yield* updateStore(tbl.set({ [first.id]: first }));
  });
  expect(tbl.selectTable(store.getState())).toEqual({
    [first.id]: first,
  });
  const result = tbl.selectById(store.getState(), { id: 1 });
  expect(result).toEqual(first);
});

// checking types of `result` here
test("with no empty", async () => {
  const tbl = table<TUser>()("users");
  const schema = createSchema({
    users: tbl,
  });
  const store = createStore({ schema });

  expect(tbl.empty).toEqual(undefined);
  await store.run(function* () {
    yield* updateStore(tbl.set({ [first.id]: first }));
  });
  expect(tbl.selectTable(store.getState())).toEqual({
    [first.id]: first,
  });
  const result = tbl.selectById(store.getState(), { id: 1 });
  expect(result).toEqual(first);
});
