import { LoroDoc } from "loro-crdt";
import {
  type BaseSchema,
  type BoundSliceMap,
  bindSlices,
  createSchema,
  createSchemaWithStorage,
  type SchemaStorage,
  type SliceDefinitionMap,
} from "starfx";

export type Note = { id: string; text: string };
type Write = { name: "notes"; note: Note };
type State = { notes: readonly Note[] };
type NotesSlice = BaseSchema<readonly Note[], "notes"> & {
  add(note: Note): Write;
  select(state: Record<string, unknown>): readonly Note[];
};

const owners = new WeakSet<object>();
const document = new LoroDoc();
const peer = new LoroDoc();

const notes = {
  name: "notes",
  schema: "loro-notes",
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

function readNotes(): State {
  const stored = document.getMap("notes").toJSON();
  return { notes: Object.values(stored) as Note[] };
}

function createStorage(): SchemaStorage<State, Write> {
  let snapshot = readNotes();
  return {
    getSnapshot: () => snapshot,
    subscribe(listener) {
      return document.subscribe(() => {
        snapshot = readNotes();
        listener();
      });
    },
    *write(updates) {
      for (const update of updates) {
        if (!owners.has(update) || update.name !== "notes")
          throw new Error("Loro write belongs to a different schema.");
      }
      const stored = document.getMap("notes");
      for (const { note } of updates) stored.set(note.id, note);
      document.commit();
    },
  };
}

const definitions = { notes } satisfies SliceDefinitionMap;
const slices = bindSlices(definitions);
export const schema = createSchemaWithStorage<
  BoundSliceMap<typeof definitions>,
  Write
>(slices, createStorage);
export const defaultSchema = createSchema();
export const registry = { default: defaultSchema, plan: schema };

export function addLocalNote(): Write {
  return notes.add({
    id: crypto.randomUUID(),
    text: "A note from this device",
  });
}

export function importPeerNote() {
  const baseVersion = document.version();
  peer.import(document.export({ mode: "snapshot" }));
  const note = { id: crypto.randomUUID(), text: "A note from a peer" };
  peer.getMap("notes").set(note.id, note);
  peer.commit();
  document.import(peer.export({ mode: "update", from: baseVersion }));
}
