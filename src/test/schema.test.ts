import {
  createSchema,
  createStore,
  select,
  slice,
  updateStore,
} from "../store/index.js";
import { expect, test } from "../test.js";

interface User {
  id: string;
  name: string;
}
interface UserWithRoles extends User {
  roles: string[];
}

const emptyUser = { id: "", name: "" };

test("schema binds slice definitions to their map keys", () => {
  const schema = createSchema({
    count: slice.num(3),
    label: slice.str("initial"),
  });

  expect(schema.count.name).toBe("count");
  expect(schema.label.name).toBe("label");
  expect(() => createSchema({ count: slice.num(0)("different") })).toThrow(
    'Slice key "count" does not match its bound name "different".',
  );
});

test("schema selectors read the local snapshot and slice writes stay unchanged", async () => {
  const metadata = createSchema({
    users: slice.table<User>({ initialState: { first: emptyUser } }),
  });
  const store = createStore({ schema: { default: createSchema(), metadata } });
  const before = store.getState();
  const user = { id: "first", name: "Updated" };

  const result = await store.run(() =>
    metadata.update(metadata.users.add({ first: user })),
  );
  expect(result.ok).toBe(true);
  expect(
    metadata.users.selectById(store.getState().metadata, { id: "first" }),
  ).toEqual(user);
  expect(metadata.users.selectById(before.metadata, { id: "first" })).toEqual(
    emptyUser,
  );
});

test("slice writes require their own key and compatible row type", async () => {
  const schema = createSchema({
    users: slice.table<UserWithRoles>(),
    count: slice.num(),
  });
  const store = createStore({ schema });
  const other = createSchema({
    users: slice.table<User>(),
    total: slice.num(),
  });
  const unexpected = slice.loaders()("loaders");
  const missing = other.total.increment();

  function checkTypes() {
    // @ts-expect-error A numeric write to another slice is not a write to count.
    schema.update(missing);
    // @ts-expect-error The row type under the same key does not match.
    schema.update(other.users.add({ user: emptyUser }));
    // @ts-expect-error Built-in loader writes are not universal.
    schema.update(unexpected.start({ id: "request" }));
    // @ts-expect-error The store-level method accepts raw draft callbacks only.
    store.update(missing);
  }
  void checkTypes;

  const result = await store.run(() =>
    schema.update([
      schema.users.add({ user: { ...emptyUser, roles: [] } }),
      schema.count.increment(),
    ]),
  );
  expect(result.ok).toBe(true);
  const prior = store.getState();
  // The legacy context helper cannot check the active schema at compile time.
  const rejected = await store.run(() => updateStore(missing));
  expect(rejected).toMatchObject({
    ok: false,
    error: { message: expect.stringContaining("unregistered slice: total") },
  });
  expect(store.getState()).toBe(prior);
});

test("default schema", async () => {
  const schema = createSchema();
  const store = createStore({ schema });

  expect(store.getState()).toEqual({
    cache: {},
    loaders: {},
  });

  await store.run(function* () {
    yield* schema.update(schema.loaders.start({ id: "1" }));
    yield* schema.update(schema.cache.add({ "1": true }));
  });

  expect(schema.cache.selectTable(store.getState())).toEqual({
    "1": true,
  });
  expect(schema.loaders.selectById(store.getState(), { id: "1" }).status).toBe(
    "loading",
  );
});

test("general types and functionality", async () => {
  expect.assertions(8);
  const db = createSchema({
    users: slice.table<User>({
      initialState: { "1": { id: "1", name: "wow" } },
      empty: emptyUser,
    })("users"),
    token: slice.str()("token"),
    counter: slice.num()("counter"),
    dev: slice.any<boolean>(false)("dev"),
    currentUser: slice.obj<User>(emptyUser)("currentUser"),
    cache: slice.table({ empty: {} })("cache"),
    loaders: slice.loaders()("loaders"),
  });
  const store = createStore({ schema: db });

  expect(store.getState()).toEqual({
    users: { "1": { id: "1", name: "wow" } },
    token: "",
    counter: 0,
    dev: false,
    currentUser: { id: "", name: "" },
    cache: {},
    loaders: {},
  });
  const userMap = db.users.selectTable(store.getState());
  expect(userMap).toEqual({ "1": { id: "1", name: "wow" } });

  await store.run(function* () {
    yield* db.update([
      db.users.add({ "2": { id: "2", name: "bob" } }),
      db.users.patch({ "1": { name: "zzz" } }),
    ]);

    const users = yield* select(db.users.selectTable);
    expect(users).toEqual({
      "1": { id: "1", name: "zzz" },
      "2": { id: "2", name: "bob" },
    });

    yield* db.update(db.counter.increment());
    const counter = yield* select(db.counter.select);
    expect(counter).toBe(1);

    yield* db.update(db.currentUser.update({ key: "name", value: "vvv" }));
    const curUser = yield* select(db.currentUser.select);
    expect(curUser).toEqual({ id: "", name: "vvv" });

    yield* db.update(db.loaders.start({ id: "fetch-users" }));
    const fetchLoader = yield* select(db.loaders.selectById, {
      id: "fetch-users",
    });
    expect(fetchLoader.id).toBe("fetch-users");
    expect(fetchLoader.status).toBe("loading");
    expect(fetchLoader.lastRun).not.toBe(0);
  });
});

test("can work with a nested object", async () => {
  expect.assertions(3);
  const db = createSchema({
    currentUser: slice.obj<UserWithRoles>({ id: "", name: "", roles: [] })(
      "currentUser",
    ),
    cache: slice.table({ empty: {} })("cache"),
    loaders: slice.loaders()("loaders"),
  });
  const store = createStore({ schema: db });
  await store.run(function* () {
    yield* db.update(db.currentUser.update({ key: "name", value: "vvv" }));
    const curUser = yield* select(db.currentUser.select);
    expect(curUser).toEqual({ id: "", name: "vvv", roles: [] });

    yield* db.update(db.currentUser.update({ key: "roles", value: ["admin"] }));
    const curUser2 = yield* select(db.currentUser.select);
    expect(curUser2).toEqual({ id: "", name: "vvv", roles: ["admin"] });

    yield* db.update(
      db.currentUser.update({ key: "roles", value: ["admin", "users"] }),
    );
    const curUser3 = yield* select(db.currentUser.select);
    expect(curUser3).toEqual({
      id: "",
      name: "vvv",
      roles: ["admin", "users"],
    });
  });
});
