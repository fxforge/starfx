import type { Draft } from "immer";
import type { BaseSchema, SliceDefinition, SliceState } from "../types.js";

type NumRootState = SliceState<number>;

export interface NumActions {
  set: (v: number) => (s: Draft<NumRootState>) => void;
  reset: () => (s: Draft<NumRootState>) => void;
  increment: (by?: number) => (s: Draft<NumRootState>) => void;
  decrement: (by?: number) => (s: Draft<NumRootState>) => void;
}

export interface NumSelectors<Key extends string = string> {
  select: (s: Record<Key, number>) => number;
}

export interface NumOutput<Key extends string = string>
  extends BaseSchema<number, Key>,
    NumActions,
    NumSelectors<Key> {
  schema: "num";
  initialState: number;
}

/**
 * Create a numeric slice with helpers to increment/decrement/reset the value.
 *
 * @param name - The state key for this slice.
 * @param initialState - Optional initial value (default: 0).
 * @returns A `NumOutput` with numeric helpers and a selector.
 */
export function createNum<Key extends string>({
  name,
  initialState = 0,
}: {
  name: Key;
  initialState?: number;
}): NumOutput<Key> {
  const actions: NumActions = {
    set: (value) => (state) => {
      state[name] = value;
    },
    increment:
      (by = 1) =>
      (state) => {
        state[name] += by;
      },
    decrement:
      (by = 1) =>
      (state) => {
        state[name] -= by;
      },
    reset: () => (state) => {
      state[name] = initialState;
    },
  };
  return {
    name,
    schema: "num",
    initialState,
    ...actions,
    select: (state) => state[name],
  } satisfies NumOutput<Key>;
}

/**
 * Shortcut to create a numeric slice for schema creation.
 *
 * @param initialState - Optional initial value for the slice.
 */
export function num(initialState?: number) {
  return (<Key extends string>(name: Key) =>
    createNum({ name, initialState })) satisfies SliceDefinition;
}
