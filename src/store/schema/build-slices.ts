import type {
  BaseSchema,
  FactoryReturn,
  SchemaMap,
  SliceFromSchema,
} from "../types.js";

type NamespacedSelector<Selector, Namespace extends string> = Selector extends (
  state: infer State,
  ...args: infer Args
) => infer Result
  ? (state: Record<Namespace, State>, ...args: Args) => Result
  : Selector;

export type BuiltSlice<
  Slice,
  Namespace extends string | undefined,
> = Namespace extends string
  ? {
      [K in keyof Slice]: K extends `select${string}`
        ? NamespacedSelector<Slice[K], Namespace>
        : Slice[K];
    }
  : Slice;

/**
 * Builds the slice map and initial state from a slices configuration.
 * This is a helper for creating custom schema implementations.
 * When a namespace is provided, `select*` helpers read it from the root snapshot.
 */
export function buildSlices<
  O extends SchemaMap,
  const Namespace extends string | undefined = undefined,
>(
  slices: O,
  namespace?: Namespace,
): {
  db: {
    [K in keyof O]: BuiltSlice<FactoryReturn<NonNullable<O[K]>>, Namespace>;
  };
  initialState: SliceFromSchema<O>;
} {
  const entries: [string, BaseSchema<unknown>][] = [];
  for (const [key, factory] of Object.entries<SchemaMap[string]>(slices)) {
    if (!factory) continue; // defensive - O may allow optional entries
    const slice = factory(key);
    entries.push([
      key,
      namespace === undefined ? slice : bindSelectors(slice, namespace),
    ]);
  }

  // Object.entries/fromEntries do not preserve each key's generic value type.
  return {
    db: Object.fromEntries(entries) as {
      [K in keyof O]: BuiltSlice<FactoryReturn<NonNullable<O[K]>>, Namespace>;
    },
    initialState: Object.fromEntries(
      entries.map(([key, slice]) => [key, slice.initialState]),
    ) as SliceFromSchema<O>,
  };
}

function bindSelectors(slice: BaseSchema<unknown>, namespace: string) {
  const helpers: BaseSchema<unknown> & Record<string, unknown> = { ...slice };
  for (const [key, selector] of Object.entries(slice)) {
    if (!key.startsWith("select") || typeof selector !== "function") continue;
    helpers[key] = (
      root: Record<string, unknown>,
      ...args: unknown[]
    ): unknown =>
      Reflect.apply(selector, undefined, [root[namespace], ...args]);
  }
  return helpers;
}
