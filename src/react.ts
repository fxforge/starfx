import React, { type ReactElement } from "react";
import {
  Provider as ReduxProvider,
  useDispatch,
  useStore as useReduxStore,
  useSelector,
} from "react-redux";
import { getIdFromAction } from "./action.js";
import type { ThunkAction } from "./query/index.js";
import {
  type FxStore,
  type ImmerSchema,
  PERSIST_LOADER_ID,
} from "./store/index.js";
import type { Schema } from "./store/schema/binding.js";
import type { LoaderOutput } from "./store/slice/loaders.js";
import type { TableOutput } from "./store/slice/table.js";
import type { SchemaMap, SliceFromSchema } from "./store/types.js";
import type {
  ActionFn,
  ActionFnWithPayload,
  AnyState,
  LoaderState,
} from "./types.js";

export type { TypedUseSelectorHook } from "react-redux";
export { useDispatch, useSelector } from "react-redux";

const {
  useContext,
  useEffect,
  useRef,
  createContext,
  createElement: h,
} = React;

type WithLoadersMap = SchemaMap & { loaders: LoaderOutput };
type WithCacheMap = SchemaMap & {
  cache: Pick<TableOutput, "schema" | "name" | "initialState" | "selectById">;
};

export type TypedHooks<O extends SchemaMap> = {
  useSelector: <Selected>(
    selector: (state: SliceFromSchema<O>) => Selected,
    equalityFn?: (left: Selected, right: Selected) => boolean,
  ) => Selected;
  useStore: () => FxStore<SliceFromSchema<O>>;
  useSchema: () => ImmerSchema<O>;
  useSchemaWithLoaders: O extends WithLoadersMap ? () => ImmerSchema<O> : never;
  useSchemaWithCache: O extends WithCacheMap ? () => ImmerSchema<O> : never;
  useLoader: O extends WithLoadersMap
    ? <A extends LoaderActionInput = LoaderActionInput>(
        action: A,
      ) => LoaderState
    : never;
  useApi: O extends WithLoadersMap
    ? <A extends ApiActionInput>(action: A) => UseApiReturn<A>
    : never;
  useQuery: O extends WithLoadersMap
    ? <P = unknown, A extends ThunkAction<P> = ThunkAction<P>>(
        action: A,
      ) => UseApiAction<A>
    : never;
  useCache: O extends WithCacheMap
    ? <P = unknown, ApiSuccess = unknown>(
        action: ThunkAction<P, ApiSuccess>,
      ) => UseCacheResult<ApiSuccess, ThunkAction<P, ApiSuccess>>
    : never;
};

export interface UseApiProps<P = unknown> extends LoaderState {
  trigger: (p: P) => void;
  action: ActionFnWithPayload<P>;
}
export interface UseApiSimpleProps extends LoaderState {
  trigger: () => void;
  action: ActionFnWithPayload;
}
export interface UseApiAction<A extends ThunkAction = ThunkAction>
  extends LoaderState {
  trigger: () => void;
  action: A;
}
export type UseApiResult<P, A extends ThunkAction = ThunkAction> =
  | UseApiProps<P>
  | UseApiSimpleProps
  | UseApiAction<A>;

export interface UseCacheResult<D, A extends ThunkAction = ThunkAction>
  extends UseApiAction<A> {
  data: D | null;
}

type LoaderActionInput = ThunkAction | ActionFn | ActionFnWithPayload<never>;
type ApiActionInput = ThunkAction | ActionFn | ActionFnWithPayload<never>;
type UseApiReturn<A extends ApiActionInput> = A extends ActionFn
  ? UseApiSimpleProps
  : A extends ActionFnWithPayload<infer P>
    ? UseApiProps<P>
    : A extends ThunkAction
      ? UseApiAction<A>
      : never;

const SchemaContext = createContext<unknown>(null);

export function createTypedHooks<O extends SchemaMap>(
  _schema: ImmerSchema<O>,
): TypedHooks<O> {
  return {
    useSelector,
    useStore: () => useStore<O>(),
    useSchema: () => useSchema<O>(),
    useSchemaWithLoaders: (() =>
      useSchemaWithLoaders<
        O & WithLoadersMap
      >()) as TypedHooks<O>["useSchemaWithLoaders"],
    useSchemaWithCache: (() =>
      useSchemaWithCache<
        O & WithCacheMap
      >()) as TypedHooks<O>["useSchemaWithCache"],
    useLoader: ((action) =>
      useLoader<O & WithLoadersMap>(action)) as TypedHooks<O>["useLoader"],
    useApi: ((action) =>
      useApi<O & WithLoadersMap>(action)) as TypedHooks<O>["useApi"],
    useQuery: ((action) =>
      useQuery<O & WithLoadersMap>(action)) as TypedHooks<O>["useQuery"],
    useCache: ((action) =>
      useCache<O & WithCacheMap>(action)) as TypedHooks<O>["useCache"],
  };
}

/**
 * React Provider to wire the `FxStore` and schema into React context.
 *
 * @remarks
 * Wrap your application with this provider to make hooks like
 * {@link useSchema}, {@link useStore}, {@link useLoader}, {@link useApi},
 * {@link useQuery}, and {@link useCache} available to all descendants.
 *
 * This provider integrates with react-redux internally, so standard Redux
 * DevTools will work with your starfx store.
 *
 * @param props - Provider props.
 * @param props.store - The {@link FxStore} instance created by {@link createStore}.
 * @param props.schema - Schema created by {@link createSchema}, optional; defaults to `store.schema`.
 * @param props.children - React children to render.
 *
 * @see {@link createStore} for creating the store.
 * @see {@link createSchema} for creating the schema.
 *
 * @example
 * ```tsx
 * import { Provider } from 'starfx/react';
 * import { store, schema } from './store';
 *
 * function App() {
 *   return (
 *     <Provider store={store} schema={schema}>
 *       <MyApp />
 *     </Provider>
 *   );
 * }
 * ```
 */
export function Provider<S extends AnyState, T extends Schema>({
  store,
  schema,
  children,
}: {
  store: Pick<
    FxStore<S>,
    | "getState"
    | "subscribe"
    | "dispatch"
    | "replaceReducer"
    | typeof Symbol.observable
  > & { schema: T };
  schema?: NoInfer<T>;
  children?: React.ReactNode;
}): React.ReactElement {
  const schemaValue = schema ?? store.schema;
  const inner = h(SchemaContext.Provider, { value: schemaValue }, children);
  return h(ReduxProvider, { store, children: inner });
}

export function useSchema<O extends SchemaMap = SchemaMap>(): ImmerSchema<O> {
  const ctx = useContext(SchemaContext);
  if (!ctx) throw new Error("No Schema available in context");
  return ctx as ImmerSchema<O>;
}

export function useSchemaWithLoaders<
  O extends WithLoadersMap = WithLoadersMap,
>(): ImmerSchema<O> {
  const ctx = useContext(SchemaContext);
  if (!ctx) throw new Error("No Schema available in context");
  return ctx as ImmerSchema<O>;
}

export function useSchemaWithCache<
  O extends WithCacheMap = WithCacheMap,
>(): ImmerSchema<O> {
  const ctx = useContext(SchemaContext);
  if (!ctx) throw new Error("No Schema available in context");
  return ctx as ImmerSchema<O>;
}

export function useStore<O extends SchemaMap>() {
  return useReduxStore() as FxStore<SliceFromSchema<O>>;
}

/**
 * Get the loader state for an action creator or action.
 *
 * @remarks
 * Loaders track the lifecycle of thunks and endpoints (idle, loading, success, error).
 * This hook subscribes to loader state and triggers re-renders when it changes.
 *
 * The returned {@link LoaderState} includes convenience booleans:
 * - `isIdle` - Initial state, never run
 * - `isLoading` - Currently executing
 * - `isSuccess` - Completed successfully
 * - `isError` - Completed with an error
 * - `isInitialLoading` - Loading AND never succeeded before
 *
 * @typeParam S - The state shape (inferred from schema).
 * @param action - The action creator or dispatched action to track.
 * @returns The {@link LoaderState} for the action.
 *
 * @see {@link useApi} for combining loader with trigger function.
 * @see {@link useQuery} for auto-triggering on mount.
 *
 * @example With action creator
 * ```tsx
 * import { useLoader } from 'starfx/react';
 *
 * function UserStatus() {
 *   const loader = useLoader(fetchUsers());
 *
 *   if (loader.isLoading) return <Spinner />;
 *   if (loader.isError) return <Error message={loader.message} />;
 *   return <div>Users loaded!</div>;
 * }
 * ```
 *
 * @example With dispatched action (tracks specific call)
 * ```tsx
 * function UserDetail({ id }: { id: string }) {
 *   const loader = useLoader(fetchUser({ id }));
 *   // Tracks this specific fetchUser call by its payload
 * }
 * ```
 */
export function useLoader<
  O extends WithLoadersMap = WithLoadersMap,
  A extends LoaderActionInput = LoaderActionInput,
>(action: A): LoaderState {
  const schema = useSchemaWithLoaders<O>();
  const id = getIdFromAction(action);
  return useSelector((s: SliceFromSchema<O>) =>
    schema.loaders.selectById(s, { id }),
  );
}

/**
 * Get loader state and a trigger function for an action.
 *
 * @remarks
 * Combines {@link useLoader} with a `trigger` function for dispatching the action.
 * Does NOT automatically fetch data - use `trigger()` to initiate the request.
 *
 * For automatic fetching on mount, use {@link useQuery} instead.
 *
 * @typeParam P - The payload type for the action.
 * @typeParam A - The action type.
 * @param action - The action creator or dispatched action.
 * @returns An object with loader state and `trigger` function.
 *
 * @see {@link useQuery} for auto-triggering on mount.
 * @see {@link useCache} for auto-triggering with cached data.
 * @see {@link useLoaderSuccess} for success callbacks.
 *
 * @example Manual trigger
 * ```tsx
 * import { useApi } from 'starfx/react';
 *
 * function CreateUserForm() {
 *   const { isLoading, trigger } = useApi(createUser);
 *
 *   const handleSubmit = (data: FormData) => {
 *     trigger({ name: data.get('name') });
 *   };
 *
 *   return (
 *     <form onSubmit={handleSubmit}>
 *       <input name="name" />
 *       <button disabled={isLoading}>
 *         {isLoading ? 'Creating...' : 'Create User'}
 *       </button>
 *     </form>
 *   );
 * }
 * ```
 *
 * @example Fetch on mount with useEffect
 * ```tsx
 * function UsersList() {
 *   const { isLoading, trigger } = useApi(fetchUsers);
 *
 *   useEffect(() => {
 *     trigger();
 *   }, []);
 *
 *   return isLoading ? <Spinner /> : <Users />;
 * }
 * ```
 */
export function useApi<
  O extends WithLoadersMap = WithLoadersMap,
  A extends ApiActionInput = ApiActionInput,
>(action: A): UseApiReturn<A> {
  const dispatch = useDispatch();
  const loader = useLoader<O>(action);
  const trigger = (p?: unknown) => {
    if (typeof action === "function") {
      dispatch((action as ActionFnWithPayload<unknown>)(p));
    } else {
      dispatch(action);
    }
  };
  return { ...loader, trigger, action } as UseApiReturn<A>;
}

/**
 * Auto-triggering version of {@link useApi}.
 *
 * @remarks
 * Automatically dispatches the action on mount and when the action's `key` changes.
 * This is useful for "fetch on render" patterns.
 *
 * The action is re-triggered when `action.payload.key` changes, which is a hash
 * of the action name and payload. This means changing the payload (e.g., a user ID)
 * will trigger a new fetch.
 *
 * @typeParam P - The payload type for the action.
 * @typeParam A - The action type.
 * @param action - The dispatched action to execute.
 * @returns An object with loader state and `trigger` function.
 *
 * @see {@link useApi} for manual triggering.
 * @see {@link useCache} for auto-triggering with cached data.
 *
 * @example Basic usage
 * ```tsx
 * import { useQuery } from 'starfx/react';
 *
 * function UsersList() {
 *   const { isLoading, isError, message } = useQuery(fetchUsers);
 *
 *   if (isLoading) return <Spinner />;
 *   if (isError) return <Error message={message} />;
 *   return <Users />;
 * }
 * ```
 *
 * @example With parameters (re-fetches on change)
 * ```tsx
 * function UserDetail({ userId }: { userId: string }) {
 *   // Re-fetches when userId changes
 *   const { isLoading } = useQuery(fetchUser({ id: userId }));
 *   // ...
 * }
 * ```
 */
export function useQuery<
  O extends WithLoadersMap = WithLoadersMap,
  A extends ThunkAction = ThunkAction,
>(action: A): UseApiAction<A> {
  const api = useApi<O, A>(action) as UseApiAction<A>;
  useEffect(() => {
    api.trigger();
  }, [action.payload.key]);
  return api;
}

/**
 * Auto-fetch with cached data selection.
 *
 * @remarks
 * Combines {@link useQuery} with automatic selection of cached response data.
 * The endpoint must use `api.cache()` middleware to populate the cache.
 *
 * This is the most convenient hook for "fetch and display" patterns where
 * you want the raw API response data.
 *
 * @typeParam P - The payload type for the action.
 * @typeParam ApiSuccess - The expected success response type.
 * @param action - The dispatched action with cache enabled.
 * @returns An object with loader state, `trigger` function, and `data`.
 *
 * @see {@link useQuery} for queries without cache selection.
 * @see {@link useApi} for manual triggering.
 *
 * @example Basic usage
 * ```tsx
 * import { useCache } from 'starfx/react';
 *
 * // Endpoint with caching enabled
 * const fetchUsers = api.get<never, User[]>('/users', api.cache());
 *
 * function UsersList() {
 *   const { isLoading, data } = useCache(fetchUsers());
 *
 *   if (isLoading && !data) return <Spinner />;
 *
 *   return (
 *     <ul>
 *       {data?.map(user => (
 *         <li key={user.id}>{user.name}</li>
 *       ))}
 *     </ul>
 *   );
 * }
 * ```
 *
 * @example With typed response
 * ```tsx
 * interface User {
 *   id: string;
 *   name: string;
 *   email: string;
 * }
 *
 * const fetchUser = api.get<{ id: string }, User>('/users/:id', api.cache());
 *
 * function UserProfile({ id }: { id: string }) {
 *   const { data, isError, message } = useCache(fetchUser({ id }));
 *   // data is typed as User | null
 * }
 * ```
 */
export function useCache<
  O extends WithCacheMap = WithCacheMap,
  P = unknown,
  ApiSuccess = unknown,
>(
  action: ThunkAction<P, ApiSuccess>,
): UseCacheResult<ApiSuccess, ThunkAction<P, ApiSuccess>> {
  const schema = useSchemaWithCache<O>();
  const id = action.payload.key;
  const data = useSelector((s: SliceFromSchema<O>) =>
    schema.cache.selectById(s, { id }),
  );
  const query = useQuery(action);
  return { ...query, data: (data as ApiSuccess | undefined) ?? null };
}

/**
 * Execute a callback when a loader transitions to success state.
 *
 * @remarks
 * Watches the loader's status and fires the callback when it changes from
 * any non-success state to "success". Useful for side effects like navigation,
 * showing toasts, or resetting forms after successful operations.
 *
 * @param cur - The loader state to watch (from {@link useLoader} or {@link useApi}).
 * @param success - Callback to execute on success transition.
 *
 * @example Navigate after form submission
 * ```tsx
 * import { useApi, useLoaderSuccess } from 'starfx/react';
 * import { useNavigate } from 'react-router-dom';
 *
 * function CreateUserForm() {
 *   const navigate = useNavigate();
 *   const { trigger, ...loader } = useApi(createUser);
 *
 *   useLoaderSuccess(loader, () => {
 *     // Navigate to user list after successful creation
 *     navigate('/users');
 *   });
 *
 *   const handleSubmit = (data: FormData) => {
 *     trigger({ name: data.get('name') });
 *   };
 *
 *   return <form onSubmit={handleSubmit}>...</form>;
 * }
 * ```
 *
 * @example Show success toast
 * ```tsx
 * function DeleteButton({ id }: { id: string }) {
 *   const { trigger, ...loader } = useApi(deleteUser);
 *
 *   useLoaderSuccess(loader, () => {
 *     toast.success('User deleted successfully');
 *   });
 *
 *   return <button onClick={() => trigger({ id })}>Delete</button>;
 * }
 * ```
 */
export function useLoaderSuccess(
  cur: Pick<LoaderState, "status">,
  success: () => void,
) {
  const prev = useRef(cur);
  useEffect(() => {
    if (prev.current.status !== "success" && cur.status === "success") {
      success();
    }
    prev.current = cur;
  }, [cur.status]);
}

interface PersistGateProps {
  children: React.ReactNode;
  loading?: ReactElement;
}

function Loading({ text }: { text: string }) {
  return h("div", null, text);
}

/**
 * Delay rendering until persistence rehydration completes.
 *
 * @remarks
 * When using state persistence, the store needs to be rehydrated from storage
 * before rendering the app. This component shows a loading state until the
 * persistence loader (identified by `PERSIST_LOADER_ID`) reaches success.
 *
 * If rehydration fails, the error message is displayed.
 *
 * @param props - Component props.
 * @param props.children - Elements to render after successful rehydration.
 * @param props.loading - Optional element to show while rehydrating (default: "Loading").
 *
 * @see {@link createPersistor} for setting up persistence.
 * @see {@link PERSIST_LOADER_ID} for the internal loader ID.
 *
 * @example Basic usage
 * ```tsx
 * import { PersistGate, Provider } from 'starfx/react';
 *
 * function App() {
 *   return (
 *     <Provider store={store} schema={schema}>
 *       <PersistGate loading={<SplashScreen />}>
 *         <Router>
 *           <Routes />
 *         </Router>
 *       </PersistGate>
 *     </Provider>
 *   );
 * }
 * ```
 *
 * @example Custom loading component
 * ```tsx
 * function CustomLoader() {
 *   return (
 *     <div className="splash">
 *       <Spinner />
 *       <p>Restoring your session...</p>
 *     </div>
 *   );
 * }
 *
 * <PersistGate loading={<CustomLoader />}>
 *   <App />
 * </PersistGate>
 * ```
 */
export function PersistGate({
  children,
  loading = h(Loading),
}: PersistGateProps) {
  const schema = useSchemaWithLoaders();
  const ldr = useSelector((s: SliceFromSchema<WithLoadersMap>) =>
    schema.loaders.selectById(s, {
      id: PERSIST_LOADER_ID,
    }),
  );

  if (ldr.status === "error") {
    return h("div", null, ldr.message);
  }

  if (ldr.status !== "success") {
    return loading;
  }

  return children;
}
