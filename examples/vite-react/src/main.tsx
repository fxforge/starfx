import React from "react";
import ReactDOM from "react-dom/client";
import { createStore, take } from "starfx";
import { Provider } from "starfx/react";
import App from "./App.tsx";
import { api, schema } from "./api.ts";
import "./index.css";
import { GlobalGuesser } from "./age-guess.ts";

init();

function init() {
  const store = createStore({
    schema,
    tasks: [logger, api.register, GlobalGuesser.initialize],
  });
  // makes `fx` available in devtools
  Object.assign(window, { fx: store });

  ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
    <React.StrictMode>
      <Provider store={store}>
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
