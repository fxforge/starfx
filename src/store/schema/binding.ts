import {
  type Context,
  createContext,
  type Operation,
  type Scope,
} from "effection";
import type { AnyState } from "../../types.js";
import { StoreContext } from "../context.js";
import type { SchemaMap, SliceFromSchema } from "../types.js";
import { buildSlices } from "./build-slices.js";
import { bindSchemaWrites } from "./writes.js";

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

/** Set up the common slice helpers and the schema's per-store snapshot slot. */
export function setupSchema<
  O extends SchemaMap,
  Namespace extends string | undefined,
>(slices: O, namespace: Namespace | undefined, mode: "draft" | "storage") {
  const { db, initialState } = buildSlices<O, Namespace>(slices, namespace);
  const writes = bindSchemaWrites<O, Namespace>(db, mode);
  const snapshotSlot = createSnapshotSlot<SliceFromSchema<O>>();

  function* registered() {
    const store = yield* StoreContext.expect();
    const scope = store.getScope();
    const slot = readSnapshotSlot(scope, snapshotSlot);
    return { store, scope, slot };
  }

  return { ...writes, initialState, snapshotSlot, registered };
}

export type Batch<T> = T | readonly T[];

export function asBatch<T>(updates: Batch<T>): readonly T[] {
  return Array.isArray(updates) ? updates : [updates as T];
}
