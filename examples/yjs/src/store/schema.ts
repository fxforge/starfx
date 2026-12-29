import * as Y from "yjs";
import { createYjsSchema, yjs } from "../yjs-schema.js";

export interface Folder {
  id: string;
  name: string;
  children: unknown[];
}

const document = new Y.Doc();
const folderSlices = {
  folders: yjs.array<Folder>(),
};
export const folders = createYjsSchema(folderSlices, document);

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
