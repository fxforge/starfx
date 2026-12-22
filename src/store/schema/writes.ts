import { draftAction, draftSliceKey } from "../slice/draft-writes.js";
import type { BaseSchema, FactoryReturn, SchemaMap } from "../types.js";
import type { BuiltSlice } from "./build-slices.js";

type Factory = (...args: never[]) => unknown;
type DraftFactory = (...args: never[]) => (...args: never[]) => void;
const owner = Symbol("starfx:schema-write");

/** A write bound to a schema declaration, reusable in each of its stores. */
export interface SchemaCommand<Key, Write> {
  readonly [owner]: symbol;
  readonly key: Key;
  readonly value: Write;
}

type Slice<O extends SchemaMap, K extends keyof O> = FactoryReturn<
  NonNullable<O[K]>
>;

type BoundSlice<K, T> = T extends { writes: infer W }
  ? Omit<T, "writes"> & {
      [P in keyof W]: W[P] extends (...args: infer A) => infer R
        ? (...args: A) => SchemaCommand<K, R>
        : never;
    }
  : T;

export type StorageSlices<
  O extends SchemaMap,
  Namespace extends string | undefined,
> = {
  [K in keyof O]: BoundSlice<K, BuiltSlice<Slice<O, K>, Namespace>>;
};

export type StorageUpdate<O extends SchemaMap> = {
  [K in keyof O]-?: Slice<O, K> extends { writes: infer W }
    ? SchemaCommand<K, ReturnType<Extract<W[keyof W], Factory>>>
    : never;
}[keyof O];

export type CheckStorageSlices<O extends SchemaMap, Write> = {
  [K in keyof O]: Slice<O, K> extends { writes: infer W }
    ? W extends Record<keyof W, (...args: never[]) => Write>
      ? unknown
      : never
    : never;
};

export function bindSchemaWrites<
  O extends SchemaMap,
  Namespace extends string | undefined,
>(
  slices: { [K in keyof O]: BuiltSlice<Slice<O, K>, Namespace> },
  mode: "draft" | "storage",
) {
  const token = Symbol();
  const helpers = Object.fromEntries(
    Object.entries<BaseSchema<unknown>>(slices).map(([key, slice]) => [
      key,
      mode === "draft"
        ? bindDraftSlice(slice, token)
        : bindCommands(slice, key, token),
    ]),
  ) as StorageSlices<O, Namespace>;

  function checkOwner(write: { readonly [owner]?: unknown }) {
    if (write?.[owner] !== token)
      throw new Error("Write belongs to a different schema.");
  }

  function checkDraftTarget(write: object) {
    // Standalone slice factories still return callable, keyed draft writes.
    if (
      draftSliceKey in write &&
      typeof write[draftSliceKey] === "string" &&
      // biome-ignore lint/suspicious/noPrototypeBuiltins: Object.hasOwn requires ES2022.
      !Object.prototype.hasOwnProperty.call(slices, write[draftSliceKey])
    ) {
      throw new Error(
        `Draft write targets an unregistered slice: ${write[draftSliceKey]}`,
      );
    }
  }

  function checkDraft(write: object) {
    checkDraftTarget(write);
    if (owner in write) checkOwner(write);
  }

  function unwrap(batch: readonly StorageUpdate<O>[]) {
    return Array.from(batch, (command) => {
      checkOwner(command);
      return command.value;
    });
  }

  return { helpers, checkDraft, checkDraftTarget, unwrap };
}

function bindDraftSlice(slice: BaseSchema<unknown>, token: symbol) {
  let bound: (BaseSchema<unknown> & Record<string, unknown>) | undefined;
  for (const [name, factory] of Object.entries(slice)) {
    if (typeof factory !== "function" || !(draftAction in factory)) continue;
    const create = factory as DraftFactory;
    bound ??= { ...slice };
    bound[name] = (...args: never[]) =>
      Object.assign(create(...args), { [owner]: token });
  }
  return bound ?? slice;
}

function bindCommands(slice: BaseSchema<unknown>, key: string, token: symbol) {
  const { writes, ...bound } = slice as BaseSchema<unknown> & {
    writes: Record<string, Factory>;
  } & Record<string, unknown>;
  for (const [name, factory] of Object.entries(writes)) {
    if (name in bound)
      throw new Error(`Duplicate storage slice helper: ${key}.${name}`);
    bound[name] = (...args: never[]) => ({
      [owner]: token,
      key,
      value: factory(...args),
    });
  }
  return bound;
}
