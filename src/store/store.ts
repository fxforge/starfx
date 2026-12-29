import {
  createChannel,
  createContext,
  createScope,
  createSignal,
  type Operation,
  type Scope,
  useScope,
  withResolvers,
} from "effection";
import { ActionContext, emit } from "../action.js";
import { safe } from "../fx/safe.js";
import {
  type InspectorAttributes,
  setInspectorAttributes,
} from "../inspector.js";
import type { AnyAction, AnyState } from "../types.js";
import { StoreContext, StoreUpdateContext } from "./context.js";
import storeUpdateApi from "./fx.js";
import { createRun } from "./run.js";
import type { Schema } from "./schema/binding.js";
import type {
  AnyImmerSchema,
  ImmerSchema,
  Listener,
  RegistryStore,
  SchemaMap,
  SingleSchemaStore,
  SliceFromSchema,
  StoreSchemaRegistry,
} from "./types.js";
import { DEFAULT_SCHEMA_KEY } from "./types.js";

type StoreContextValue =
  ReturnType<typeof StoreContext.expect> extends Operation<infer T> ? T : never;

const stubMsg = "This is merely a stub, not implemented";

let id = 0;

// https://github.com/reduxjs/redux/blob/4a6d2fb227ba119d3498a43fab8f53fe008be64c/src/createStore.js#L344
function observable() {
  return {
    subscribe: (_observer: unknown) => {
      throw new Error(stubMsg);
    },
    [Symbol.observable]() {
      return this;
    },
  };
}

export interface CreateSchemaStore<O extends SchemaMap> {
  scope?: Scope;
  schema: ImmerSchema<O>;
  inspector?: Partial<InspectorAttributes>;
  /**
   * Long-lived startup operations that run alongside schema initialization.
   *
   * These tasks are lifecycle-managed by the store, but `createStore()` does
   * not guarantee that arbitrary custom tasks have reached a caller-defined
   * ready state before the first dispatch. If a custom task needs stronger
   * startup coordination, it should expose and manage that readiness explicitly
   * using existing primitives.
   */
  tasks?: (() => Operation<void>)[];
}

export interface CreateStoreMulti<TSchemas extends StoreSchemaRegistry> {
  scope?: Scope;
  schema: TSchemas;
  inspector?: Partial<InspectorAttributes>;
  tasks?: (() => Operation<void>)[];
}

export const IdContext = createContext("starfx:id", 0);

/**
 * Creates a new FxStore instance for managing application state.
 *
 * @remarks
 * The store wraps an Effection scope and provides state management primitives,
 * listener registration, middleware application, and a `run` helper for
 * executing operations within the store's scope.
 *
 * Unlike traditional Redux stores, this store does not use reducers. Instead,
 * schemas own writes. The store publishes their snapshots and dispatches actions.
 *
 * @typeParam O - Slice factory map used to build schema/state shape.
 * @param options - Store configuration object.
 * @param options.scope - Optional Effection scope to use. If omitted, a new scope is created.
 * @param options.schema - Single schema or a keyed schema registry.
 * @param options.tasks - Long-lived startup operations to run in the
 * store scope alongside schema initialization.
 * @returns A fully configured store instance.
 *
 * @see {@link createSchema} for creating the schema and initial state.
 * @see {@link https://immerjs.github.io/immer/update-patterns | Immer update patterns}
 *
 * @example
 * ```ts
 * const schema = createSchema({
 *   users: slice.table<User>(),
 *   cache: slice.table(),
 *   loaders: slice.loaders(),
 * });
 *
 * const store = createStore({ schema });
 * ```
 */
export function createStore<T extends Schema>(options: {
  schema: T;
  scope?: Scope;
  inspector?: Partial<InspectorAttributes>;
  tasks?: (() => Operation<void>)[];
}): SingleSchemaStore<T>;
export function createStore<const TSchemas extends StoreSchemaRegistry>(
  options: CreateStoreMulti<TSchemas>,
): RegistryStore<TSchemas>;
export function createStore(options: {
  scope?: Scope;
  schema: Schema | StoreSchemaRegistry;
  inspector?: Partial<InspectorAttributes>;
  tasks?: (() => Operation<void>)[];
}): unknown {
  const {
    scope: initScope,
    schema: schemaInput,
    inspector = {},
    tasks = [],
  } = options;
  if (!schemaInput) throw new Error("At least one schema must be provided.");
  const isRegistry = !isSchema(schemaInput);
  const schemasMap = isRegistry
    ? schemaInput
    : { [DEFAULT_SCHEMA_KEY]: schemaInput };
  const baseSchema = schemasMap[DEFAULT_SCHEMA_KEY];
  const entries = Object.entries(schemasMap);
  if (!entries.some(([key]) => key === DEFAULT_SCHEMA_KEY)) {
    throw new Error("A schema registry must include `default`");
  }
  const seen = new Set<string>();
  for (const [key, schema] of entries) {
    if (!isSchema(schema)) throw new Error(`Invalid schema: ${key}`);
    if (seen.has(schema.snapshotSlot.name))
      throw new Error("Use a distinct schema for each namespace.");
    seen.add(schema.snapshotSlot.name);
  }

  const scope = initScope ?? createScope();
  scope.around(storeUpdateApi, {
    updateStore(args, next) {
      if (!supportsDraftUpdates(baseSchema)) return next(...args);
      // biome-ignore lint/nursery/noUnsafeTypeAssertion: the schema type is erased in this store implementation.
      return baseSchema.update(args[0]) as ReturnType<typeof next>;
    },
  });

  const listeners = new Set<Listener>();

  const signal = createSignal<AnyAction, void>();
  scope.set(ActionContext, signal);
  scope.set(StoreUpdateContext, createChannel<void, void>());
  const storeId = id++;
  scope.set(IdContext, storeId);
  setInspectorAttributes(scope, {
    name: "StarFX Store",
    kind: "store",
    storeId,
    ...inspector,
  });

  const initialState: AnyState = isRegistry
    ? Object.fromEntries(
        entries.map(([key, schema]) => [key, schema.initialState]),
      )
    : baseSchema.initialState;
  let state = initialState;
  const getDefaultState = () =>
    isRegistry ? state[DEFAULT_SCHEMA_KEY] : state;

  function getScope() {
    return scope;
  }

  function getState() {
    return state;
  }

  function getInitialState() {
    return initialState;
  }

  function subscribe(fn: Listener) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  }

  function notifyListeners() {
    for (const listener of listeners) listener();
  }

  function dispatch(action: AnyAction | AnyAction[]) {
    emit({ signal, action });
  }

  const run = createRun(scope);

  const store: StoreContextValue = {
    getScope,
    getState,
    getDefaultState,
    ...(supportsDraftUpdates(baseSchema)
      ? {
          update: baseSchema.update,
          reset: baseSchema.reset,
        }
      : {}),
    subscribe,
    schema: baseSchema,
    schemas: schemasMap,
    run,
    // instead of actions relating to store mutation, they
    // refer to pieces of business logic -- that can also mutate state
    dispatch,
    // stubs so `react-redux` is happy
    replaceReducer(
      _nextReducer: (
        s: SliceFromSchema<SchemaMap>,
        a: AnyAction,
      ) => SliceFromSchema<SchemaMap>,
    ): void {
      throw new Error(stubMsg);
    },
    getInitialState,
    [Symbol.observable]: observable,
  };

  scope.set(StoreContext, store);

  const initializers: (() => Operation<void>)[] = [];
  for (const [key, schema] of entries) {
    const ready = withResolvers<void>(`StarFX schema startup: ${key}`);
    const getSnapshot = () => (isRegistry ? state[key] : state);
    scope.set(schema.snapshotSlot, {
      ready: ready.operation,
      getSnapshot,
      replaceSnapshot(snapshot) {
        if (snapshot === getSnapshot()) return;
        state = isRegistry ? { ...state, [key]: snapshot } : snapshot;
      },
      notify: notifyListeners,
    });
    const initialize = schema.initialize;
    if (!initialize) {
      ready.resolve();
      continue;
    }
    initializers.push(function* initializeSchema() {
      try {
        const result = yield* safe(initialize);
        if (result.ok) ready.resolve();
        else ready.reject(result.error);
      } finally {
        ready.reject(
          new Error(`Store closed before schema '${key}' initialized.`),
        );
      }
    });
  }

  const labeledTasks = tasks.map((task, index) => {
    const taskName = task.name || `Startup task ${index + 1}`;
    return function* labeledTask(): Operation<void> {
      setInspectorAttributes(yield* useScope(), {
        name: `Store task: ${taskName}`,
        kind: "store-task",
        task: taskName,
        storeId,
      });
      yield* task();
    };
  });
  if (initializers.length || labeledTasks.length) {
    run([...labeledTasks, ...initializers]);
  }

  return store;
}

/**
 * @deprecated use {@link createStore}
 */
export const configureStore = createStore;

function isSchema(value: unknown): value is Schema {
  return (
    typeof value === "object" &&
    value !== null &&
    "initialState" in value &&
    "snapshotSlot" in value &&
    typeof value.snapshotSlot === "object" &&
    value.snapshotSlot !== null &&
    "expect" in value.snapshotSlot &&
    typeof value.snapshotSlot.expect === "function"
  );
}

function supportsDraftUpdates(value: Schema): value is AnyImmerSchema {
  return (
    "update" in value &&
    typeof value.update === "function" &&
    "reset" in value &&
    typeof value.reset === "function"
  );
}
