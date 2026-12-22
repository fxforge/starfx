import React from "react";
import ReactDOM from "react-dom/client";
import { createStore, take } from "starfx";
import { Provider } from "starfx/react";
import { api, schema } from "./api.js";
import { App } from "./app.jsx";

init();

function init() {
  const store = createStore({ schema, tasks: [logger, api.register] });
  window.fx = store;

  ReactDOM.createRoot(document.getElementById("root")).render(
    <React.StrictMode>
      <Provider schema={schema} store={store}>
        <App id="1" />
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
