import { createThunks, mdw } from "starfx";
import {
  addNote,
  automergeSchema,
  defaultSchema,
  loroSchema,
  makeDefaultNote,
  yjsSchema,
} from "./schemas.js";

export const thunks = createThunks();
thunks.use(mdw.err);
thunks.use(thunks.routes());

export const addImmerNote = thunks.create("note:immer", function* (_ctx, next) {
  yield* defaultSchema.update(defaultSchema.items.add(makeDefaultNote()));
  yield* next();
});

export const addLoroNote = thunks.create("note:loro", function* (_ctx, next) {
  yield* loroSchema.update(addNote("loro"));
  yield* next();
});

export const addYjsNote = thunks.create("note:yjs", function* (_ctx, next) {
  yield* yjsSchema.update(addNote("yjs"));
  yield* next();
});

export const addAutomergeNote = thunks.create(
  "note:automerge",
  function* (_ctx, next) {
    yield* automergeSchema.update(addNote("automerge"));
    yield* next();
  },
);
