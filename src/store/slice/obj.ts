import type { Draft, Immutable } from "immer";
import type { AnyState } from "../../types.js";
import type { BaseSchema, SliceDefinition, SliceState } from "../types.js";
import { type KeyedActions, keyDraftAction } from "./draft-writes.js";

export interface ObjActions<V extends AnyState> {
  set: (v: V) => (s: Draft<SliceState<V>>) => void;
  reset: () => (s: Draft<SliceState<V>>) => void;
  update: (
    prop: { [P in keyof V]-?: { key: P; value: V[P] } }[keyof V],
  ) => (s: Draft<SliceState<V>>) => void;
}

export interface ObjSelectors<V extends AnyState, Key extends string = string> {
  select: (s: Record<Key, Immutable<V>>) => Immutable<V>;
}

export interface ObjOutput<V extends AnyState, Key extends string = string>
  extends BaseSchema<V, Key>,
    KeyedActions<ObjActions<V>, Key>,
    ObjSelectors<V, Key> {
  schema: "obj";
  initialState: V;
}

/**
 * Create an object slice with update, set, and reset helpers.
 *
 * @param name - The state key for this slice.
 * @param initialState - The initial object used for this slice.
 * @returns An `ObjOutput` providing setters, partial updates, and a selector.
 */
export function createObj<V extends AnyState, Key extends string = string>({
  name,
  initialState,
}: {
  name: Key;
  initialState: V;
}): ObjOutput<V, Key> {
  const actions: ObjActions<V> = {
    set: (value) => (state) => {
      // biome-ignore lint/nursery/noUnsafeTypeAssertion: Immer's mapped draft value differs from V.
      state[name] = value as Draft<SliceState<V>>[string];
    },
    reset: () => (state) => {
      // biome-ignore lint/nursery/noUnsafeTypeAssertion: Immer's mapped draft value differs from V.
      state[name] = initialState as Draft<SliceState<V>>[string];
    },
    update: (prop) => (state) => {
      // biome-ignore lint/nursery/noUnsafeTypeAssertion: dynamic slice key is not captured by SliceState.
      const target = state[name] as Record<keyof V, unknown>;
      target[prop.key] = prop.value;
    },
  };
  const keyed = keyDraftAction(name);
  return {
    name,
    schema: "obj",
    initialState,
    set: keyed(actions.set),
    reset: keyed(actions.reset),
    update: keyed(actions.update),
    select: (state) => state[name],
  } satisfies ObjOutput<V, Key>;
}

/**
 * Shortcut to create an `obj` slice for schema creation.
 *
 * @param initialState - The initial object used for the slice.
 */
export function obj<V extends AnyState>(initialState: V) {
  return (<Key extends string>(name: Key) =>
    createObj<V, Key>({ name, initialState })) satisfies SliceDefinition;
}
