import * as Automerge from "@automerge/automerge";
import { automerge, createAutomergeSchema } from "./automerge-storage.js";

export type Note = { id: string; text: string };

const definitions = {
  notes: automerge.array<Note>(),
};
const binding = createAutomergeSchema(definitions);
export const schema = binding.schema;

export function addLocalNote() {
  return schema.notes.add({
    id: crypto.randomUUID(),
    text: "A note from this device",
  });
}

export function importPeerNote() {
  const base = binding.getDocument();
  const peer = Automerge.clone(base);
  const changedPeer = Automerge.change(peer, "Peer adds a note", (draft) => {
    draft.notes.push({ id: crypto.randomUUID(), text: "A note from a peer" });
  });
  binding.applyChanges(Automerge.getChanges(base, changedPeer));
}
