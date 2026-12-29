import type { LoroDoc } from "loro-crdt";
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

export type LoroWrite<Name extends string = string, Item = unknown> = {
  name: Name;
  value: Item;
};

type LoroArraySlice<Item, Name extends string> = BaseSchema<
  readonly Item[],
  Name
> & {
  add(item: Item): LoroWrite<Name, Item>;
  select(state: Record<string, unknown>): readonly Item[];
};

export const loro = {
  array<Item>() {
    return (<Name extends string>(name: Name): LoroArraySlice<Item, Name> => ({
      name,
      schema: "loro-array",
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

export function createLoroSchema<
  const Definitions extends Record<string, unknown>,
>(definitions: Definitions & SliceDefinitionMap, document: LoroDoc) {
  const slices = bindSlices(definitions);
  const keys = Object.keys(slices);
  function createStorage(): SchemaStorage<
    SliceFromSchema<BoundSliceMap<Definitions>>,
    LoroWrite
  > {
    const read = () =>
      Object.fromEntries(
        keys.map((key) => [key, document.getList(key).toArray()]),
      ) as SliceFromSchema<BoundSliceMap<Definitions>>;
    let snapshot = read();
    return {
      getSnapshot: () => snapshot,
      subscribe(listener) {
        return document.subscribe(() => {
          snapshot = read();
          listener();
        });
      },
      *write(updates) {
        for (const update of updates) {
          if (!Object.hasOwn(slices, update.name))
            throw new Error(`Unknown Loro slice: ${update.name}`);
        }
        for (const update of updates)
          document.getList(update.name).push(update.value);
        document.commit();
      },
    };
  }

  const schema = createSchemaWithStorage(definitions, createStorage);
  return { schema, document };
}
