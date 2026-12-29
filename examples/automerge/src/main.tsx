import React from "react";
import ReactDOM from "react-dom/client";
import { createStore } from "starfx";
import { Provider } from "starfx/react";
import App from "./App.js";
import { registry } from "./registry.js";
import { schema } from "./schema.js";
import { thunks } from "./thunks.js";
import "./style.css";

init();

async function init() {
  const store = createStore({
    schema: registry,
    tasks: [thunks.register],
  });
  const started = await store.run(schema.ready);
  if (!started.ok)
    throw started.cause ?? new Error("Schema initialization failed");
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
