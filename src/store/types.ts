import type { Operation, Scope } from "effection";
import type { Draft, Immutable, Patch } from "immer";
import type { BaseCtx } from "../compose.js";
import type { AnyAction, AnyState } from "../types.js";
import type { createRun } from "./run.js";
import type { Schema, SchemaWithSlices } from "./schema/binding.js";
import { type BindDraftSlice, draftSliceKey } from "./slice/draft-writes.js";
import type { LoaderOutput } from "./slice/loaders.js";
import type { TableOutput } from "./slice/table.js";

/**
 * A function that applies mutations to draft store state.
 *
 * @remarks
 * The function receives an immer Draft and may mutate in place.
 */
export type StoreUpdater<S extends AnyState> = (s: Draft<S>) => S | void;
type RawDraftUpdater<S extends AnyState> = StoreUpdater<S> & {
  [draftSliceKey]?: never;
};

export type SliceActionFn<S, P = unknown, R = void> = (
  p: P,
) => (s: Draft<S>) => R;
export type SliceSelectorFn<S, P = void, R = unknown> = P extends void
  ? (s: S) => R
  : (s: S, p: P) => R;

/**
 * Simple listener callback type used by `subscribe`.
 */
export type Listener = () => void;

/**
 * Context passed to store update middleware.
 */
export interface UpdaterCtx<
  S extends AnyState,
  U = StoreUpdater<S> | StoreUpdater<S>[],
> extends BaseCtx {
  updater: U;
  patches: Patch[];
  /** Current snapshot of the schema that handled this update. */
  getState?: () => S;
}

declare global {
  interface SymbolConstructor {
    readonly observable: symbol;
  }
}

export interface BaseSchema<TOutput, Key extends string = string> {
  initialState: TOutput;
  schema: string;
  name: Key;
}

export type Output<O extends { [key: string]: BaseSchema<unknown> }> = {
  [key in keyof O]: O[key]["initialState"];
};

/**
 * Canonical slice-state view used by generated slice helpers.
 */
export type SliceState<T> = Record<string, Immutable<T>>;

/**
 * Map of constructed slices used to build schema state.
 */
export interface SchemaMap {
  [key: string]: BaseSchema<unknown> | undefined;
}

/** A backend-independent slice declaration that binds itself to its map key. */
export type SliceDefinition = <Key extends string>(
  key: Key,
) => BaseSchema<unknown, Key>;

/** Slice declarations accepted by schema constructors. */
export interface SliceDefinitionMap {
  [key: string]: BaseSchema<unknown> | SliceDefinition | undefined;
}

/** The final helper shape produced when a slice declaration is bound to a key. */
type RebindSelector<Selector, Key extends string> = Selector extends (
  state: Record<string, infer Value>,
  ...args: infer Args
) => infer Result
  ? (state: Record<Key, Value>, ...args: Args) => Result
  : Selector;

type RebindSlice<Slice, Key extends string> = {
  [Property in keyof BindDraftSlice<Slice, Key>]: Property extends "name"
    ? Key
    : Property extends "select"
      ? Slice extends { select: infer Selector }
        ? RebindSelector<Selector, Key>
        : BindDraftSlice<Slice, Key>[Property]
      : BindDraftSlice<Slice, Key>[Property];
};

export type BoundSlice<Definition, Key extends string> = Definition extends (
  key: string,
) => infer Slice
  ? Slice extends BaseSchema<unknown>
    ? RebindSlice<Slice, Key>
    : never
  : Definition;

export type BoundSliceMap<Definitions extends Record<string, unknown>> = {
  [Key in keyof Definitions]: BoundSlice<
    Definitions[Key],
    Extract<Key, string>
  > extends infer Slice
    ? Slice extends undefined
      ? undefined
      : Slice & BaseSchema<unknown>
    : never;
};

/**
 * Built-in slices used by starfx helpers.
 */
export interface BuiltinSchemaMap {
  loaders?: LoaderOutput;
  cache?: TableOutput<AnyState>;
}

/**
 * Map of constructed slices used when creating a schema via createSchema.
 *
 * @remarks
 * Includes optional default `loaders` and `cache` slices while allowing
 * additional user-defined factories.
 */
export type FxMap = SchemaMap & BuiltinSchemaMap;

/** The optional entry point for updating the default schema's Immer draft. */
export const draftUpdates = Symbol("starfx:draft-updates");

/** Erased draft capability. The concrete input types live on each schema. */
export interface AnyImmerSchema extends Schema {
  [draftUpdates](
    updaters: StoreUpdater<AnyState> | StoreUpdater<AnyState>[],
  ): Operation<UpdaterCtx<AnyState, unknown>>;
  reset(ignoreList?: PropertyKey[]): Operation<UpdaterCtx<AnyState, unknown>>;
}

/** @deprecated Use AnyImmerSchema. */
export type AnyFxSchema = AnyImmerSchema;

export const DEFAULT_SCHEMA_KEY = "default";

export type DefaultSchemaKey = typeof DEFAULT_SCHEMA_KEY;

export type SnapshotOf<T extends Schema> = T["initialState"];

export type SchemaRegistry = Record<string, Schema>;

export type StoreSchemaRegistry<TDefault extends Schema = Schema> = Record<
  DefaultSchemaKey,
  TDefault
> &
  SchemaRegistry;

type StoreWithOptionalDrafts<
  S extends AnyState,
  TSchemas extends StoreSchemaRegistry,
> = typeof draftUpdates extends keyof TSchemas[DefaultSchemaKey]
  ? FxStore<S, TSchemas, SnapshotOf<TSchemas[DefaultSchemaKey]>>
  : Omit<FxStore<S, TSchemas>, "update" | "reset">;

export type SingleSchemaStore<T extends Schema> = StoreWithOptionalDrafts<
  SnapshotOf<T>,
  { default: T }
>;

export type RegistryStore<T extends StoreSchemaRegistry> =
  StoreWithOptionalDrafts<NamespacedSchemaRegistryState<T>, T>;

export type SchemaMapOf<TSchema> =
  TSchema extends ImmerSchema<infer O> ? O : never;

export type SliceFromSchema<O extends SchemaMap> = {
  [K in keyof O]: NonNullable<O[K]>["initialState"];
};

/** Runtime state for a schema registry, preserving schema ownership by key. */
export type NamespacedSchemaRegistryState<
  TSchemas extends StoreSchemaRegistry,
> = {
  [K in keyof TSchemas]: SnapshotOf<TSchemas[K]>;
};

type SliceActionUpdater<T> = {
  [K in keyof T]: T[K] extends (...args: never[]) => infer R
    ? R extends StoreUpdater<AnyState>
      ? R
      : never
    : never;
}[keyof T];

export type DraftSlices<O extends SchemaMap> = {
  [K in keyof O]: O[K];
};

export type SchemaUpdater<O extends SchemaMap> =
  | RawDraftUpdater<SliceFromSchema<O>>
  | {
      [K in keyof O]: SliceActionUpdater<DraftSlices<O>[K]>;
    }[keyof O];

/**
 * Generated schema type mapping slice factories to runtime slice helpers.
 *
 * @remarks
 * Extends generated helpers with schema lifecycle/update APIs.
 */
export type ImmerSchema<O extends SchemaMap = FxMap> = SchemaWithSlices<O> & {
    readonly [draftUpdates]: FxStore<SliceFromSchema<O>>["update"];
    update: (
      u: SchemaUpdater<O> | SchemaUpdater<O>[],
    ) => Operation<
      UpdaterCtx<SliceFromSchema<O>, SchemaUpdater<O> | SchemaUpdater<O>[]>
    >;
    initialState: SliceFromSchema<O>;
    reset: <K extends keyof SliceFromSchema<O> = keyof SliceFromSchema<O>>(
      ignoreList?: K[],
    ) => Operation<
      UpdaterCtx<SliceFromSchema<O>, SchemaUpdater<O> | SchemaUpdater<O>[]>
    >;
  };

/** @deprecated Use ImmerSchema. */
export type FxSchema<O extends SchemaMap = FxMap> = ImmerSchema<O>;

/**
 * Runtime store instance exposing state, update, and effect helpers.
 *
 * @remarks
 * Compatible with react-redux store expectations for interop.
 */
export interface FxStore<
  S extends AnyState,
  TSchemas extends StoreSchemaRegistry = StoreSchemaRegistry,
  Writable extends AnyState = S,
> {
  getScope: () => Scope;
  // part of redux store API
  getState: () => S;
  /** For generated slice writes, use the owning schema's update method. */
  update: (
    upds: RawDraftUpdater<Writable> | RawDraftUpdater<Writable>[],
  ) => Operation<UpdaterCtx<Writable>>;
  reset: (ignoreList?: (keyof Writable)[]) => Operation<UpdaterCtx<Writable>>;
  // part of redux store API
  subscribe: (fn: Listener) => () => void;
  // the default schema for this store
  schema: TSchemas[DefaultSchemaKey];
  // all schemas keyed by their registry entry
  schemas: TSchemas;
  run: ReturnType<typeof createRun>;
  // part of redux store API
  dispatch: (a: AnyAction | AnyAction[]) => unknown;
  // part of redux store API
  replaceReducer: (r: (s: S, a: AnyAction) => S) => void;
  getInitialState: () => S;
  [Symbol.observable]: () => unknown;
}

/**
 * Minimal shape of the generated query state.
 */
export interface QueryState {
  cache: TableOutput<AnyState>["initialState"];
  loaders: LoaderOutput["initialState"];
}
