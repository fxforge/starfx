import {
  createScope,
  createThunks,
  type Operation,
  parallel,
  put,
  type Result,
  resource,
  sleep,
  take,
} from "../index.js";
import {
  createSchema,
  createStore,
  registerResource,
  StoreContext,
  StoreUpdateContext,
  slice,
  updateStore,
} from "../store/index.js";
import { describe, expect, test } from "../test.js";

interface User {
  id: string;
  name: string;
}

interface State {
  users: { [key: string]: User };
  theme: string;
  token: string;
  dev: boolean;
}

function findUserById(state: State, { id }: { id: string }) {
  return state.users[id];
}

function findUsers(state: State) {
  return state.users;
}

interface UpdateUserProps {
  id: string;
  name: string;
}

const updateUser =
  ({ id, name }: UpdateUserProps) =>
  (state: State) => {
    // use selectors to find the data you want to mutate
    const user = findUserById(state, { id });
    user.name = name;

    // different ways to update a `zod` record
    const users = findUsers(state);
    users[id].name = name;

    // biome-ignore lint/suspicious/noExplicitAny: test-only
    (users as any)[2] = undefined;
    users[3] = { id: "", name: "" };

    // or mutate state directly without selectors
    state.dev = true;
  };

const testSchema = (initialState: Partial<State> = {}) => {
  return createSchema({
    users: slice.table<User>({ initialState: initialState.users ?? {} })(
      "users",
    ),
    theme: slice.str(initialState.theme ?? "")("theme"),
    token: slice.str(initialState.token ?? "")("token"),
    dev: slice.any<boolean>(initialState.dev ?? false)("dev"),
  });
};

test("update store and receives update from channel `StoreUpdateContext`", async () => {
  expect.assertions(1);
  const [scope] = createScope();
  const schema = createSchema({
    users: slice.table<User>({
      initialState: {
        1: { id: "1", name: "testing" },
        2: { id: "2", name: "wow" },
      },
    })("users"),
    dev: slice.any(false)("dev"),
  });
  createStore({ scope, schema });
  let store: { getState(): unknown } | undefined;
  await scope.run(function* (): Operation<Result<void>[]> {
    const result = yield* parallel([
      function* () {
        store = yield* StoreContext.expect();
        const chan = yield* StoreUpdateContext.expect();
        const msgList = yield* chan;
        yield* msgList.next();
      },
      function* () {
        // TODO we may need to consider how to handle this, is it a breaking change?
        yield* sleep(0);
        yield* updateStore<State>(updateUser({ id: "1", name: "eric" }));
      },
    ]);
    return yield* result;
  });
  expect(store?.getState()).toEqual({
    users: { 1: { id: "1", name: "eric" }, 3: { id: "", name: "" } },
    dev: true,
  });
});

test("update store and receives update from `subscribe()`", async () => {
  expect.assertions(1);
  const schema = testSchema({
    users: { 1: { id: "1", name: "testing" }, 2: { id: "2", name: "wow" } },
  });
  const store = createStore({ schema });

  store.subscribe(() => {
    expect(store.getState()).toEqual({
      users: { 1: { id: "1", name: "eric" }, 3: { id: "", name: "" } },
      dev: true,
      theme: "",
      token: "",
    });
  });

  await store.run(function* () {
    yield* updateStore<State>(updateUser({ id: "1", name: "eric" }));
  });
});

test("emit Action and update store", async () => {
  expect.assertions(1);
  const schema = testSchema({
    users: { 1: { id: "1", name: "testing" }, 2: { id: "2", name: "wow" } },
  });
  const store = createStore({ schema });

  await store.run(function* (): Operation<void> {
    const result = yield* parallel([
      function* (): Operation<void> {
        const action = yield* take<UpdateUserProps>("UPDATE_USER");
        yield* updateStore<State>(updateUser(action.payload));
      },
      function* () {
        // TODO we may need to consider how to handle this, is it a breaking change?
        yield* sleep(0);
        yield* put({ type: "UPDATE_USER", payload: { id: "1", name: "eric" } });
      },
    ]);
    yield* result;
  });

  expect(store.getState()).toEqual({
    users: { 1: { id: "1", name: "eric" }, 3: { id: "", name: "" } },
    theme: "",
    token: "",
    dev: true,
  });
});

test("resets store", async () => {
  expect.assertions(2);
  const schema = testSchema({
    users: { 1: { id: "1", name: "testing" }, 2: { id: "2", name: "wow" } },
  });
  const store = createStore({ schema });

  await store.run(function* () {
    yield* store.update((s) => {
      s.users = { 3: { id: "3", name: "hehe" } };
      s.dev = true;
      s.theme = "darkness";
    });
  });

  expect(store.getState()).toEqual({
    users: { 3: { id: "3", name: "hehe" } },
    theme: "darkness",
    token: "",
    dev: true,
  });

  await store.run(() => store.reset(["users"]));

  expect(store.getState()).toEqual({
    users: { 3: { id: "3", name: "hehe" } },
    dev: false,
    theme: "",
    token: "",
  });
});

describe(".registerResource", () => {
  function guessAge(): Operation<{ guess: number; cumulative: null | number }> {
    return resource(function* (provide) {
      let cumulative = 0 as null | number;
      try {
        yield* provide({
          get guess() {
            const random = Math.floor(Math.random() * 100);
            if (cumulative !== null) cumulative += random;
            return random;
          },
          get cumulative() {
            return cumulative;
          },
        });
      } finally {
        cumulative = null;
      }
    });
  }

  test("expects resource", async () => {
    expect.assertions(1);

    const thunk = createThunks();
    thunk.use(thunk.routes());
    const [scope] = createScope();
    const TestContext = registerResource("test:context", guessAge());
    const store = createStore({
      scope,
      schema: createSchema(),
      tasks: [TestContext.initialize, thunk.register],
    });
    let acc = "bla";
    const action = thunk.create("/users", function* (_payload, next) {
      const c = yield* TestContext.get();
      if (c) acc += "b";
      next();
    });

    await store.run(function* (): Operation<void> {
      store.dispatch(action());
    });

    expect(acc).toBe("blab");
  });

  test("uses resource", async () => {
    expect.assertions(2);

    const thunk = createThunks();
    thunk.use(thunk.routes());
    const [scope] = createScope();
    const TestContext = registerResource("test:context", guessAge());
    const store = createStore({
      scope,
      schema: createSchema(),
      tasks: [TestContext.initialize, thunk.register],
    });
    let guess = 0;
    let acc = 0;
    const action = thunk.create("/users", function* (_payload, next) {
      const c = yield* TestContext.expect();
      guess += c.guess;
      acc += c.cumulative ?? 0;
      next();
    });

    await store.run(function* (): Operation<void> {
      store.dispatch(action());
    });

    expect(guess).toBeGreaterThan(0);
    expect(acc).toEqual(guess);
  });
});
