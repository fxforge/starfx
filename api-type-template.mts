import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";

const output = "src/query/api-types.ts";
const biome = createRequire(import.meta.url).resolve(
  "@biomejs/biome/bin/biome",
);
const formatted = spawnSync(
  process.execPath,
  [biome, "check", "--write", `--stdin-file-path=${output}`],
  {
    encoding: "utf8",
    input: createQueryApi(),
    stdio: ["pipe", "pipe", "inherit"],
  },
);
if (formatted.error) throw formatted.error;
if (formatted.status !== 0) throw new Error("Biome failed to format API types");

if (process.argv.includes("--check")) {
  if (
    !existsSync(output) ||
    readFileSync(output, "utf8") !== formatted.stdout
  ) {
    console.error(
      `${output} is out of date. Run pnpm template to regenerate it.`,
    );
    process.exitCode = 1;
  }
} else {
  writeFileSync(output, formatted.stdout);
  console.log(`Generated ${output}`);
}

function createQueryApi() {
  const methods = [
    "get",
    "post",
    "put",
    "patch",
    "delete",
    "options",
    "head",
    "connect",
    "trace",
  ];

  const uriTmpl = (method: string) =>
    `/**
 * Options only
 */
${method}(req: { supervisor?: Supervisor }): CreateAction<Ctx>;
${method}<P>(
  req: { supervisor?: Supervisor }
): CreateActionWithPayload<Omit<Ctx, 'payload'> & Payload<P>, P>;
${method}<_P extends never, ApiSuccess, ApiError = unknown>(
  req: { supervisor?: Supervisor }
): CreateAction<Omit<Ctx, 'json'> & FetchJson<ApiSuccess, ApiError extends unknown ? Ctx["_error"] : ApiError>, ApiSuccess>;
${method}<P, ApiSuccess, ApiError = unknown>(req: {
  supervisor?: Supervisor;
}): CreateActionWithPayload<
  Omit<Ctx, 'payload' | 'json'> &
    Payload<P> &
    FetchJson<ApiSuccess, ApiError extends unknown ? Ctx["_error"] : ApiError>,
  P,
  ApiSuccess
>;

/**
* Middleware only
*/
${method}(fn: MiddlewareApiCo<Ctx>): CreateAction<Ctx>;
${method}<Gtx extends Ctx = Ctx>(
  fn: MiddlewareApiCo<Gtx>,
): CreateAction<Gtx>;
${method}<P>(
  fn: MiddlewareApiCo<Omit<Ctx, 'payload'> & Payload<P>>,
): CreateActionWithPayload<Omit<Ctx, 'payload'> & Payload<P>, P>;
${method}<P, Gtx extends Ctx = Ctx>(
  fn: MiddlewareApiCo<Gtx>,
): CreateActionWithPayload<Gtx, P>;
${method}<_P extends never, ApiSuccess, ApiError = unknown>(
  fn: MiddlewareApiCo<Omit<Ctx, 'json'> & FetchJson<ApiSuccess, ApiError extends unknown ? Ctx["_error"] : ApiError>>,
): CreateAction<Omit<Ctx, 'json'> & FetchJson<ApiSuccess, ApiError extends unknown ? Ctx["_error"] : ApiError>, ApiSuccess>;
${method}<P, ApiSuccess, ApiError = unknown>(
  fn: MiddlewareApiCo<Ctx>,
): CreateActionWithPayload<
  Omit<Ctx, 'payload' | 'json'> &
    Payload<P> &
    FetchJson<ApiSuccess, ApiError extends unknown ? Ctx["_error"] : ApiError>,
  P,
  ApiSuccess
>;

/**
* Options and Middleware
*/
${method}(req: { supervisor?: Supervisor }, fn: MiddlewareApiCo<Ctx>): CreateAction<Ctx>;
${method}<Gtx extends Ctx = Ctx>(
  req: { supervisor?: Supervisor },
  fn: MiddlewareApiCo<Gtx>,
): CreateAction<Gtx>;
${method}<P>(
  req: { supervisor?: Supervisor },
  fn: MiddlewareApiCo<Omit<Ctx, 'payload'> & Payload<P>>,
): CreateActionWithPayload<Omit<Ctx, 'payload'> & Payload<P>, P>;
${method}<P, Gtx extends Ctx = Ctx>(
  req: { supervisor?: Supervisor },
  fn: MiddlewareApiCo<Gtx>,
): CreateActionWithPayload<Gtx, P>;
${method}<_P extends never, ApiSuccess, ApiError = unknown>(
  req: { supervisor?: Supervisor },
  fn: MiddlewareApiCo<Omit<Ctx, 'json'> & FetchJson<ApiSuccess, ApiError extends unknown ? Ctx["_error"] : ApiError>>,
): CreateAction<Omit<Ctx, 'json'> & FetchJson<ApiSuccess, ApiError extends unknown ? Ctx["_error"] : ApiError>, ApiSuccess>;
${method}<P, ApiSuccess, ApiError = unknown>(
  req: { supervisor?: Supervisor },
  fn: MiddlewareApiCo<Ctx>,
): CreateActionWithPayload<
  Omit<Ctx, 'payload' | 'json'> &
    Payload<P> &
    FetchJson<ApiSuccess, ApiError extends unknown ? Ctx["_error"] : ApiError>,
  P,
  ApiSuccess
>;`;
  const uriMethods = methods.map((m) => uriTmpl(m)).join("\n\n");

  const methodTmpl = (method: string) =>
    `/**
 * Only name
 */
${method}(name: ApiName): CreateAction<Ctx>;
${method}<P>(
  name: ApiName,
): CreateActionWithPayload<Omit<Ctx, 'payload'> & Payload<P>, P>;
${method}<_P extends never, ApiSuccess, ApiError = unknown>(
  name: ApiName,
): CreateAction<Omit<Ctx, 'json'> & FetchJson<ApiSuccess, ApiError extends unknown ? Ctx["_error"] : ApiError>, ApiSuccess>;
${method}<P, ApiSuccess, ApiError = unknown>(
  name: ApiName,
): CreateActionWithPayload<
  Omit<Ctx, 'payload' | 'json'> &
    Payload<P> &
    FetchJson<ApiSuccess, ApiError extends unknown ? Ctx["_error"] : ApiError>,
  P,
  ApiSuccess
>;

/**
 * Name and options
 */
${method}(name: ApiName, req: { supervisor?: Supervisor }): CreateAction<Ctx>;
${method}<P>(
  name: ApiName,
  req: { supervisor?: Supervisor }
): CreateActionWithPayload<Omit<Ctx, 'payload'> & Payload<P>, P>;
${method}<P, Gtx extends Ctx = Ctx>(
  name: ApiName,
  req: { supervisor?: Supervisor }
): CreateActionWithPayload<Gtx, P>;
${method}<_P extends never, ApiSuccess, ApiError = unknown>(
  name: ApiName,
  req: { supervisor?: Supervisor }
): CreateAction<Omit<Ctx, 'json'> & FetchJson<ApiSuccess, ApiError extends unknown ? Ctx["_error"] : ApiError>, ApiSuccess>;
${method}<P, ApiSuccess, ApiError = unknown>(
  name: ApiName,
  req: { supervisor?: Supervisor },
): CreateActionWithPayload<
  Omit<Ctx, 'payload' | 'json'> &
    Payload<P> &
    FetchJson<ApiSuccess, ApiError extends unknown ? Ctx["_error"] : ApiError>,
  P,
  ApiSuccess
>;

/**
 * Name and middleware
 */
${method}(name: ApiName, fn: MiddlewareApiCo<Ctx>): CreateAction<Ctx>;
${method}<Gtx extends Ctx = Ctx>(
  name: ApiName,
  fn: MiddlewareApiCo<Gtx>,
): CreateAction<Gtx>;
${method}<P>(
  name: ApiName,
  fn: MiddlewareApiCo<Omit<Ctx, 'payload'> & Payload<P>>,
): CreateActionWithPayload<Omit<Ctx, 'payload'> & Payload<P>, P>;
${method}<P, Gtx extends Ctx = Ctx>(
  name: ApiName,
  fn: MiddlewareApiCo<Gtx>,
): CreateActionWithPayload<Gtx, P>;
${method}<_P extends never, ApiSuccess, ApiError = unknown>(
  name: ApiName,
  fn: MiddlewareApiCo<Omit<Ctx, 'json'> & FetchJson<ApiSuccess, ApiError extends unknown ? Ctx["_error"] : ApiError>>,
): CreateAction<Omit<Ctx, 'json'> & FetchJson<ApiSuccess, ApiError extends unknown ? Ctx["_error"] : ApiError>, ApiSuccess>;
${method}<P, ApiSuccess, ApiError = unknown>(
  name: ApiName,
  fn: MiddlewareApiCo<
    Omit<Ctx, 'payload' | 'json'> &
      Payload<P> &
      FetchJson<ApiSuccess, ApiError extends unknown ? Ctx["_error"] : ApiError>
  >,
): CreateActionWithPayload<
  Omit<Ctx, 'payload' | 'json'> &
    Payload<P> &
    FetchJson<ApiSuccess, ApiError extends unknown ? Ctx["_error"] : ApiError>,
  P,
  ApiSuccess
>;

/**
 * Name, options, and middleware
 */
${method}(
  name: ApiName,
  req: { supervisor?: Supervisor },
  fn: MiddlewareApiCo<Ctx>,
): CreateAction<Ctx>;
${method}<Gtx extends Ctx = Ctx>(
  name: ApiName,
  req: { supervisor?: Supervisor },
  fn: MiddlewareApiCo<Gtx>,
): CreateAction<Gtx>;
${method}<P>(
  name: ApiName,
  req: { supervisor?: Supervisor },
  fn: MiddlewareApiCo<Omit<Ctx, 'payload'> & Payload<P>>,
): CreateActionWithPayload<Omit<Ctx, 'payload'> & Payload<P>, P>;
${method}<P, Gtx extends Ctx = Ctx>(
  name: ApiName,
  req: { supervisor?: Supervisor },
  fn: MiddlewareApiCo<Gtx>,
): CreateActionWithPayload<Gtx, P>;
${method}<_P extends never, ApiSuccess, ApiError = unknown>(
  name: ApiName,
  req: { supervisor?: Supervisor },
  fn: MiddlewareApiCo<Omit<Ctx, 'json'> & FetchJson<ApiSuccess, ApiError extends unknown ? Ctx["_error"] : ApiError>>,
): CreateAction<Omit<Ctx, 'json'> & FetchJson<ApiSuccess, ApiError extends unknown ? Ctx["_error"] : ApiError>, ApiSuccess>;
${method}<P, ApiSuccess, ApiError = unknown>(
  name: ApiName,
  req: { supervisor?: Supervisor },
  fn: MiddlewareApiCo<
    Omit<Ctx, 'payload' | 'json'> &
      Payload<P> &
      FetchJson<ApiSuccess, ApiError extends unknown ? Ctx["_error"] : ApiError>
  >,
): CreateActionWithPayload<
  Omit<Ctx, 'payload' | 'json'> &
    Payload<P> &
    FetchJson<ApiSuccess, ApiError extends unknown ? Ctx["_error"] : ApiError>,
  P,
  ApiSuccess
>;`;
  const regMethods = methods.map((m) => methodTmpl(m)).join("\n\n");

  const tmpl = `/**
* This is an auto-generated file, do not edit directly!
* Run "pnpm template" to generate this file.
*/
import type { ThunksApi } from "./thunk.js";
import type {
  ApiCtx,
  CreateAction,
  CreateActionWithPayload,
  FetchJson,
  MiddlewareApiCo,
  Supervisor,
} from "./types.js";
import type { Next, Payload } from "../types.js";
import type { Operation } from "effection";

export type ApiName = string | string[];

export interface QueryApi<Ctx extends ApiCtx = ApiCtx> extends ThunksApi<Ctx> {
  request: (
    r: Partial<RequestInit>,
  ) => (ctx: Ctx, next: Next) => Operation<unknown>;
  cache: () => (ctx: Ctx, next: Next) => Operation<unknown>;

  uri: (uri: string) => {
    ${uriMethods}
  }

${regMethods}
}`;

  return tmpl;
}
