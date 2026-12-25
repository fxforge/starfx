import {
  type BaseSchema,
  type BoundSliceMap,
  bindSlices,
  createSchema,
  createSchemaWithStorage,
  type SchemaStorage,
  type SliceDefinition,
  type SliceDefinitionMap,
  type SliceFromSchema,
  slice,
} from "starfx";
import * as Y from "yjs";

export interface Folder {
  id: string;
  name: string;
  children: unknown[];
}

type YjsWrite<Name extends string = string> = {
  name: Name;
  value: unknown;
};
type YjsArraySlice<Item, Name extends string> = BaseSchema<
  readonly Item[],
  Name
> & {
  add(item: Item): YjsWrite<Name>;
  select(state: Record<string, unknown>): readonly Item[];
};
const writeOwners = new WeakMap<object, object>();

export const yjs = {
  array<Item>() {
    return (<Name extends string>(name: Name): YjsArraySlice<Item, Name> => {
      const slice: YjsArraySlice<Item, Name> = {
        name,
        schema: "yjs-array",
        initialState: [],
        add(value) {
          const write: YjsWrite<Name> = { name, value };
          writeOwners.set(write, slice);
          return write;
        },
        select(state) {
          return state[name] as readonly Item[];
        },
      };
      return slice;
    }) satisfies SliceDefinition;
  },
};

/** Construct a Yjs-backed schema from user-defined Yjs slice definitions. */
export function createYjsSchema<const O extends Record<string, unknown>>(
  definitions: O & SliceDefinitionMap,
  document: Y.Doc,
) {
  const slices = bindSlices(definitions);
  const keys = Object.keys(slices);
  function createStorage(): SchemaStorage<
    SliceFromSchema<BoundSliceMap<O>>,
    YjsWrite
  > {
    const arrays = keys.map((key) => document.getArray<unknown>(key));
    const read = () =>
      Object.fromEntries(
        keys.map((key, index) => [key, arrays[index].toArray()]),
      ) as SliceFromSchema<BoundSliceMap<O>>;
    let snapshot = read();
    return {
      getSnapshot: () => snapshot,
      subscribe(listener) {
        const observe = () => {
          snapshot = read();
          listener();
        };
        for (const array of arrays) array.observe(observe);
        return () => {
          for (const array of arrays) array.unobserve(observe);
        };
      },
      *write(updates) {
        for (const write of updates) {
          const owner = writeOwners.get(write);
          if (!owner || owner !== slices[write.name])
            throw new Error("Yjs write belongs to a different schema.");
        }
        document.transact(() => {
          for (const update of updates) {
            document.getArray<unknown>(update.name).push([update.value]);
          }
        });
      },
    };
  }

  return createSchemaWithStorage<typeof slices, YjsWrite>(
    slices,
    createStorage,
  );
}

const document = new Y.Doc();
const folderSlices = {
  folders: yjs.array<Folder>(),
} satisfies SliceDefinitionMap;
export const folders = createYjsSchema(folderSlices, document);
export const metadata = createSchema({
  count: slice.num(),
});

export function addExternalFolder() {
  const peer = new Y.Doc();
  try {
    Y.applyUpdate(peer, Y.encodeStateAsUpdate(document));
    peer.getArray<Folder>("folders").push([
      {
        id: crypto.randomUUID(),
        name: "Folder from a peer",
        children: [],
      },
    ]);
    Y.applyUpdate(
      document,
      Y.encodeStateAsUpdate(peer, Y.encodeStateVector(document)),
    );
  } finally {
    peer.destroy();
  }
}
