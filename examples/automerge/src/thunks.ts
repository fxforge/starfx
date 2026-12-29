import { createThunks, mdw } from "starfx";
import { addLocalNote, schema } from "./schema.js";

export const thunks = createThunks();
thunks.use(mdw.err);
thunks.use(thunks.routes());

export const createNote = thunks.create("note:add", function* (_ctx, next) {
  yield* schema.update(addLocalNote());
  yield* next();
});
