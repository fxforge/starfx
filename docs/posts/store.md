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
import { createSchema, createStore, select, slice } from "starfx";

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

Use `createSchema` for Immer, or `createNativeSchema` for a backend with its
own transactions. Pass the resulting schema directly to `createStore`. A
registry combines independent snapshots and must include a `default` entry.
That entry can be any schema. Immer-backed helpers such as `store.update`,
`updateStore`, and the built-in cache and loader writes need an Immer default.

```ts
const ui = createSchema({ counter: slice.num() }, { namespace: "default" });
const store = createStore({ schema: { default: ui, folders: yjsSchema } });
// store.getState() is { default: { counter: 0 }, folders: ... }
```

`createStore` seeds the initial snapshot from each schema's `initialState` and
installs its typed `snapshotSlot` in plain Effection context. A custom schema
only needs defaults and `createSnapshotSlot<State>()`.
Its operations can use `yield* expectSnapshotSlot(schema.snapshotSlot)` to
read or replace that schema's snapshot. `replaceSnapshot(next)` makes new state
readable immediately; `notify()` can be batched separately. A caller-supplied
scope should belong to just one store.

Use `createNativeSchema(slices, open)` if you also want typed `schema.update()`
and slice helpers. The store automatically runs the schema's initializer after
setting up context. `open(initial, scope)` can return the adapter directly or
yield an Effection operation that prepares it, for example by restoring a
persisted document. The schema publishes the first snapshot and observes later
changes until the store scope ends. Startup tasks run alongside schema
initialization; StarFX does not buffer actions during startup.

`schema.update()` waits for that native schema to open. If a handler needs the
restored snapshot to decide what to write, call `yield* schema.ready()` before
reading it. From JavaScript, await `store.run(schema.ready)` and check its
result before mounting a view that needs that snapshot. A failed open rejects
waits and writes for that schema without blocking unrelated tasks or schemas.
For custom startup without `createNativeSchema`, the registered snapshot slot
exposes the same schema-local wait as `slot.ready`. A custom `initialize`
callback runs without `this`; use a closure or the active store context.

An adapter can start reading persisted data during `open` and finish applying
it before returning. This lets independent reads overlap without exposing a
document to writes that the initial restore could overwrite. Restore directly
into the backend here; calling the same schema's `update()` during its `open`
would wait on itself. The adapter returns `getSnapshot`, `subscribe`, and
`write`. Immer is writable immediately; if you run its optional `rehydrate()`
task, coordinate any work that needs the hydrated state with that task.
In the [Yjs adapter](../../examples/yjs/src/store/schema.ts),
`subscribe` observes local and peer changes, and `write` runs a list of typed
operations in one Yjs transaction. The native adapter can still use a single
`subscribe(listener)` callback: `createNativeSchema` forwards the new snapshot
and notifies the store together. StarFX reuses unchanged namespace references
and never puts native snapshots through Immer. Selectors read only their input;
an old snapshot remains an old snapshot. Use `createStore({ schema: yjsSchema })`
for a flat snapshot, or a registry for namespaced snapshots.

The adapter owns native synchronization and durability. Immer middleware remains
available for its existing patch, batching and persistence pipeline. Native
events do not go through that middleware.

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
`updateStore` is more generic and the user will have to provide types to it
manually. In a registry, `store.update` and `updateStore` target the default
Immer namespace. Use the named schema's `update` for other namespaces.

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
