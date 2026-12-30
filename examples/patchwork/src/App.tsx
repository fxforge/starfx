import { scopeSelectors } from "starfx";
import { useDispatch, useSelector } from "starfx/react";
import {
  automergeSchema,
  defaultSchema,
  loroSchema,
  yjsSchema,
} from "./schemas.js";
import {
  addAutomergeNote,
  addImmerNote,
  addLoroNote,
  addYjsNote,
} from "./thunks.js";

type RootState = {
  default: typeof defaultSchema.initialState;
  loro: typeof loroSchema.initialState;
  yjs: typeof yjsSchema.initialState;
  automerge: typeof automergeSchema.initialState;
};

const fromDefault = scopeSelectors((state: RootState) => state.default);
const fromLoro = scopeSelectors((state: RootState) => state.loro);
const fromYjs = scopeSelectors((state: RootState) => state.yjs);
const fromAutomerge = scopeSelectors((state: RootState) => state.automerge);

export default function App() {
  const dispatch = useDispatch();
  const immerItems = useSelector(
    fromDefault(defaultSchema.items.selectTableAsList),
  );
  const loroItems = useSelector(fromLoro(loroSchema.items.select));
  const yjsItems = useSelector(fromYjs(yjsSchema.items.select));
  const automergeItems = useSelector(
    fromAutomerge(automergeSchema.items.select),
  );
  const panels = [
    ["Immer · default", immerItems, addImmerNote],
    ["Loro", loroItems, addLoroNote],
    ["Yjs", yjsItems, addYjsNote],
    ["Automerge", automergeItems, addAutomergeNote],
  ] as const;

  return (
    <main>
      <header>
        <p className="eyebrow">One StarFX registry · four state engines</p>
        <h1>Patchwork</h1>
        <p>
          Each panel has its own schema and storage. The registry brings them
          together under one store, with Immer as the default.
        </p>
      </header>
      <section className="grid">
        {panels.map(([name, items, add]) => (
          <article key={name}>
            <div className="panel-heading">
              <h2>{name}</h2>
              <span>{items.length}</span>
            </div>
            <button type="button" onClick={() => dispatch(add())}>
              Add item
            </button>
            <ul>
              {items.map((item) => (
                <li key={item.id}>{item.text}</li>
              ))}
            </ul>
          </article>
        ))}
      </section>
    </main>
  );
}
