import { createThunks, mdw } from "starfx";
import { metadata } from "./store/registry.js";
import { folders } from "./store/schema.js";

export const thunks = createThunks();
thunks.use(mdw.err);
thunks.use(thunks.routes());

export const createFolder = thunks.create("folder:add", function* (_ctx, next) {
  yield* folders.update(
    folders.folders.add({
      id: crypto.randomUUID(),
      name: "Local folder",
      children: [],
    }),
  );
  yield* next();
});

export const increment = thunks.create(
  "counter:increment",
  function* (_ctx, next) {
    yield* metadata.update(metadata.count.increment());
    yield* next();
  },
);
