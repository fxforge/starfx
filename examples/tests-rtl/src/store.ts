import { createStore } from "starfx";
import { api, schema } from "./api";

export function setupStore({ initialState = {} } = {}) {
  void initialState;
  const store = createStore({
    schema,
    tasks: [api.register],
  });

  return store;
}
