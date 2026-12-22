import {
  createSchema,
  createSchemaWithStorage,
  type SchemaStorage,
  slice,
} from "starfx";
import * as Y from "yjs";

export interface Folder {
  id: string;
  name: string;
  children: unknown[];
}

type Write = { folder: Folder };
type State = { folders: readonly Folder[] };
const emptyFolders: readonly Folder[] = [];

export function createYjsSchema<const Namespace extends string | undefined>(
  document: Y.Doc,
  namespace: Namespace,
) {
  return createSchemaWithStorage(
    {
      folders: (name: string) => ({
        name,
        schema: "yjs-folders",
        initialState: emptyFolders,
        select: (state: State) => state.folders,
        writes: { add: (folder: Folder): Write => ({ folder }) },
      }),
    },
    (): SchemaStorage<State, Write> => {
      const folders = document.getArray<Folder>("folders");
      const read = () => ({ folders: folders.toArray() });
      let snapshot = read();
      return {
        getSnapshot: () => snapshot,
        subscribe(listener) {
          const observe = () => {
            snapshot = read();
            listener();
          };
          folders.observe(observe);
          return () => folders.unobserve(observe);
        },
        *write(updates) {
          document.transact(() => {
            for (const { folder } of updates) folders.push([folder]);
          });
        },
      };
    },
    { namespace },
  );
}

const document = new Y.Doc();
export const folders = createYjsSchema(document, "folders");
export const metadata = createSchema(
  { count: slice.num() },
  { namespace: "default" },
);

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
