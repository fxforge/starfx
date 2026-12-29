import * as Automerge from "@automerge/automerge";
import {
  type BaseSchema,
  type BoundSliceMap,
  bindSlices,
  createSchema,
  createSchemaWithStorage,
  type SchemaStorage,
  type SliceDefinitionMap,
  type SliceFromSchema,
} from "starfx";

export type Note = { id: string; text: string };
type State = { notes: readonly Note[] };
type AutomergeState = { notes: Note[] };
type Write = { name: "notes"; note: Note };
type NotesSlice = BaseSchema<readonly Note[], "notes"> & {
  add(note: Note): Write;
  select(state: Record<string, unknown>): readonly Note[];
};
type StorageHandle = {
  storage: SchemaStorage<State, Write>;
  addLocalNote(): Write;
  importPeerNote(): void;
};

const owners = new WeakSet<object>();
const notes = {
  name: "notes",
  schema: "automerge-notes",
  initialState: [] as readonly Note[],
  add(note: Note) {
    const write = { name: "notes" as const, note };
    owners.add(write);
    return write;
  },
  select(state: Record<string, unknown>) {
    return state.notes as readonly Note[];
  },
} satisfies NotesSlice;

function createStorage(): StorageHandle {
  let document = Automerge.from<AutomergeState>({ notes: [] });
  let snapshot: State = { notes: document.notes };
  const listeners = new Set<() => void>();
  function publish() {
    snapshot = { notes: document.notes };
    for (const listener of listeners) listener();
  }
  const storage: SchemaStorage<State, Write> = {
    getSnapshot: () => snapshot,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    *write(updates) {
      for (const update of updates) {
        if (!owners.has(update) || update.name !== "notes")
          throw new Error("Automerge write belongs to a different schema.");
      }
      document = Automerge.change(document, "Add notes", (draft) => {
        for (const { note } of updates) draft.notes.push(note);
      });
      publish();
    },
  };
  return {
    storage,
    addLocalNote: () =>
      notes.add({ id: crypto.randomUUID(), text: "A note from this device" }),
    importPeerNote() {
      const base = document;
      const peer = Automerge.clone(base);
      const changedPeer = Automerge.change(
        peer,
        "Peer adds a note",
        (draft) => {
          draft.notes.push({
            id: crypto.randomUUID(),
            text: "A note from a peer",
          });
        },
      );
      const changes = Automerge.getChanges(base, changedPeer);
      [document] = Automerge.applyChanges(document, changes);
      publish();
    },
  };
}

const definitions = { notes } satisfies SliceDefinitionMap;
const slices = bindSlices(definitions);
const handle = createStorage();
export const schema = createSchemaWithStorage<
  BoundSliceMap<typeof definitions>,
  Write
>(slices, () => handle.storage);
export const defaultSchema = createSchema();
export const registry = { default: defaultSchema, notes: schema };
export const addLocalNote = handle.addLocalNote;
export const importPeerNote = handle.importPeerNote;
export type ExampleState = SliceFromSchema<typeof slices>;
