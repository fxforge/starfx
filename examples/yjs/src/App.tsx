import { scopeSelectors } from "starfx";
import { useDispatch, useSelector } from "starfx/react";
import { metadata } from "./store/registry.js";
import { addExternalFolder, folders } from "./store/schema.js";
import { createFolder, increment } from "./thunks.js";
import "./App.css";

type State = {
  folders: typeof folders.initialState;
  default: typeof metadata.initialState;
};
const fromFolders = scopeSelectors((state: State) => state.folders);
const fromMetadata = scopeSelectors((state: State) => state.default);
const selectFolders = fromFolders(folders.folders.select);
const selectCount = fromMetadata(metadata.count.select);

export default function App() {
  const dispatch = useDispatch();
  const items = useSelector(selectFolders);
  const count = useSelector(selectCount);
  return (
    <main>
      <h1>Yjs folders and an Immer counter</h1>
      <button type="button" onClick={() => dispatch(createFolder())}>
        Make folder
      </button>
      <button type="button" onClick={addExternalFolder}>
        Import folder from peer
      </button>
      <p>Folders: {items.length}</p>
      <ul>
        {items.map((item) => (
          <li key={item.id}>{item.name}</li>
        ))}
      </ul>
      <button type="button" onClick={() => dispatch(increment())}>
        Increment counter
      </button>
      <p>Counter: {count}</p>
    </main>
  );
}
