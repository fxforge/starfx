import { Ok } from "effection";
import { type Draft, enablePatches, produceWithPatches } from "immer";
import { API_ACTION_PREFIX } from "../../action.js";
import { type BaseMiddleware, compose } from "../../compose.js";
import { StoreUpdateContext } from "../context.js";
import {
  draftSliceKey,
  draftWriteOwner,
  getDraftActionOwner,
  isKeyedWrite,
} from "../slice/draft-writes.js";
import { slice } from "../slice/index.js";
import type {
  BoundSliceMap,
  ImmerSchema,
  SchemaMap,
  SchemaUpdater,
  SliceDefinitionMap,
  SliceFromSchema,
  StoreUpdater,
  UpdaterCtx,
} from "../types.js";
import { draftUpdates } from "../types.js";
import { asBatch, createSchemaBase, type setupSchema } from "./binding.js";

let patchesEnabled = false;

const defaultSlices = () =>
  ({
    cache: slice.table(),
    loaders: slice.loaders(),
  }) satisfies SliceDefinitionMap;
type DefaultSlices = ReturnType<typeof defaultSlices>;

type SchemaUpdateContext<O extends SchemaMap> = UpdaterCtx<
  SliceFromSchema<O>,
  SchemaUpdater<O> | SchemaUpdater<O>[]
>;
interface CreateSchemaOptions<O extends SchemaMap> {
  middleware?: BaseMiddleware<SchemaUpdateContext<O>>[];
}

/**
 * Creates an Immer schema from named slices and optional update middleware.
 *
 * A schema defines the shape of your application state and provides reusable
 * selectors and writes. Calling `createSchema()` with no slice map includes
 * `cache` and `loaders` for StarFX query middleware and hooks.
 *
 * @see {@link slice} for available slice types.
 * @see {@link https://zod.dev | Zod} for the inspiration behind this API.
 *
 * @example
 * ```ts
 * const schema = createSchema({
 *   users: slice.table<User>({ empty: { id: '', name: '' } }),
 *   counter: slice.num(0),
 * });
 * const store = createStore({ schema });
 * type AppState = typeof schema.initialState;
 * ```
 */
export function createSchema(): ImmerSchema<BoundSliceMap<DefaultSlices>>;
export function createSchema<const O extends Record<string, unknown>>(
  slices: O & SliceDefinitionMap,
  options?: CreateSchemaOptions<BoundSliceMap<O>>,
): ImmerSchema<BoundSliceMap<O>>;
export function createSchema<O extends Record<string, unknown>>(
  slices?: O & SliceDefinitionMap,
  options?: CreateSchemaOptions<BoundSliceMap<O>>,
): unknown {
  if (!slices) return makeImmerSchema(createSchemaBase(defaultSlices()));
  return makeImmerSchema(createSchemaBase(slices), options);
}

function makeImmerSchema<O extends SchemaMap>(
  base: { slices: O } & ReturnType<typeof setupSchema<O>>,
  { middleware = [] }: CreateSchemaOptions<O> = {},
): ImmerSchema<O> {
  if (!patchesEnabled) {
    enablePatches();
    patchesEnabled = true;
  }
  const { slices, initialState, snapshotSlot, registered } = base;
  const keys = new Set(Object.keys(slices));
  const writeOwners = new Set<object>();
  for (const slice of Object.values(slices)) {
    if (!slice) continue;
    for (const helper of Object.values(slice)) {
      const owner = getDraftActionOwner(helper);
      if (owner) writeOwners.add(owner);
    }
  }

  function checkDraft(write: object) {
    if (!isKeyedWrite(write)) return;
    if (!keys.has(write[draftSliceKey])) {
      throw new Error(
        `Draft write targets an unregistered slice: ${write[draftSliceKey]}`,
      );
    }
    if (!writeOwners.has(write[draftWriteOwner])) {
      throw new Error("Write belongs to a different schema.");
    }
  }

  const composedMdw = compose<SchemaUpdateContext<O>>(middleware);

  function* update<Updates extends SchemaUpdater<O> | SchemaUpdater<O>[]>(
    ups: Updates,
  ) {
    const { slot, store } = yield* registered();
    // Slice write helpers accept only the fields they use, not the whole state.
    // biome-ignore lint/nursery/noUnsafeTypeAssertion: keyed writes are schema-local but apply to the root draft.
    const updates = asBatch<SchemaUpdater<O>>(ups) as readonly StoreUpdater<
      SliceFromSchema<O>
    >[];
    const read = slot.getSnapshot;
    for (const updater of updates) checkDraft(updater);
    const [snapshot, patches] = produceWithPatches(read(), (draft) => {
      updates.forEach((updater) => {
        updater(draft);
      });
    });
    slot.replaceSnapshot(snapshot);
    const ctx: UpdaterCtx<SliceFromSchema<O>, Updates> = {
      updater: ups,
      patches,
      getState: read,
      result: Ok(undefined),
    };

    yield* composedMdw(ctx, function* (ctx) {
      store.dispatch({ type: `${API_ACTION_PREFIX}store`, payload: ctx });
      const chan = yield* StoreUpdateContext.expect();
      yield* chan.send();
      slot.notify();
    });
    if (ctx.result && !ctx.result.ok) {
      store.dispatch({
        type: `${API_ACTION_PREFIX}store`,
        payload: ctx.result.error,
      });
    }

    return ctx;
  }

  function* reset(ignoreList: (keyof SliceFromSchema<O>)[] = []) {
    return yield* update((state: Draft<SliceFromSchema<O>>) => {
      const ignored = new Set(ignoreList.map(String));
      for (const key of Object.keys(state)) {
        if (!ignored.has(key)) Reflect.deleteProperty(state, key);
      }
      for (const [key, value] of Object.entries(initialState)) {
        if (!ignored.has(key)) Reflect.set(state, key, value);
      }
    });
  }

  const schema = {
    ...slices,
    [draftUpdates]: update,
    snapshotSlot,
    update,
    initialState,
    reset,
  } satisfies ImmerSchema<O>;
  return schema;
}
