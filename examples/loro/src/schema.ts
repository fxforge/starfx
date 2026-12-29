import { LoroDoc } from "loro-crdt";
import { createLoroSchema, loro } from "./loro-schema.js";

export type Note = { id: string; text: string };

const definitions = {
  notes: loro.array<Note>(),
};
const binding = createLoroSchema(definitions, new LoroDoc());
export const schema = binding.schema;

export function addLocalNote() {
  return schema.notes.add({
    id: crypto.randomUUID(),
    text: "A note from this device",
  });
}

export function importPeerNote() {
  const { document } = binding;
  const baseVersion = document.version();
  const peer = LoroDoc.fromSnapshot(document.export({ mode: "snapshot" }));
  peer.getList("notes").push({
    id: crypto.randomUUID(),
    text: "A note from a peer",
  });
  peer.commit();
  document.import(peer.export({ mode: "update", from: baseVersion }));
}
