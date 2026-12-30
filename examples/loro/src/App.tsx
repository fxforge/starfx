import { scopeSelectors } from "starfx";
import { useDispatch, useSelector } from "starfx/react";
import type { registry } from "./registry.js";
import { importPeerNote, schema } from "./schema.js";
import { createNote } from "./thunks.js";

type RootState = {
  default: typeof registry.default.initialState;
  plan: typeof schema.initialState;
};
const fromPlan = scopeSelectors((state: RootState) => state.plan);

export default function App() {
  const dispatch = useDispatch();
  const notes = useSelector(fromPlan(schema.notes.select));
  return (
    <main>
      <h1>Loro + StarFX</h1>
      <p>The StarFX snapshot is projected from a Loro document.</p>
      <div className="actions">
        <button type="button" onClick={() => dispatch(createNote())}>
          Add local note
        </button>
        <button type="button" onClick={importPeerNote}>
          Import peer update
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
