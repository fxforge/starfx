import type { Operation } from "effection";
import type { Next, Payload } from "../types.js";
import type { ThunksApi } from "./thunk.js";
import type {
  ApiCtx,
  CreateAction,
  CreateActionWithPayload,
  FetchJson,
  MiddlewareApiCo,
  Supervisor,
} from "./types.js";

export type ApiName = string | string[];

type ApiOptions = { supervisor?: Supervisor };
type HttpMethod =
  | "get"
  | "post"
  | "put"
  | "patch"
  | "delete"
  | "options"
  | "head"
  | "connect"
  | "trace";

/** The shared overload set for a URI-bound method or a named API method. */
interface ApiMethod<Ctx extends ApiCtx, Prefix extends unknown[]> {
  (...args: [...Prefix, req: ApiOptions]): CreateAction<Ctx>;
  <P>(
    ...args: [...Prefix, req: ApiOptions]
  ): CreateActionWithPayload<Omit<Ctx, "payload"> & Payload<P>, P>;
  <_P extends never, ApiSuccess, ApiError = unknown>(
    ...args: [...Prefix, req: ApiOptions]
  ): CreateAction<
    Omit<Ctx, "json"> &
      FetchJson<
        ApiSuccess,
        ApiError extends unknown ? Ctx["_error"] : ApiError
      >,
    ApiSuccess
  >;
  <P, ApiSuccess, ApiError = unknown>(
    ...args: [...Prefix, req: ApiOptions]
  ): CreateActionWithPayload<
    Omit<Ctx, "payload" | "json"> &
      Payload<P> &
      FetchJson<
        ApiSuccess,
        ApiError extends unknown ? Ctx["_error"] : ApiError
      >,
    P,
    ApiSuccess
  >;

  (...args: [...Prefix, fn: MiddlewareApiCo<Ctx>]): CreateAction<Ctx>;
  <Gtx extends Ctx = Ctx>(
    ...args: [...Prefix, fn: MiddlewareApiCo<Gtx>]
  ): CreateAction<Gtx>;
  <P>(
    ...args: [...Prefix, fn: MiddlewareApiCo<Omit<Ctx, "payload"> & Payload<P>>]
  ): CreateActionWithPayload<Omit<Ctx, "payload"> & Payload<P>, P>;
  <P, Gtx extends Ctx = Ctx>(
    ...args: [...Prefix, fn: MiddlewareApiCo<Gtx>]
  ): CreateActionWithPayload<Gtx, P>;
  <_P extends never, ApiSuccess, ApiError = unknown>(
    ...args: [
      ...Prefix,
      fn: MiddlewareApiCo<
        Omit<Ctx, "json"> &
          FetchJson<
            ApiSuccess,
            ApiError extends unknown ? Ctx["_error"] : ApiError
          >
      >,
    ]
  ): CreateAction<
    Omit<Ctx, "json"> &
      FetchJson<
        ApiSuccess,
        ApiError extends unknown ? Ctx["_error"] : ApiError
      >,
    ApiSuccess
  >;
  <P, ApiSuccess, ApiError = unknown>(
    ...args: [
      ...Prefix,
      fn: MiddlewareApiCo<
        Omit<Ctx, "payload" | "json"> &
          Payload<P> &
          FetchJson<
            ApiSuccess,
            ApiError extends unknown ? Ctx["_error"] : ApiError
          >
      >,
    ]
  ): CreateActionWithPayload<
    Omit<Ctx, "payload" | "json"> &
      Payload<P> &
      FetchJson<
        ApiSuccess,
        ApiError extends unknown ? Ctx["_error"] : ApiError
      >,
    P,
    ApiSuccess
  >;

  (
    ...args: [...Prefix, req: ApiOptions, fn: MiddlewareApiCo<Ctx>]
  ): CreateAction<Ctx>;
  <Gtx extends Ctx = Ctx>(
    ...args: [...Prefix, req: ApiOptions, fn: MiddlewareApiCo<Gtx>]
  ): CreateAction<Gtx>;
  <P>(
    ...args: [
      ...Prefix,
      req: ApiOptions,
      fn: MiddlewareApiCo<Omit<Ctx, "payload"> & Payload<P>>,
    ]
  ): CreateActionWithPayload<Omit<Ctx, "payload"> & Payload<P>, P>;
  <P, Gtx extends Ctx = Ctx>(
    ...args: [...Prefix, req: ApiOptions, fn: MiddlewareApiCo<Gtx>]
  ): CreateActionWithPayload<Gtx, P>;
  <_P extends never, ApiSuccess, ApiError = unknown>(
    ...args: [
      ...Prefix,
      req: ApiOptions,
      fn: MiddlewareApiCo<
        Omit<Ctx, "json"> &
          FetchJson<
            ApiSuccess,
            ApiError extends unknown ? Ctx["_error"] : ApiError
          >
      >,
    ]
  ): CreateAction<
    Omit<Ctx, "json"> &
      FetchJson<
        ApiSuccess,
        ApiError extends unknown ? Ctx["_error"] : ApiError
      >,
    ApiSuccess
  >;
  <P, ApiSuccess, ApiError = unknown>(
    ...args: [
      ...Prefix,
      req: ApiOptions,
      fn: MiddlewareApiCo<
        Omit<Ctx, "payload" | "json"> &
          Payload<P> &
          FetchJson<
            ApiSuccess,
            ApiError extends unknown ? Ctx["_error"] : ApiError
          >
      >,
    ]
  ): CreateActionWithPayload<
    Omit<Ctx, "payload" | "json"> &
      Payload<P> &
      FetchJson<
        ApiSuccess,
        ApiError extends unknown ? Ctx["_error"] : ApiError
      >,
    P,
    ApiSuccess
  >;
}

interface NamedApiMethod<Ctx extends ApiCtx>
  extends ApiMethod<Ctx, [name: ApiName]> {
  (name: ApiName): CreateAction<Ctx>;
  <P>(
    name: ApiName,
  ): CreateActionWithPayload<Omit<Ctx, "payload"> & Payload<P>, P>;
  <_P extends never, ApiSuccess, ApiError = unknown>(
    name: ApiName,
  ): CreateAction<
    Omit<Ctx, "json"> &
      FetchJson<
        ApiSuccess,
        ApiError extends unknown ? Ctx["_error"] : ApiError
      >,
    ApiSuccess
  >;
  <P, ApiSuccess, ApiError = unknown>(
    name: ApiName,
  ): CreateActionWithPayload<
    Omit<Ctx, "payload" | "json"> &
      Payload<P> &
      FetchJson<
        ApiSuccess,
        ApiError extends unknown ? Ctx["_error"] : ApiError
      >,
    P,
    ApiSuccess
  >;
}

type UriMethods<Ctx extends ApiCtx> = {
  [Method in HttpMethod]: ApiMethod<Ctx, []>;
};

export interface QueryApi<Ctx extends ApiCtx = ApiCtx> extends ThunksApi<Ctx> {
  get: NamedApiMethod<Ctx>;
  post: NamedApiMethod<Ctx>;
  put: NamedApiMethod<Ctx>;
  patch: NamedApiMethod<Ctx>;
  delete: NamedApiMethod<Ctx>;
  options: NamedApiMethod<Ctx>;
  head: NamedApiMethod<Ctx>;
  connect: NamedApiMethod<Ctx>;
  trace: NamedApiMethod<Ctx>;
  request: (
    r: Partial<RequestInit>,
  ) => (ctx: Ctx, next: Next) => Operation<unknown>;
  cache: () => (ctx: Ctx, next: Next) => Operation<unknown>;
  uri: (uri: string) => UriMethods<Ctx>;
}
