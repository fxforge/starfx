import type { Draft, Immutable } from "immer";
import { createSelector } from "reselect";
import type {
  AnyState,
  LoaderItemState,
  LoaderPayload,
  LoaderState,
} from "../../types.js";
import type { BaseSchema, SliceDefinition } from "../types.js";
import { type KeyedActions, keyDraftAction } from "./draft-writes.js";

interface PropId {
  id: string;
}

interface PropIds {
  ids: string[];
}

const excludesFalse = <T>(n?: T): n is T => Boolean(n);

/**
 * Create a default loader item with sensible defaults.
 *
 * @remarks
 * Returns a complete {@link LoaderItemState} with the following defaults:
 * - `id`: empty string
 * - `status`: 'idle'
 * - `message`: empty string
 * - `lastRun`: 0 (never run)
 * - `lastSuccess`: 0 (never succeeded)
 * - `meta`: empty object
 *
 * @typeParam M - Metadata shape stored on the loader.
 * @param li - Partial fields to override the defaults.
 * @returns A fully populated {@link LoaderItemState}.
 *
 * @example
 * ```ts
 * const loader = defaultLoaderItem({ id: 'fetch-users' });
 * // { id: 'fetch-users', status: 'idle', message: '', ... }
 * ```
 */
export function defaultLoaderItem<M extends AnyState = AnyState>(
  li: Partial<LoaderItemState<M>> = {},
): LoaderItemState<M> {
  return {
    id: "",
    status: "idle",
    message: "",
    lastRun: 0,
    lastSuccess: 0,
    // biome-ignore lint/nursery/noUnsafeTypeAssertion: empty metadata is the generic default before overrides.
    meta: {} as M,
    ...li,
  };
}

/**
 * Create a loader state with computed helper booleans.
 *
 * @remarks
 * Extends {@link defaultLoaderItem} with convenience boolean properties:
 * - `isIdle` - status === 'idle'
 * - `isLoading` - status === 'loading'
 * - `isSuccess` - status === 'success'
 * - `isError` - status === 'error'
 * - `isInitialLoading` - idle or loading AND never succeeded (`lastSuccess === 0`)
 *
 * The `isInitialLoading` distinction is important: if data was successfully
 * loaded before, showing a loading spinner on re-fetch may not be necessary.
 * This lets you show stale data while refreshing.
 *
 * @typeParam M - Metadata shape stored on the loader.
 * @param l - Partial loader fields to normalize.
 * @returns A {@link LoaderState} with helper booleans.
 *
 * @example
 * ```ts
 * const loader = defaultLoader({ status: 'loading', lastSuccess: 0 });
 * loader.isLoading;        // true
 * loader.isInitialLoading; // true (first load)
 *
 * const reloader = defaultLoader({ status: 'loading', lastSuccess: Date.now() });
 * reloader.isLoading;        // true
 * reloader.isInitialLoading; // false (has succeeded before)
 * ```
 */
export function defaultLoader<M extends AnyState = AnyState>(
  l: Partial<LoaderItemState<M>> = {},
): LoaderState<M> {
  const loading = defaultLoaderItem(l);
  return {
    ...loading,
    isIdle: loading.status === "idle",
    isError: loading.status === "error",
    isSuccess: loading.status === "success",
    isLoading: loading.status === "loading",
    isInitialLoading:
      (loading.status === "idle" || loading.status === "loading") &&
      loading.lastSuccess === 0,
  };
}

type LoaderTable<M extends AnyState> = Record<string, LoaderItemState<M>>;
type LoaderStateView = Record<string, unknown>;
type LoaderDraftState<M extends AnyState> = Record<
  string,
  Draft<LoaderTable<M>>
>;

export interface LoaderSelectors<M extends AnyState = AnyState> {
  findById: (
    d: Immutable<LoaderTable<M>>,
    p: PropId,
  ) => LoaderState<Immutable<M>>;
  findByIds: (
    d: Immutable<LoaderTable<M>>,
    p: PropIds,
  ) => LoaderState<Immutable<M>>[];
  selectTable: (s: LoaderStateView) => Immutable<LoaderTable<M>>;
  selectTableAsList: (
    state: LoaderStateView,
  ) => Immutable<LoaderItemState<M>[]>;
  selectById: (s: LoaderStateView, p: PropId) => LoaderState<Immutable<M>>;
  selectByIds: (s: LoaderStateView, p: PropIds) => LoaderState<Immutable<M>>[];
}

function loaderSelectors<M extends AnyState>(
  selectTable: LoaderSelectors<M>["selectTable"],
): LoaderSelectors<M> {
  const findById: LoaderSelectors<M>["findById"] = (data, { id }) =>
    defaultLoader<Immutable<M>>(data[id]);

  const findByIds: LoaderSelectors<M>["findByIds"] = (data, { ids }) =>
    ids
      .map((id) => defaultLoader<Immutable<M>>(data[id]))
      .filter(excludesFalse);

  return {
    findById,
    findByIds,
    selectTable,
    selectTableAsList: createSelector(selectTable, (data) =>
      Object.values(data).filter(excludesFalse),
    ),
    selectById: createSelector(
      [selectTable, (_, p: PropId) => p.id],
      (data, id) => findById(data, { id }),
    ),
    selectByIds: createSelector(
      [selectTable, (_, p: PropIds) => p.ids],
      (data, ids) => findByIds(data, { ids }),
    ),
  } satisfies LoaderSelectors<M>;
}

export interface LoaderActions<M extends AnyState = AnyState> {
  start: (e: LoaderPayload<M>) => (s: LoaderDraftState<M>) => void;
  success: (e: LoaderPayload<M>) => (s: LoaderDraftState<M>) => void;
  error: (e: LoaderPayload<M>) => (s: LoaderDraftState<M>) => void;
  reset: () => (s: LoaderDraftState<M>) => void;
  resetByIds: (ids: string[]) => (s: LoaderDraftState<M>) => void;
}

export interface LoaderOutput<
  M extends AnyState = AnyState,
  Key extends string = string,
> extends BaseSchema<LoaderTable<M>, Key>,
    KeyedActions<LoaderActions<M>, Key>,
    LoaderSelectors<M> {
  schema: "loader";
  initialState: LoaderTable<M>;
}

const ts = () => Date.now();

/**
 * Create a loader slice for tracking async loader state keyed by id.
 *
 * @typeParam M - Metadata shape stored on loader entries.
 * @typeParam Key - The state key for this slice.
 * @param param0.name - The slice name to attach to the state.
 * @param param0.initialState - Optional initial loader table.
 * @returns A `LoaderOutput` exposing selectors and mutation helpers.
 */
export const createLoaders = <
  M extends AnyState = AnyState,
  Key extends string = string,
>({
  name,
  initialState = {},
}: {
  name: Key;
  initialState?: LoaderTable<M>;
}): LoaderOutput<M, Key> => {
  const selectors = loaderSelectors<M>(
    // biome-ignore lint/nursery/noUnsafeTypeAssertion: this generic slice key isn't represented in LoaderStateView.
    (state) => state[name] as Immutable<LoaderTable<M>>,
  );

  const actions: LoaderActions<M> = {
    start: (e) => (state) => {
      const table = state[name];
      // biome-ignore lint/nursery/noUnsafeTypeAssertion: Immer's draft table exposes an unresolved indexed value.
      const loader = table[e.id] as LoaderItemState<M> | undefined;
      table[e.id] = defaultLoaderItem({
        ...loader,
        ...e,
        status: "loading",
        lastRun: ts(),
        // biome-ignore lint/nursery/noUnsafeTypeAssertion: Immer makes nested metadata readonly in this generic.
      }) as Draft<LoaderTable<M>>[string];
    },
    success: (e) => (state) => {
      const table = state[name];
      // biome-ignore lint/nursery/noUnsafeTypeAssertion: Immer's draft table exposes an unresolved indexed value.
      const loader = table[e.id] as LoaderItemState<M> | undefined;
      table[e.id] = defaultLoaderItem({
        ...loader,
        ...e,
        status: "success",
        lastSuccess: ts(),
        // biome-ignore lint/nursery/noUnsafeTypeAssertion: Immer makes nested metadata readonly in this generic.
      }) as Draft<LoaderTable<M>>[string];
    },
    error: (e) => (state) => {
      const table = state[name];
      // biome-ignore lint/nursery/noUnsafeTypeAssertion: Immer's draft table exposes an unresolved indexed value.
      const loader = table[e.id] as LoaderItemState<M> | undefined;
      table[e.id] = defaultLoaderItem({
        ...loader,
        ...e,
        status: "error",
        // biome-ignore lint/nursery/noUnsafeTypeAssertion: Immer makes nested metadata readonly in this generic.
      }) as Draft<LoaderTable<M>>[string];
    },
    reset: () => (state) => {
      // biome-ignore lint/nursery/noUnsafeTypeAssertion: Immer's generic draft mapping doesn't preserve this assignment.
      state[name] = initialState as Draft<LoaderTable<M>>;
    },
    resetByIds: (ids: string[]) => (state) => {
      const table = state[name];
      ids.forEach((id) => {
        delete table[id];
      });
    },
  };
  const keyed = keyDraftAction(name);
  return {
    name,
    schema: "loader",
    initialState,
    start: keyed(actions.start),
    success: keyed(actions.success),
    error: keyed(actions.error),
    reset: keyed(actions.reset),
    resetByIds: keyed(actions.resetByIds),
    ...selectors,
  } satisfies LoaderOutput<M, Key>;
};

/**
 * Shortcut for declaring loader slices in schema definitions.
 *
 * @param initialState - Optional initial loader table.
 */
export function loaders<M extends AnyState = AnyState>(
  initialState?: LoaderTable<M>,
) {
  return (<Key extends string>(name: Key) =>
    createLoaders<M, Key>({ name, initialState })) satisfies SliceDefinition;
}
