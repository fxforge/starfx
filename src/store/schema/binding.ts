import {
  type Context,
  createContext,
  type Operation,
  type Scope,
} from "effection";
import type { AnyState } from "../../types.js";
import { StoreContext } from "../context.js";
import type {
  BoundSliceMap,
  SchemaMap,
  SliceDefinitionMap,
  SliceFromSchema,
} from "../types.js";

export interface SnapshotSlot<S extends AnyState> {
  /** Wait for this store's registration of the schema to initialize. */
  readonly ready: Operation<void>;
  getSnapshot(): S;
  /** Pass the new immutable snapshot as soon as the schema replaces it. */
  replaceSnapshot(snapshot: S): void;
  /** Notify store subscribers. This can be delayed for batching. */
  notify(): void;
}

export interface Schema<S extends AnyState = AnyState> {
  readonly initialState: S;
  readonly snapshotSlot: Context<SnapshotSlot<S>>;
  /** Optional finite startup operation factory, run once per store without a receiver. */
  readonly initialize?: (this: void) => Operation<void>;
}

/** Slice helpers and lifecycle shared by every schema backend. */
export type SchemaWithSlices<O extends SchemaMap> = O &
  Schema<SliceFromSchema<O>>;

/** Backend-owned snapshot and write contract for custom schema constructors. */
export interface SchemaStorage<S extends AnyState, Write> {
  getSnapshot(): S;
  subscribe(listener: () => void): () => void;
  write(updates: readonly Write[]): Operation<void>;
}

let schemaId = 0;

export function createSnapshotSlot<S extends AnyState>() {
  return createContext<SnapshotSlot<S>>(`starfx:schema-slot:${schemaId++}`);
}

export function readSnapshotSlot<S extends AnyState>(
  scope: Scope,
  slot: Context<SnapshotSlot<S>>,
): SnapshotSlot<S> {
  if (!scope.hasOwn(slot)) {
    throw new Error(
      "Cannot update a schema that is not registered in this store.",
    );
  }
  return scope.expect(slot);
}

/** Resolve only a slot registered in the active store, not an ancestor store. */
export function* expectSnapshotSlot<S extends AnyState>(
  slot: Context<SnapshotSlot<S>>,
) {
  const store = yield* StoreContext.expect();
  return readSnapshotSlot(store.getScope(), slot);
}

/**
 * Bind slice definitions to their schema-map keys. Already-built slices are
 * accepted for backend-specific constructors and migration compatibility.
 */
export function bindSlices<const O extends Record<string, unknown>>(
  definitions: O & SliceDefinitionMap,
): BoundSliceMap<O> {
  const entries = Object.entries(definitions).map(([key, definition]) => {
    if (typeof definition === "function") return [key, definition(key)];
    if (definition && definition.name !== key) {
      throw new Error(
        `Slice key "${key}" does not match its bound name "${definition.name}".`,
      );
    }
    return [key, definition];
  });
  // biome-ignore lint/nursery/noUnsafeTypeAssertion: Object.fromEntries loses the key-to-definition mapping.
  return Object.fromEntries(entries) as BoundSliceMap<O>;
}

/** Set up the common slice helpers and the schema's per-store snapshot slot. */
export function setupSchema<O extends SchemaMap>(slices: O) {
  const initialState = Object.fromEntries(
    Object.entries(slices).map(([key, slice]) => [key, slice?.initialState]),
    // biome-ignore lint/nursery/noUnsafeTypeAssertion: fromEntries loses the mapped key/value relationship.
  ) as SliceFromSchema<O>;
  const snapshotSlot = createSnapshotSlot<SliceFromSchema<O>>();

  function* registered() {
    const store = yield* StoreContext.expect();
    const scope = store.getScope();
    const slot = readSnapshotSlot(scope, snapshotSlot);
    return { store, scope, slot };
  }

  return {
    initialState,
    snapshotSlot,
    registered,
  };
}

/** Bind definitions and build the shared state and lifecycle foundation. */
export function createSchemaBase<const O extends Record<string, unknown>>(
  definitions: O & SliceDefinitionMap,
): { slices: BoundSliceMap<O> } & ReturnType<
  typeof setupSchema<BoundSliceMap<O>>
>;
export function createSchemaBase<O extends Record<string, unknown>>(
  definitions: O & SliceDefinitionMap,
): unknown {
  const slices = bindSlices(definitions);
  return { slices, ...setupSchema(slices) };
}

export type Batch<T> = T | readonly T[];

export function asBatch<T>(updates: Batch<T>): readonly T[] {
  // biome-ignore lint/nursery/noUnsafeTypeAssertion: Array.isArray cannot narrow readonly generic arrays.
  return Array.isArray(updates) ? updates : [updates as T];
}
