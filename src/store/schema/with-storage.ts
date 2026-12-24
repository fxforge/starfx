import { createContext, type Operation, type Scope, suspend } from "effection";
import { StoreUpdateContext } from "../context.js";
import type {
  BoundSliceMap,
  SchemaMap,
  SliceDefinitionMap,
  SliceFromSchema,
} from "../types.js";
import {
  asBatch,
  type Batch,
  createSchemaBase,
  type SchemaWithSlices,
  type SchemaStorage,
} from "./binding.js";

export type StorageSchema<O extends SchemaMap, Write> = SchemaWithSlices<O> & {
    ready(): Operation<void>;
    update(updates: Batch<Write>): Operation<void>;
  };

type Open<S extends SchemaMap, Write> = (
  initial: SliceFromSchema<S>,
  scope: Scope,
) =>
  | SchemaStorage<SliceFromSchema<S>, Write>
  | Operation<SchemaStorage<SliceFromSchema<S>, Write>>;

/**
 * Open storage once per store. Storage owns validation and transactions and
 * signals local and external changes through the same subscription.
 */
export function createSchemaWithStorage<
  const O extends SchemaMap,
  Write,
>(
  slices: O,
  open: Open<O, Write>,
): StorageSchema<O, Write>;
export function createSchemaWithStorage<
  const O extends Record<string, unknown>,
  Write,
>(
  definitions: O & SliceDefinitionMap,
  open: Open<BoundSliceMap<O>, Write>,
): StorageSchema<BoundSliceMap<O>, Write>;
export function createSchemaWithStorage<O extends Record<string, unknown>, Write>(
  definitions: O & SliceDefinitionMap,
  open: Open<BoundSliceMap<O>, Write>,
): unknown {
  const { slices, initialState, snapshotSlot, registered } =
    createSchemaBase(definitions);
  const binding = createContext<SchemaStorage<typeof initialState, Write>>(
    `${snapshotSlot.name}:storage`,
  );

  function* initialize() {
    const { scope, slot } = yield* registered();
    const opened = open(initialState, scope);
    const storage = Symbol.iterator in opened ? yield* opened : opened;
    const channel = scope.expect(StoreUpdateContext);

    function publish() {
      if (!scope.hasOwn(binding)) return;
      const next = storage.getSnapshot();
      if (next === slot.getSnapshot()) return;
      slot.replaceSnapshot(next);
      slot.notify();
      scope.run(() => channel.send());
    }

    // Subscribe before reading to include changes during setup. A synchronous
    // subscription callback is covered by the initial publish below.
    const unsubscribe = storage.subscribe(publish);
    function close() {
      scope.delete(binding);
      unsubscribe();
    }
    try {
      scope.set(binding, storage);
      publish();
    } catch (error) {
      close();
      throw error;
    }
    scope.run(function* observeStorage() {
      try {
        yield* suspend();
      } finally {
        close();
      }
    });
  }

  return {
    ...slices,
    initialState,
    snapshotSlot,
    initialize,
    *ready() {
      const { slot } = yield* registered();
      yield* slot.ready;
    },
    *update(updates) {
      const { scope, slot } = yield* registered();
      yield* slot.ready;
      yield* scope.expect(binding).write(asBatch<Write>(updates));
    },
  } satisfies StorageSchema<typeof slices, Write>;
}
