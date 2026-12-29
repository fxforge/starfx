import { scopeSelectors } from "starfx";
import { useDispatch, useSelector } from "starfx/react";
import type { registry } from "./registry.js";
import { importPeerNote, schema } from "./schema.js";
import { createNote } from "./thunks.js";

type RootState = {
  default: typeof registry.default.initialState;
  notes: typeof schema.initialState;
};
const fromNotes = scopeSelectors((state: RootState) => state.notes);

export default function App() {
  const dispatch = useDispatch();
  const notes = useSelector(fromNotes(schema.notes.select));
  return (
    <main>
      <h1>Automerge + StarFX</h1>
      <p>The StarFX snapshot is projected from an Automerge document.</p>
      <div className="actions">
        <button type="button" onClick={() => dispatch(createNote())}>
          Add local note
        </button>
        <button type="button" onClick={importPeerNote}>
          Import peer changes
        </button>
      </div>
      <ul>
        {notes.map((note) => (
          <li key={note.id}>{note.text}</li>
        ))}
      </ul>
    </main>
  );
}
