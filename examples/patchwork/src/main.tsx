import React from "react";
import ReactDOM from "react-dom/client";
import { createStore } from "starfx";
import { Provider } from "starfx/react";
import App from "./App.js";
import { automergeSchema, loroSchema, schemas, yjsSchema } from "./schemas.js";
import { thunks } from "./thunks.js";
import "./style.css";

init();

async function init() {
  const store = createStore({ schema: schemas, tasks: [thunks.register] });
  for (const schema of [loroSchema, yjsSchema, automergeSchema]) {
    const ready = await store.run(schema.ready);
    if (!ready.ok)
      throw ready.cause ?? new Error("Schema initialization failed");
  }
  const root = document.getElementById("root");
  if (!root) throw new Error("Missing app root");
  ReactDOM.createRoot(root).render(
    <React.StrictMode>
      <Provider store={store}>
        <App />
      </Provider>
    </React.StrictMode>,
  );
}
