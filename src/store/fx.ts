import type { Operation, Result } from "effection";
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

/**
 * Updates the store using the default schema's update method.
 * For additional schemas, use `store.schemas[key].update()` directly.
 */
export function* updateStore<S extends AnyState>(
  updater: StoreUpdater<S> | StoreUpdater<S>[],
): Operation<UpdaterCtx<S>> {
  const store = yield* expectStore();
  if (!store.update) {
    throw new Error("This store has no draft update API. Use schema.update().");
  }
  const ctx = yield* store.update(
    // biome-ignore lint/nursery/noUnsafeTypeAssertion: store context erases the default schema state.
    updater as StoreUpdater<AnyState> | StoreUpdater<AnyState>[],
  );
  // biome-ignore lint/nursery/noUnsafeTypeAssertion: caller supplies the schema type erased by StoreContext.
  return ctx as UpdaterCtx<S>;
}

export function* select<S, Args extends unknown[], R>(
  selectorFn: (s: S, ...args: Args) => R,
  ...args: Args
): Operation<R> {
  const store = yield* expectStore();
  // biome-ignore lint/nursery/noUnsafeTypeAssertion: StoreContext intentionally exposes an erased state.
  return selectorFn(store.getState() as S, ...args);
}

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

export function* waitForLoaders<M extends AnyState>(
  loaders: LoaderOutput<M>,
  actions: (ThunkAction | ActionFn | ActionFnWithPayload<never>)[],
): Operation<Result<LoaderState<Immutable<M>>>[]> {
  const ops = actions.map((action) => () => waitForLoader(loaders, action));
  const group = yield* parallel(ops);
  return yield* group;
}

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

/** Compose schema-local selectors with a registry path, preserving their arguments. */
export function scopeSelectors<Root, Local>(read: (root: Root) => Local) {
  return <Args extends unknown[], Result>(
    selector: (state: Local, ...args: Args) => Result,
  ) =>
    (root: Root, ...args: Args): Result =>
      selector(read(root), ...args);
}
