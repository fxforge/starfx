import React from "react";
import ReactDOM from "react-dom/client";
import { createStore, take } from "starfx";
import { Provider } from "starfx/react";
import App from "./App.tsx";
import { api, initialState, schema } from "./api.ts";
import "./index.css";

init();

function init() {
  const store = createStore({ initialState });
  // makes `fx` available in devtools
  Object.assign(window, { fx: store });

  store.run([
    function* logger() {
      while (true) {
        const action = yield* take("*");
        console.log("action", action);
      }
    },
    api.register,
  ]);

  ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
    <React.StrictMode>
      <Provider schema={schema} store={store}>
        <App id="1" />
      </Provider>
    </React.StrictMode>,
  );
}
