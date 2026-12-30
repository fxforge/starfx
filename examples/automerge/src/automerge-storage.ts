import * as Automerge from "@automerge/automerge";
import {
  type BaseSchema,
  type BoundSliceMap,
  bindSlices,
  createSchemaWithStorage,
  type SchemaStorage,
  type SliceDefinition,
  type SliceDefinitionMap,
  type SliceFromSchema,
} from "starfx";

export type AutomergeWrite<Name extends string = string, Item = unknown> = {
  name: Name;
  value: Item;
};

type AutomergeArraySlice<Item, Name extends string> = BaseSchema<
  readonly Item[],
  Name
> & {
  add(item: Item): AutomergeWrite<Name, Item>;
  select(state: Record<string, unknown>): readonly Item[];
};

type AutomergeDocument = Record<string, unknown[]>;

export const automerge = {
  array<Item>() {
    return (<Name extends string>(
      name: Name,
    ): AutomergeArraySlice<Item, Name> => ({
      name,
      schema: "automerge-array",
      initialState: [],
      add(value) {
        return { name, value };
      },
      select(state) {
        return state[name] as readonly Item[];
      },
    })) satisfies SliceDefinition;
  },
};

export function createAutomergeSchema<
  const Definitions extends Record<string, unknown>,
>(definitions: Definitions & SliceDefinitionMap) {
  type Snapshot = SliceFromSchema<BoundSliceMap<Definitions>>;
  const slices = bindSlices(definitions);
  const keys = Object.keys(slices);
  const initialState = Object.fromEntries(
    keys.map((key) => {
      const slice = slices[key];
      if (!slice) throw new Error(`Missing Automerge slice: ${key}`);
      return [key, [...(slice.initialState as readonly unknown[])]];
    }),
  ) as AutomergeDocument;
  let document = Automerge.from<AutomergeDocument>(initialState);
  let snapshot = read();
  const listeners = new Set<() => void>();

  function read(): Snapshot {
    return Object.fromEntries(
      keys.map((key) => [key, document[key]]),
    ) as Snapshot;
  }

  function publish() {
    snapshot = read();
    for (const listener of listeners) listener();
  }

  const storage: SchemaStorage<Snapshot, AutomergeWrite> = {
    getSnapshot: () => snapshot,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    *write(updates) {
      for (const update of updates) {
        if (!Object.hasOwn(slices, update.name))
          throw new Error(`Unknown Automerge slice: ${update.name}`);
      }
      document = Automerge.change(document, "Update slices", (draft) => {
        for (const update of updates) draft[update.name].push(update.value);
      });
      publish();
    },
  };

  const schema = createSchemaWithStorage(definitions, () => storage);
  return {
    schema,
    getDocument: () => document,
    applyChanges(changes: Automerge.Change[]) {
      [document] = Automerge.applyChanges(document, changes);
      publish();
    },
  };
}
