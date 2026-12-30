---
title: Store
description: An immutable store that acts like a reactive, in-memory database
---

Features:

- A single, global javascript object
- Reactive
- Normalized
- Acts like a database

We love `redux`. We know it gets sniped for having too much boilerplate when
alternatives like `zustand` and `react-query` exist that cut through the
ceremony of managing state. However, `redux` was never designed to be easy to
use; it was designed to be scalable, debuggable, and maintainable. Yes, setting
up a `redux` store is work, but that is in an effort to serve its
maintainability.

Having said that, the core abstraction in `redux` is a reducer. Reducers were
originally designed to contain isolated business logic for updating sections of
state (also known as state slices). They were also designed to make it easier to
sustain state immutability.

Fast forward to `redux-toolkit` and we have `createSlice` which leverages
`immer` under-the-hood to ensure immutability. So we no longer need reducers for
immutability.

Further, we argue, placing the business logic for updating state inside reducers
(via switch-cases) makes understanding business logic harder. Instead of having
a single function that updates X state slices, we have X functions (reducers)
that we need to piece together in our heads to understand what is being updated
when an action is dispatched.

With all of this in mind, `starfx` takes all the good parts of `redux` and
removes the need for reducers entirely. We still have a single state object that
contains everything from API data, UX, and a way to create memoized functions
(e.g. [selectors](/selectors)). We maintain immutability (using
[immer](https://github.com/immerjs/immer)) and also have a middleware system to
extend it.

Finally, we bring the utility of creating a schema (like [zod](https://zod.dev)
or a traditional database) to make it plainly obvious what the state shape looks
like as well as reusable utilities to make it easy to update and query state.

This gets us closer to treating our store like a traditional database while
still being flexible for our needs on the FE.

```ts
import { createApi, createSchema, createStore, mdw, select, slice } from "starfx";

interface User {
  id: string;
  name: string;
}

// app-wide database for ui, api data, or anything that needs reactivity
const schema = createSchema({
  cache: slice.table(),
  loaders: slice.loaders(),
  users: slice.table<User>(),
});
type WebState = typeof schema.initialState;

const api = createApi();
api.use(mdw.api({ schema }));
api.use(api.routes());
api.use(mdw.fetch({ baseUrl: "https://api.example.com" }));

// just a normal endpoint
const fetchUsers = api.get<never, User[]>(
  "/users",
  function* (ctx, next) {
    // make the http request
    yield* next();

    // ctx.json is a Result type that either contains the http response
    // json data or an error
    if (!ctx.json.ok) {
      return;
    }

    const { value } = ctx.json;
    const users = value.reduce<Record<string, User>>((acc, user) => {
      acc[user.id] = user;
      return acc;
    }, {});

    // update the store and trigger a re-render in react
    yield* schema.update(schema.users.add(users));

    // User[]
    const allUsers = yield* select(schema.users.selectTableAsList);
    // User
    const user = yield* select(
      (state) => schema.users.selectById(state, { id: "1" }),
    );
  },
);

const store = createStore({ schema, tasks: [api.register] });
store.dispatch(fetchUsers());
```

Use `tasks` to register APIs and other long-lived operations at startup.
`store.run()` is useful when you need to run an operation directly in the
store's scope, for example in a test.

# Schema-owned storage

Use `createSchema` for Immer or `createSchemaWithStorage(slices, open)` for storage
that publishes its own immutable snapshots. Both constructors bind slice
factories to the keys of the slice map. You can also pass already constructed
slices whose names match their keys.

## Reading from a registry

Slice selectors take the local snapshot. React Redux and StarFX's `select`
pass the root snapshot. Use `scopeSelectors` once at the registry boundary
to compose a path with any local selector, including selectors with arguments.

```ts
const ui = createSchema({ counter: slice.num() });
const plan = createSchema({ accounts: slice.table<Account>() });
const store = createStore({ schema: { default: ui, plan } });

type Root = ReturnType<typeof store.getState>;
const fromPlan = scopeSelectors((state: Root) => state.plan);
const selectAccount = fromPlan(plan.accounts.selectById);
const selectAccounts = fromPlan(plan.accounts.selectTableAsList);

const account = selectAccount(store.getState(), { id: "checking" });
// In a component, useSelector(selectAccounts)
// In a thunk, yield* select(selectAccount, { id: "checking" })
```

The same declaration can be used in a flat store or registered under another
key in a different store. Selectors always read the snapshot they receive.
React hooks don't inspect the registry. In a registry, compose the selector
with its state path in application code, as in the example above.

## Opening native storage

`createSchemaWithStorage` is experimental and may change in a future release.

The second argument to `createSchemaWithStorage` is a factory. It receives the
initial state derived from the slices and the store's Effection scope. Return
storage directly or yield an Effection operation that finishes restoring data
before returning storage.

```ts
type Append = { text: string };
type Notes = { notes: readonly string[] };

function openNotes(initial: Notes): SchemaStorage<Notes, Append> {
  let snapshot = initial;
  let notify = () => {};
  return {
    getSnapshot: () => snapshot,
    subscribe(listener) {
      notify = listener;
      return () => { notify = () => {}; };
    },
    *write(batch) {
      const added = batch.map((command) => command.text);
      snapshot = { notes: [...snapshot.notes, ...added] };
      notify();
    },
  };
}

const slices = {
  notes: (name) => ({
    name,
    schema: "notes",
    initialState: [] as readonly string[],
    select: (state: Notes) => state.notes,
    append: (text: string): Append => ({ text }),
  }),
} satisfies SliceDefinitionMap;
const schema = createSchemaWithStorage(slices, openNotes);

const store = createStore({ schema });
await store.run(() => schema.update([
  schema.notes.append("first"),
  schema.notes.append("second"),
]));
```

StarFX opens storage once per store, subscribes to changes and publishes the
first snapshot. Return the same snapshot reference until data changes. Call
the listener after local writes and external changes. StarFX skips unchanged
snapshots, keeps other registry entries stable and unsubscribes when the store
scope closes. The [Yjs example](../../examples/yjs/src/store/schema.ts) shows
how to handle peer updates and local transactions.

`schema.update` accepts a single write or a readonly array and returns an
operation that completes with `void`. Storage receives a batch in order. Its
`write` method defines the write type, validation, ownership checks and
transaction guarantees. Arrays represent batches, so wrap array payloads in
a command object. Native storage handles its own durability. Immer middleware
and patches apply to Immer updates.

Native writes wait for their own storage to open. Before reading restored data
in a thunk, use `yield* schema.ready()`. Restore directly into storage during opening. Calling the same schema's
`update` inside `open` would wait on itself.

## Custom registration

For lower-level integrations, a schema can provide just `initialState` and
`createSnapshotSlot<State>()` as its `snapshotSlot`. The store registers
a slot in its own scope before running the optional `initialize` operation.
Use `yield* expectSnapshotSlot(schema.snapshotSlot)` to access the slot.
`replaceSnapshot(next)` makes the snapshot readable immediately and `notify()`
can be batched separately. The slot's `ready` operation waits for initialization.
Give each store its own scope.

# How to update state

For Immer, use `schema.update`, `store.update`, or `updateStore`:

```ts
import { updateStore } from "starfx";

function*() {
  // good types
  yield* schema.update([/* ... */]);
  // no types
  yield* updateStore([/* ... */]);
}
```

`schema.update` has the highest type safety because it knows your state shape.
It rejects writes generated by another schema, even when both schemas have the
same slice key. `updateStore` is more generic and the user will have to provide
types to it manually. In a registry, `store.update` and `updateStore` target
the default Immer namespace. Use the named schema's
`update` for other namespaces.

# Updater function

An Immer schema's `update` expects one or many state updater functions. An updater function
receives the state as a function parameter. Any mutations to the `state`
parameter will be applied to the app's state using
[immer](https://github.com/immerjs/immer).

```ts
type StoreUpdater<S extends AnyState> = (s: S) => S | void;
```

> It is highly recommended you read immer's doc on
> [update patterns](https://immerjs.github.io/immer/update-patterns) because
> there are limitations to understand.

Here's a simple updater function that increments a counter:

```ts
function* inc() {
  yield* schema.update((state) => {
    state.counter += 1;
  });
}
```

Since the `update` function accepts an array, it's important to know that we
just run those functions by iterating through that array.

In fact, our store's core state management can _essentially_ be reduced to this:

```ts
import { produce } from "immer";

function createStore(initialState = {}) {
  let state = initialState;

  function update(updaters) {
    const nextState = produce(state, (draft) => {
      updaters.forEach((updater) => updater(draft));
    });
    state = nextState;
  }

  return {
    getState: () => state,
    update,
  };
}
```

# Updating state from view

You cannot directly update state from the view, users can only manipulate state
from a thunk, endpoint, or a delimited continuation.

This is a design decision that forces everything to route through our
[controllers](/controllers).

However, it is very easy to create a controller to do simple tasks like updating
state:

```ts
import type { StoreUpdater } from "starfx";

const updater = thunks.create<StoreUpdater[]>("update", function* (ctx, next) {
  yield* updateStore(ctx.payload);
  yield* next();
});

store.dispatch(
  updater([
    schema.users.add({ [user1.id]: user }),
  ]),
);
```
