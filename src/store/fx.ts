import type { Operation, Result } from "effection";
import { createApi } from "effection/experimental";
import type { Immutable } from "immer";
import { getIdFromAction, take } from "../action.js";
import { parallel, safe } from "../fx/index.js";
import type { ThunkAction } from "../query/index.js";
import type {
  ActionFn,
  ActionFnWithPayload,
  AnyState,
  LoaderState,
} from "../types.js";
import { expectStore } from "./context.js";
import type { LoaderOutput } from "./slice/loaders.js";
import type { StoreUpdater, UpdaterCtx } from "./types.js";

interface StoreUpdateApi {
  updateStore<S extends AnyState>(
    updater: StoreUpdater<S> | StoreUpdater<S>[],
  ): Operation<UpdaterCtx<S>>;
}

const storeUpdateApi = createApi<StoreUpdateApi>("starfx:store-update", {
  *updateStore<S extends AnyState>(
    updater: StoreUpdater<S> | StoreUpdater<S>[],
  ): Operation<UpdaterCtx<S>> {
    const store = yield* expectStore();
    if (!store.update) {
      throw new Error(
        "This store has no draft update API. Use schema.update().",
      );
    }
    const result = yield* store.update(
      // biome-ignore lint/nursery/noUnsafeTypeAssertion: store context erases the caller's state shape.
      updater as StoreUpdater<AnyState> | StoreUpdater<AnyState>[],
    );
    // biome-ignore lint/nursery/noUnsafeTypeAssertion: the generic API preserves the caller's result shape.
    return result as UpdaterCtx<S>;
  },
});
export default storeUpdateApi;

/**
 * Apply a store updater within the current store context.
 *
 * @remarks
 * This is one of three ways to update state in starfx. The recommended approach
 * is to use `schema.update()` which provides full type safety. This function is
 * more generic and requires manual type annotation.
 *
 * Updater functions receive an `immer` draft and can mutate it directly.
 * Any mutations are captured and applied immutably to the real state.
 *
 * @typeParam S - Root state shape.
 * @param updater - Updater function or array of updaters to apply.
 * @returns The update context produced by the store.
 *
 * @see {@link https://immerjs.github.io/immer/update-patterns | Immer update patterns}
 *
 * @example Basic counter increment
 * ```ts
 * function* inc() {
 *   yield* updateStore((state) => {
 *     state.counter += 1;
 *   });
 * }
 * ```
 *
 * @example Using schema updater helpers
 * ```ts
 * function* addUser(user: User) {
 *   yield* updateStore(schema.users.add({ [user.id]: user }));
 * }
 * ```
 *
 * @example Batch multiple updates
 * ```ts
 * yield* updateStore([
 *   schema.users.add({ [user.id]: user }),
 *   schema.loaders.success({ id: 'fetch-user' }),
 * ]);
 * ```
 */
export const updateStore = storeUpdateApi.operations.updateStore;

/**
 * Evaluate a selector against the current store state.
 *
 * @remarks
 * Selectors are functions that derive data from the store state. They encapsulate
 * logic for looking up specific values and can be memoized using `createSelector`
 * from reselect (re-exported by starfx).
 *
 * This is an Operation that must be yielded inside an Effection scope (typically a thunk/api).
 *
 * @typeParam S - The state shape.
 * @typeParam R - The return type of the selector.
 * @typeParam P - Optional parameter type for parameterized selectors.
 * @param selectorFn - Selector function to evaluate.
 * @param p - Optional parameter passed to the selector.
 * @returns The result of calling the selector with current state.
 *
 * @see {@link createSelector} for memoized selectors.
 *
 * @example Basic selector usage
 * ```ts
 * // return an array of users
 * const users = yield* select(schema.users.selectTableAsList);
 * ```
 *
 * @example Parameterized selector
 * ```ts
 * // return a single user by id
 * const user = yield* select(schema.users.selectById, { id: '1' });
 * ```
 *
 * @example With custom selector
 * ```ts
 * const selectActiveUsers = createSelector(
 *   schema.users.selectTableAsList,
 *   (users) => users.filter(u => u.isActive)
 * );
 * const activeUsers = yield* select(selectActiveUsers);
 * ```
 */
export function* select<S, Args extends unknown[], R>(
  selectorFn: (s: S, ...args: Args) => R,
  ...args: Args
): Operation<R> {
  const store = yield* expectStore();
  // biome-ignore lint/nursery/noUnsafeTypeAssertion: StoreContext intentionally exposes an erased state.
  return selectorFn(store.getState() as S, ...args);
}

/**
 * Wait for a loader associated with `action` to enter a terminal state
 * (`success` or `error`).
 *
 * @remarks
 * Loaders are "status trackers" that monitor the lifecycle of thunks and
 * endpoints. They track loading, success, and error states along with
 * timestamps and optional metadata.
 *
 * This function polls the loader state on every action until it reaches
 * a terminal state (success or error).
 *
 * @typeParam M - The loader metadata shape.
 * @param loaders - The loader slice instance from your schema.
 * @param action - The action or action-creator which identifies the loader.
 * @returns The final {@link LoaderState} with helper booleans (`isSuccess`, `isError`, etc.).
 *
 * @see {@link waitForLoaders} for waiting on multiple loaders.
 * @see {@link LoaderState} for the shape of the returned state.
 *
 * @example
 * ```ts
 * // wait until the loader for `fetchUsers()` completes
 * const loader = yield* waitForLoader(schema.loaders, fetchUsers());
 * if (loader.isSuccess) {
 *   console.log('Users fetched successfully');
 * } else if (loader.isError) {
 *   console.error('Failed:', loader.message);
 * }
 * ```
 */
export function* waitForLoader<M extends AnyState>(
  loaders: LoaderOutput<M>,
  action: ThunkAction | ActionFn | ActionFnWithPayload<never>,
): Operation<LoaderState<Immutable<M>>> {
  const id = getIdFromAction(action);
  const store = yield* expectStore();
  const read = () => loaders.selectById(store.getDefaultState(), { id });

  // check for done state on init
  let loader = read();
  if (loader.isSuccess || loader.isError) {
    return loader;
  }

  while (true) {
    yield* take("*");
    loader = read();
    if (loader.isSuccess || loader.isError) {
      return loader;
    }
  }
}

/**
 * Wait for multiple loaders associated with `actions` to reach a terminal state.
 *
 * @example
 * ```ts
 * const results = yield* waitForLoaders(schema.loaders, [fetchUser(), fetchPosts()]);
 * for (const res of results) {
 *   if (res.ok) {
 *     // res.value is a LoaderState
 *   }
 * }
 * ```
 */
export function* waitForLoaders<M extends AnyState>(
  loaders: LoaderOutput<M>,
  actions: (ThunkAction | ActionFn | ActionFnWithPayload<never>)[],
): Operation<Result<LoaderState<Immutable<M>>>[]> {
  const ops = actions.map((action) => () => waitForLoader(loaders, action));
  const group = yield* parallel(ops);
  return yield* group;
}

/**
 * Produce a helper that wraps an operation with loader start/success/error updates.
 *
 * @param loader - Loader slice instance used to mark start/success/error.
 *
 * @example
 * ```ts
 * const track = createTracker(schema.loaders);
 * const trackedOp = track('my-id')(function* () {
 *   return yield* safe(() => someAsyncOp());
 * });
 * const result = yield* trackedOp;
 * if (result.ok) { // result.value is the operation Result }
 * ```
 */
export function createTracker<T, M extends AnyState = AnyState>(
  loader: LoaderOutput<M>,
) {
  return (id: string) => {
    return function* (
      op: () => Operation<Result<T>>,
    ): Operation<Result<Result<T>>> {
      yield* updateStore(loader.start({ id }));
      const result = yield* safe(op);
      if (result.ok) {
        yield* updateStore(loader.success({ id }));
      } else {
        yield* updateStore(
          loader.error({
            id,
            message: result.error.message,
          }),
        );
      }
      return result;
    };
  };
}

export function scopeSelectors<Root, Local>(read: (root: Root) => Local) {
  return <Args extends unknown[], Result>(
    selector: (state: Local, ...args: Args) => Result,
  ) =>
    (root: Root, ...args: Args): Result =>
      selector(read(root), ...args);
}
