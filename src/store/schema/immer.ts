import { Ok } from "effection";
import { type Draft, enablePatches, produceWithPatches } from "immer";
import { API_ACTION_PREFIX } from "../../action.js";
import { type BaseMiddleware, compose } from "../../compose.js";
import { StoreUpdateContext } from "../context.js";
import { slice } from "../slice/index.js";
import type {
  DraftSlices,
  FxSchema,
  SchemaMap,
  SchemaUpdater,
  SliceFromSchema,
  StoreUpdater,
  UpdaterCtx,
} from "../types.js";
import { draftUpdates } from "../types.js";
import { asBatch, setupSchema } from "./binding.js";

let patchesEnabled = false;

const defaultSlices = () => ({
  cache: slice.table(),
  loaders: slice.loaders(),
});
type DefaultSlices = ReturnType<typeof defaultSlices>;

type SchemaUpdateContext<O extends SchemaMap> = UpdaterCtx<
  SliceFromSchema<O>,
  SchemaUpdater<O> | SchemaUpdater<O>[]
>;
interface CreateSchemaOptions<O extends SchemaMap> {
  /** Read this key of a registry snapshot in the generated selectors. */
  namespace?: string;
  middleware?: BaseMiddleware<SchemaUpdateContext<O>>[];
}

/**
 * Creates an Immer schema from slice factories and optional update middleware.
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
export function createSchema(): FxSchema<DefaultSlices>;
export function createSchema<const O extends SchemaMap>(
  slices: O,
  options?: CreateSchemaOptions<O>,
): FxSchema<O>;
export function createSchema<O extends SchemaMap>(
  slices?: O,
  options?: CreateSchemaOptions<O>,
): unknown {
  return slices
    ? makeImmerSchema(slices, options)
    : makeImmerSchema(defaultSlices());
}

function makeImmerSchema<O extends SchemaMap>(
  slices: O,
  { namespace, middleware = [] }: CreateSchemaOptions<O> = {},
): FxSchema<O> {
  if (!patchesEnabled) {
    enablePatches();
    patchesEnabled = true;
  }
  const {
    helpers,
    initialState,
    snapshotSlot,
    registered,
    checkDraft,
    checkDraftTarget,
  } = setupSchema(slices, namespace, "draft");
  const composedMdw = compose<SchemaUpdateContext<O>>(middleware);

  function* apply<Updates extends SchemaUpdater<O> | SchemaUpdater<O>[]>(
    ups: Updates,
    check: (updater: object) => void,
  ) {
    const { slot, store } = yield* registered();
    // Slice write helpers accept only the fields they use, not the whole state.
    const updates = asBatch(ups) as readonly StoreUpdater<SliceFromSchema<O>>[];
    const read = slot.getSnapshot;
    for (const updater of updates) check(updater);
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

  function update(ups: SchemaUpdater<O> | SchemaUpdater<O>[]) {
    return apply(ups, checkDraft);
  }

  function* reset(ignoreList: (string | number | symbol)[] = []) {
    return yield* update((state: Draft<SliceFromSchema<O>>) => {
      type State = SliceFromSchema<O>;
      const draft = state as unknown as State;
      const keep = (ignoreList as (keyof State)[]).reduce<State>(
        (acc, key) => {
          acc[key] = draft[key];
          return acc;
        },
        { ...initialState },
      );

      Object.keys(draft).forEach((key: keyof State) => {
        draft[key] = keep[key];
      });
    });
  }

  const schema = {
    ...(helpers as DraftSlices<O>),
    [draftUpdates]: (updaters) => apply(updaters, checkDraftTarget),
    snapshotSlot,
    update,
    initialState,
    reset,
  } satisfies FxSchema<O>;
  return schema;
}
