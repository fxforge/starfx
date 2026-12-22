import { createContext, type Operation, type Scope, suspend } from "effection";
import type { AnyState } from "../../types.js";
import { StoreUpdateContext } from "../context.js";
import type { SchemaMap, SliceFromSchema } from "../types.js";
import { asBatch, type Batch, type Schema, setupSchema } from "./binding.js";
import type {
  CheckStorageSlices,
  StorageSlices,
  StorageUpdate,
} from "./writes.js";

/** One store-local binding to a backend that owns its snapshot and transactions. */
export interface SchemaStorage<S extends AnyState, Write> {
  getSnapshot(): S;
  /** Report local and external changes after the new snapshot is readable. */
  subscribe(listener: () => void): () => void;
  /** Apply a group of native writes, using the backend's transaction rules. */
  write: (updates: readonly Write[]) => Operation<void>;
}

export type StorageSchema<
  O extends SchemaMap,
  Namespace extends string | undefined = undefined,
> = StorageSlices<O, Namespace> &
  Schema<SliceFromSchema<O>> & {
    /** Wait for the first backend snapshot in the active store. */
    ready(): Operation<void>;
    /** A batch uses the adapter's transaction and failure semantics. */
    update(updates: Batch<StorageUpdate<O>>): Operation<void>;
  };

/**
 * Bind slice helpers to a store-local backend. StarFX exposes the factories
 * in `writes` directly on the slice and checks ownership before passing
 * their results to storage. Use `writes: {}` for read-only slices.
 * Set `namespace` to the registry key when selectors consume a root snapshot.
 */
export function createSchemaWithStorage<
  const O extends SchemaMap,
  Write,
  const Namespace extends string | undefined = undefined,
>(
  slices: O & CheckStorageSlices<O, NoInfer<Write>>,
  open: (
    initial: NoInfer<SliceFromSchema<O>>,
    scope: Scope,
  ) =>
    | SchemaStorage<NoInfer<SliceFromSchema<O>>, Write>
    | Operation<SchemaStorage<NoInfer<SliceFromSchema<O>>, Write>>,
  { namespace }: { namespace?: Namespace } = {},
): StorageSchema<O, Namespace> {
  const { helpers, initialState, snapshotSlot, registered, unwrap } =
    setupSchema<O, Namespace>(slices, namespace, "storage");
  const storage = createContext<SchemaStorage<SliceFromSchema<O>, Write>>(
    `${snapshotSlot.name}:storage`,
  );
  return {
    ...helpers,
    initialState,
    snapshotSlot,
    *ready() {
      const { slot } = yield* registered();
      yield* slot.ready;
    },
    *initialize() {
      const { scope, slot } = yield* registered();
      if (scope.hasOwn(storage)) return;
      const opened = open(initialState, scope);
      const binding = Symbol.iterator in opened ? yield* opened : opened;

      function publish() {
        const next = binding.getSnapshot();
        if (next === slot.getSnapshot()) return;
        slot.replaceSnapshot(next);
        slot.notify();
        scope.run(function* () {
          const channel = yield* StoreUpdateContext.expect();
          yield* channel.send();
        });
      }

      // Some adapters invoke the listener immediately during registration.
      // Publish after startup is recorded so subscriber callbacks can write.
      let observing = false;
      const unsubscribe = binding.subscribe(() => {
        if (observing) publish();
      });
      function close() {
        observing = false;
        scope.delete(storage);
        unsubscribe();
      }
      try {
        scope.set(storage, binding);
        observing = true;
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
    },
    *update(updates: Batch<StorageUpdate<O>>) {
      const { scope, slot } = yield* registered();
      yield* slot.ready;
      const binding = scope.expect(storage);
      // CheckStorageSlices verifies the result of every write factory.
      yield* binding.write(unwrap(asBatch(updates)) as readonly Write[]);
    },
  } satisfies StorageSchema<O, Namespace>;
}
