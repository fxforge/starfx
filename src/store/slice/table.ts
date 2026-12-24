import type { Draft, Immutable } from "immer";
import type { IdProp } from "../../types.js";
import type { BaseSchema, SliceDefinition, SliceState } from "../types.js";
import { type KeyedActions, keyDraftAction } from "./draft-writes.js";
import {
  memoizeTableSelectors,
  type TableReadSelectors,
} from "./table-selectors.js";

type TableData<Entity> = Record<IdProp, Entity>;
type TableRootState<Entity> = Record<string, TableData<Entity>>;
type TableSelectorState = Record<string, unknown>;
type TableDraftState<Entity> = Draft<TableRootState<Entity>>;

interface PatchEntity<T> {
  [key: string]: Partial<T[keyof T]>;
}

type EntityOrFactory<Entity> = Entity | (() => Entity);
const isFactory = <T>(value: T | (() => T)): value is () => T =>
  typeof value === "function";
const excludesFalse = <T>(n?: T): n is T => Boolean(n);

type TableSelectors<Entity, Found> = Omit<
  TableReadSelectors<TableSelectorState, Immutable<Entity>, Found>,
  "findById"
> & {
  findById: (
    data: Readonly<TableData<Immutable<Entity>>>,
    props: { id: IdProp },
  ) => Found;
};

function tableSelectors<Row>(
  selectTable: (state: TableSelectorState) => Readonly<TableData<Row>>,
  empty?: EntityOrFactory<Row>,
) {
  const tableAsList = (data: Readonly<TableData<Row>>) =>
    Object.values(data).filter(excludesFalse);
  const findById = (data: Readonly<TableData<Row>>, { id }: { id: IdProp }) => {
    const row: Row | undefined = data[id];
    return empty ? row || (isFactory(empty) ? empty() : empty) : row;
  };
  const findByIds = (
    data: Readonly<TableData<Row>>,
    { ids }: { ids: readonly IdProp[] },
  ) => ids.map((id) => data[id]).filter(excludesFalse);
  const selectById = (state: TableSelectorState, props: { id: IdProp }) =>
    findById(selectTable(state), props);

  return {
    findById,
    findByIds,
    tableAsList,
    selectTable,
    selectById,
    ...memoizeTableSelectors(selectTable, findByIds, tableAsList),
  };
}

export interface TableActions<Entity = unknown> {
  add: (e: SliceState<Entity>) => (s: TableDraftState<Entity>) => void;
  set: (e: SliceState<Entity>) => (s: TableDraftState<Entity>) => void;
  remove: (ids: IdProp[]) => (s: TableDraftState<Entity>) => void;
  patch: (
    e: PatchEntity<SliceState<Entity>>,
  ) => (s: TableDraftState<Entity>) => void;
  merge: (
    e: PatchEntity<SliceState<Entity>>,
  ) => (s: TableDraftState<Entity>) => void;
  reset: () => (s: TableDraftState<Entity>) => void;
}

export interface TableOutput<
  Entity = unknown,
  Key extends string = string,
  Found = Immutable<Entity> | undefined,
> extends BaseSchema<Record<IdProp, Entity>, Key>,
    KeyedActions<TableActions<Entity>, Key>,
    TableSelectors<Entity, Found> {
  schema: "table";
  initialState: Record<IdProp, Entity>;
  empty: Entity | undefined;
}

/** Create the table helpers for a named slice. Use `slice.table` in schemas. */
export function createTable<Entity = unknown, Key extends string = string>(p: {
  name: Key;
  initialState?: TableData<Entity>;
  empty: EntityOrFactory<Entity>;
}): TableOutput<Entity, Key, Immutable<Entity>> & { empty: Entity };
export function createTable<Entity = unknown, Key extends string = string>(p: {
  name: Key;
  initialState?: TableData<Entity>;
  empty?: EntityOrFactory<Entity>;
}): TableOutput<Entity, Key>;
export function createTable<Entity = unknown, Key extends string = string>({
  name,
  empty,
  initialState = {},
}: {
  name: Key;
  initialState?: Record<IdProp, Entity>;
  empty?: Entity | (() => Entity);
}): TableOutput<Entity, Key> {
  const selectors = tableSelectors(
    // biome-ignore lint/nursery/noUnsafeTypeAssertion: the generic slice key isn't in TableSelectorState.
    (state: TableSelectorState) => state[name] as Immutable<TableData<Entity>>,
    // biome-ignore lint/nursery/noUnsafeTypeAssertion: the selector's immutable row type differs from input.
    empty as EntityOrFactory<Immutable<Entity>> | undefined,
  );

  const actions: TableActions<Entity> = {
    add: (entities) => (state) => {
      const table = state[name];
      Object.keys(entities).forEach((id) => {
        // biome-ignore lint/nursery/noUnsafeTypeAssertion: Immer maps generic entity rows to draft rows.
        table[id] = entities[id] as Draft<TableData<Entity>>[string];
      });
    },
    set: (entities) => (state) => {
      // biome-ignore lint/nursery/noUnsafeTypeAssertion: Immer maps generic table data to a draft shape.
      state[name] = entities as Draft<TableData<Entity>>;
    },
    remove: (ids) => (state) => {
      const table = state[name];
      ids.forEach((id) => {
        delete table[id];
      });
    },
    patch: (entities) => (state) => {
      const table = state[name];
      Object.keys(entities).forEach((id) => {
        // biome-ignore lint/nursery/noUnsafeTypeAssertion: generic indexed draft lookup loses the entity type.
        const row = table[id] as Entity | undefined;
        // biome-ignore lint/nursery/noUnsafeTypeAssertion: Immer's recursive draft transform isn't inferred here.
        table[id] = { ...row, ...entities[id] } as Draft<
          TableData<Entity>
        >[string];
      });
    },
    merge: (entities) => (state) => {
      const table = state[name];
      Object.keys(entities).forEach((id) => {
        // biome-ignore lint/nursery/noUnsafeTypeAssertion: merge intentionally traverses generic entity fields.
        const entity = entities[id] as Record<string, unknown>;
        // biome-ignore lint/nursery/noUnsafeTypeAssertion: merge intentionally traverses generic draft fields.
        const row = table[id] as Record<string, unknown>;
        Object.keys(entity).forEach((prop) => {
          const val = entity[prop];
          if (Array.isArray(val)) {
            // biome-ignore lint/nursery/noUnsafeTypeAssertion: arrays are appended only after runtime narrowing.
            (row[prop] as unknown[]).push(...val);
          } else {
            row[prop] = val;
          }
        });
      });
    },
    reset: () => (state) => {
      // biome-ignore lint/nursery/noUnsafeTypeAssertion: Immer maps generic table data to a draft shape.
      state[name] = initialState as Draft<TableData<Entity>>;
    },
  };
  const keyed = keyDraftAction(name);
  return {
    name,
    schema: "table",
    initialState,
    empty: isFactory(empty) ? empty() : empty,
    add: keyed(actions.add),
    set: keyed(actions.set),
    remove: keyed(actions.remove),
    patch: keyed(actions.patch),
    merge: keyed(actions.merge),
    reset: keyed(actions.reset),
    ...selectors,
  } satisfies TableOutput<Entity, Key>;
}

/**
 * Create a table-style slice for entity storage (id -> entity map).
 *
 * @remarks
 * The table slice mimics a database table where entities are stored in a
 * `Record<IdProp, Entity>` structure. It provides:
 *
 * **Selectors:**
 * - `selectTable` - Get the entire table object
 * - `selectTableAsList` - Get all entities as an array
 * - `selectById` - Get single entity by id (returns `empty` if not found)
 * - `selectByIds` - Get multiple entities by ids
 *
 * **Updaters:**
 * - `add` - Add or replace entities
 * - `set` - Replace entire table
 * - `remove` - Remove entities by ids
 * - `patch` - Shallowly update entities, inserting missing rows
 * - `merge` - Update existing entities, appending to existing array fields
 * - `reset` - Reset to initial state
 *
 * **Empty value:**
 * When `empty` is provided and `selectById` doesn't find an entity, it returns
 * the empty value instead of `undefined`. This promotes safer code by providing
 * stable assumptions about data shape (no optional chaining needed).
 *
 * @typeParam Entity - The entity type stored in the table.
 * @param options - Table configuration.
 * @param options.initialState - Optional initial map of entities.
 * @param options.empty - Optional empty entity (or factory) returned for missing lookups.
 * @returns A factory accepting the slice name and returning a {@link TableOutput}.
 *
 * @see {@link https://bower.sh/death-by-thousand-existential-checks | Why empty values matter}
 * @see {@link https://bower.sh/entity-factories | Entity factories pattern}
 *
 * @example Basic usage
 * ```ts
 * import { createSchema, createStore, select, slice } from "starfx";
 *
 * interface User {
 *   id: string;
 *   name: string;
 *   email: string;
 * }
 *
 * const schema = createSchema({
 *   users: slice.table<User>({ empty: { id: '', name: '', email: '' } }),
 * });
 * const store = createStore({ schema });
 *
 * await store.run(function* () {
 *   // Add users
 *   yield* schema.update(
 *     schema.users.add({
 *       '1': { id: '1', name: 'Alice', email: 'alice@example.com' },
 *       '2': { id: '2', name: 'Bob', email: 'bob@example.com' },
 *     }),
 *   );
 *
 *   // Get user (returns empty if not found)
 *   const user = yield* select(schema.users.selectById, { id: '1' });
 *
 *   // Partial update
 *   yield* schema.update(
 *     schema.users.patch({ '1': { name: 'Alice Smith' } }),
 *   );
 *
 *   // Remove users
 *   yield* schema.update(schema.users.remove(['2']));
 * });
 * ```
 */
export function table<Entity = unknown>(options: {
  initialState?: TableData<Entity>;
  empty: EntityOrFactory<Entity>;
}): <Key extends string>(
  name: Key,
) => TableOutput<Entity, Key, Immutable<Entity>> & { empty: Entity };
export function table<Entity = unknown>(options?: {
  initialState?: TableData<Entity>;
  empty?: EntityOrFactory<Entity>;
}): <Key extends string>(name: Key) => TableOutput<Entity, Key>;
export function table<Entity = unknown>(
  options: {
    initialState?: Record<IdProp, Entity>;
    empty?: Entity | (() => Entity);
  } = {},
): <Key extends string>(name: Key) => TableOutput<Entity, Key> {
  const { initialState, empty } = options;
  return (<Key extends string>(name: Key) =>
    createTable<Entity, Key>({
      name,
      empty,
      initialState,
    })) satisfies SliceDefinition;
}
