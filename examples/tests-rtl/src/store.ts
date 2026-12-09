import { createStore } from "starfx";
import { api, initialState as schemaInitialState } from "./api";

export function setupStore({ initialState = {} }) {
  const store = createStore({
    initialState: {
      ...schemaInitialState,
      ...initialState,
    },
  });

  store.run(api.register);

  return store;
}
