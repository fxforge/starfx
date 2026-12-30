import { fileURLToPath } from "node:url";
import { snapshotApiPerEntry } from "tsnapi/vitest";
import { describe } from "vitest";

const packageRoot = fileURLToPath(new URL("../../", import.meta.url));

describe("starfx public API", async () => {
  await snapshotApiPerEntry(packageRoot);
});
