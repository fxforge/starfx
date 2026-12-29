import { createSchema, slice } from "starfx";
import { folders } from "./schema.js";

export const metadata = createSchema({
  count: slice.num(),
});

export const registry = { default: metadata, folders };
