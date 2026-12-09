// https://github.com/colinhacks/zod/blob/c58bd9b0125881caee03a408eae88ec1dc5eb18b/packages/zod/build.mts
import * as fs from "node:fs";
import * as path from "node:path";
import { execaSync } from "execa";

const $ = execaSync({ stdio: "inherit" });

fs.rmSync("./dist", { recursive: true, force: true });

function writePackageJson(
  dir: string,
  fields: { type: "module" | "commonjs" },
) {
  const packageJsonPath = path.join(path.resolve(dir), "package.json");
  fs.mkdirSync(dir, { recursive: true });
  console.log(`writing package.json to ${packageJsonPath}...`);
  fs.writeFileSync(packageJsonPath, JSON.stringify(fields, null, 2), {
    flag: "wx",
  });
  return packageJsonPath;
}

console.log("building ESM...");
const esmPkg = writePackageJson("./src", { type: "module" });
try {
  $`pnpm exec tsc -p tsconfig.esm.json`;
} finally {
  fs.rmSync(esmPkg, { force: true });
}
writePackageJson("./dist/esm", { type: "module" });

console.log("building CJS...");
const cjsPkg = writePackageJson("./src", { type: "commonjs" });
try {
  $`pnpm exec tsc -p tsconfig.cjs.json`;
} finally {
  fs.rmSync(cjsPkg, { force: true });
}
writePackageJson("./dist/cjs", { type: "commonjs" });

console.log("building types...");
$`pnpm exec tsc -p tsconfig.types.json`;
writePackageJson("./dist/types", { type: "commonjs" });

console.log("DONE.");
