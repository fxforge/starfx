import type { Draft } from "immer";
import type { BaseSchema, SliceDefinition, SliceState } from "../types.js";
import { type KeyedActions, keyDraftAction } from "./draft-writes.js";

type StrRootState = SliceState<string>;

export interface StrActions {
  set: (v: string) => (s: Draft<StrRootState>) => void;
  reset: () => (s: Draft<StrRootState>) => void;
}

export interface StrSelectors<Key extends string = string> {
  select: (s: Record<Key, string>) => string;
}

export interface StrOutput<Key extends string = string>
  extends BaseSchema<string, Key>,
    KeyedActions<StrActions, Key>,
    StrSelectors<Key> {
  schema: "str";
  initialState: string;
}

/**
 * Create a string slice with set/reset/select helpers.
 *
 * @param name - State key for this slice.
 * @param initialState - Optional initial string value (defaults to empty string).
 * @returns A `StrOutput` containing setters and selector helpers.
 */
export function createStr<Key extends string>({
  name,
  initialState = "",
}: {
  name: Key;
  initialState?: string;
}): StrOutput<Key> {
  const actions: StrActions = {
    set: (value) => (state) => {
      state[name] = value;
    },
    reset: () => (state) => {
      state[name] = initialState;
    },
  };
  const keyed = keyDraftAction(name);
  return {
    name,
    schema: "str",
    initialState,
    set: keyed(actions.set),
    reset: keyed(actions.reset),
    select: (state) => state[name],
  } satisfies StrOutput<Key>;
}

/**
 * Shortcut for creating a `str` slice when building schema definitions.
 *
 * @param initialState - Optional initial string value.
 */
export function str(initialState?: string) {
  return (<Key extends string>(name: Key) =>
    createStr({ name, initialState })) satisfies SliceDefinition;
}
