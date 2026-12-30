import { defineConfig } from "tsdown";
import ApiSnapshot from "tsnapi/rolldown";

export default defineConfig({
  entry: {
    index: "src/index.ts",
    react: "src/react.ts",
    effection: "src/effection.ts",
    "effection/experimental": "src/effection/experimental.ts",
  },
  format: "esm",
  fixedExtension: false,
  unbundle: true,
  dts: true,
  attw: { profile: "esm-only" },
  clean: true,
  sourcemap: false,
  target: "es2020",
  plugins: [
    ApiSnapshot({ outputDir: "src/test/__snapshots__/tsnapi" }),
  ],
});
