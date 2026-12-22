import { useDispatch, useSelector } from "starfx/react";
import { addExternalFolder, folders, metadata } from "./store/schema.js";
import { createFolder, increment } from "./thunks.js";
import "./App.css";

export default function App() {
  const dispatch = useDispatch();
  const items = useSelector(folders.folders.select);
  const count = useSelector(metadata.count.select);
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
