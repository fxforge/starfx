import { createThunks, type ThunksApi } from "./thunk.js";

export * from "./api.js";
export * from "./create-key.js";
export * from "./types.js";

export { createThunks, type ThunksApi };

/**
 * @deprecated Use {@link createThunks} instead. This alias will be removed in a future version.
 */
export const createPipe = createThunks;
