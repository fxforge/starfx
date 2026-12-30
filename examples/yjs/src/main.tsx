import React from "react";
import ReactDOM from "react-dom/client";
import { createStore, take } from "starfx";
import { Provider } from "starfx/react";
import App from "./App.js";
import { registry } from "./store/registry.js";
import { folders } from "./store/schema.js";
import { thunks } from "./thunks.js";
import "./index.css";

init();

async function init() {
  const store = createStore({
    schema: registry,
    tasks: [logger, thunks.register],
  });
  // Thunk registration is a task; wait here only for the first storage snapshot.
  const started = await store.run(folders.ready);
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

function* logger() {
  while (true) {
    const action = yield* take("*");
    console.log("action", action);
  }
}
