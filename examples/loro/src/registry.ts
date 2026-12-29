import { createSchema } from "starfx";
import { schema } from "./schema.js";

export const registry = { default: createSchema(), plan: schema };
