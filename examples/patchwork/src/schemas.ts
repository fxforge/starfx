import * as Automerge from "@automerge/automerge";
import { LoroDoc } from "loro-crdt";
import {
  type BaseSchema,
  type BoundSliceMap,
  bindSlices,
  createSchema,
  createSchemaWithStorage,
  type SchemaStorage,
  slice,
} from "starfx";
import * as Y from "yjs";

export type Note = { id: string; text: string };
type State = { items: readonly Note[] };
type Write = { name: "items"; note: Note };
type NotesSlice = BaseSchema<readonly Note[], "items"> & {
  add(note: Note): Write;
  select(state: Record<string, unknown>): readonly Note[];
};

function makeNotesSlice(schemaName: string) {
  const writes = new WeakSet<object>();
  const notes = {
    name: "items",
    schema: schemaName,
    initialState: [] as readonly Note[],
    add(note: Note) {
      const write = { name: "items" as const, note };
      writes.add(write);
      return write;
    },
    select(state: Record<string, unknown>) {
      return state.items as readonly Note[];
    },
  } satisfies NotesSlice;
  return { notes, owns: (write: Write) => writes.has(write) };
}

export const defaultSchema = createSchema({
  items: slice.table<Note>(),
});

const loroDoc = new LoroDoc();
const loroDefinition = makeNotesSlice("loro-items");
const loroSlices = bindSlices({ items: loroDefinition.notes });
function createLoroStorage(): SchemaStorage<State, Write> {
  const read = (): State => ({
    items: Object.values(loroDoc.getMap("items").toJSON()) as Note[],
  });
  let snapshot = read();
  return {
    getSnapshot: () => snapshot,
    subscribe(listener) {
      return loroDoc.subscribe(() => {
        snapshot = read();
        listener();
      });
    },
    *write(updates) {
      if (updates.some((write) => !loroDefinition.owns(write)))
        throw new Error("Write does not belong to the Loro schema.");
      const items = loroDoc.getMap("items");
      for (const { note } of updates) items.set(note.id, note);
      loroDoc.commit();
    },
  };
}
export const loroSchema = createSchemaWithStorage<
  BoundSliceMap<{ items: typeof loroDefinition.notes }>,
  Write
>(loroSlices, createLoroStorage);

const yDoc = new Y.Doc();
const yDefinition = makeNotesSlice("yjs-items");
const ySlices = bindSlices({ items: yDefinition.notes });
function createYjsStorage(): SchemaStorage<State, Write> {
  const items = yDoc.getArray<Note>("items");
  const read = (): State => ({ items: items.toArray() });
  let snapshot = read();
  return {
    getSnapshot: () => snapshot,
    subscribe(listener) {
      const observe = () => {
        snapshot = read();
        listener();
      };
      items.observe(observe);
      return () => items.unobserve(observe);
    },
    *write(updates) {
      if (updates.some((write) => !yDefinition.owns(write)))
        throw new Error("Write does not belong to the Yjs schema.");
      yDoc.transact(() => {
        for (const { note } of updates) items.push([note]);
      });
    },
  };
}
export const yjsSchema = createSchemaWithStorage<
  BoundSliceMap<{ items: typeof yDefinition.notes }>,
  Write
>(ySlices, createYjsStorage);

type AutomergeState = { items: Note[] };
const automergeDefinition = makeNotesSlice("automerge-items");
const automergeSlices = bindSlices({ items: automergeDefinition.notes });
let automergeDoc = Automerge.from<AutomergeState>({ items: [] });
function createAutomergeStorage(): SchemaStorage<State, Write> {
  let snapshot: State = { items: automergeDoc.items };
  const listeners = new Set<() => void>();
  function publish() {
    snapshot = { items: automergeDoc.items };
    for (const listener of listeners) listener();
  }
  return {
    getSnapshot: () => snapshot,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    *write(updates) {
      if (updates.some((write) => !automergeDefinition.owns(write)))
        throw new Error("Write does not belong to the Automerge schema.");
      automergeDoc = Automerge.change(automergeDoc, (draft) => {
        for (const { note } of updates) draft.items.push(note);
      });
      publish();
    },
  };
}
export const automergeSchema = createSchemaWithStorage<
  BoundSliceMap<{ items: typeof automergeDefinition.notes }>,
  Write
>(automergeSlices, createAutomergeStorage);

export const schemas = {
  default: defaultSchema,
  loro: loroSchema,
  yjs: yjsSchema,
  automerge: automergeSchema,
};

export function addNote(backend: "loro" | "yjs" | "automerge"): Write {
  const note = {
    id: crypto.randomUUID(),
    text: `A note written through ${backend}`,
  };
  if (backend === "loro") return loroDefinition.notes.add(note);
  if (backend === "yjs") return yDefinition.notes.add(note);
  return automergeDefinition.notes.add(note);
}

export function makeDefaultNote() {
  const id = crypto.randomUUID();
  return {
    [id]: {
      id,
      text: "A note written through Immer",
    },
  };
}
