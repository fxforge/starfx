import type { Draft, Immutable } from "immer";
import type { BaseSchema, SliceDefinition, SliceState } from "../types.js";
import { type KeyedActions, keyDraftAction } from "./draft-writes.js";

type AnyRootState<V> = SliceState<V>;

export interface AnyActions<V = unknown> {
  set: (v: V) => (s: Draft<AnyRootState<V>>) => void;
  reset: () => (s: Draft<AnyRootState<V>>) => void;
}

export interface AnySelectors<V = unknown, Key extends string = string> {
  select: (s: Record<Key, Immutable<V>>) => Immutable<V>;
}

export interface AnyOutput<V = unknown, Key extends string = string>
  extends BaseSchema<V, Key>,
    KeyedActions<AnyActions<V>, Key>,
    AnySelectors<V, Key> {
  schema: "any";
  initialState: V;
}

/**
 * Create a generic slice for any arbitrary value.
 *
 * @param name - The state key for this slice.
 * @param initialState - The initial value for the slice.
 * @returns An `AnyOutput` providing setter, reset, and selector helpers.
 */
export function createAny<V, Key extends string = string>({
  name,
  initialState,
}: {
  name: Key;
  initialState: V;
}): AnyOutput<V, Key> {
  const actions: AnyActions<V> = {
    set: (value) => (state) => {
      // biome-ignore lint/nursery/noUnsafeTypeAssertion: dynamic slice key has a generic runtime value.
      state[name] = value as Draft<AnyRootState<V>>[string];
    },
    reset: () => (state) => {
      // biome-ignore lint/nursery/noUnsafeTypeAssertion: dynamic slice key has a generic runtime value.
      state[name] = initialState as Draft<AnyRootState<V>>[string];
    },
  };
  const keyed = keyDraftAction(name);
  return {
    name,
    schema: "any",
    initialState,
    set: keyed(actions.set),
    reset: keyed(actions.reset),
    select: (state) => state[name],
  } satisfies AnyOutput<V, Key>;
}

/**
 * Shortcut to define an `any` slice for schema creation.
 *
 * @param initialState - The initial value for the slice.
 */
export function any<V>(initialState: V) {
  return (<Key extends string>(name: Key) =>
    createAny<V, Key>({ name, initialState })) satisfies SliceDefinition;
}
