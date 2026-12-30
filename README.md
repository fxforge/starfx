![starfx](./docs/static/logo.svg)

# starfx

A micro-mvc framework for react apps.

If we think in terms of MVC, if `react` is the **View**, then `starfx` is the
**Model** and **Controller**.

[Get started](https://starfx.bower.sh)

Features:

- A powerful middleware system to fetch API data
- An immutable and reactive data store
- A task tree side-effect system for handling complex business logic using
  structured concurrency
- React integration

```tsx
import { createApi, createSchema, createStore, mdw, timer } from "starfx";
import { Provider, useCache } from "starfx/react";

const [schema, initialState] = createSchema();
const store = createStore({ initialState });

const api = createApi();
// mdw = middleware
api.use(mdw.api({ schema }));
api.use(api.routes());
api.use(mdw.fetch({ baseUrl: "https://api.github.com" }));

const fetchRepo = api.get(
  "/repos/neurosnap/starfx",
  { supervisor: timer() },
  api.cache()
);

store.run(api.register);

function App() {
  return (
    <Provider schema={schema} store={store}>
      <Example />
    </Provider>
  );
}

function Example() {
  const { isInitialLoading, isError, message, data } = useCache(fetchRepo());

  if (isInitialLoading) return "Loading ...";

  if (isError) return `An error has occurred: ${message}`;

  return (
    <div>
      <h1>{data.name}</h1>
      <p>{data.description}</p>
      <strong>👀 {data.subscribers_count}</strong>{" "}
      <strong>✨ {data.stargazers_count}</strong>{" "}
      <strong>🍴 {data.forks_count}</strong>
    </div>
  );
}
```

## Development

See `devEngines` for expected toolchain information. From the repository root:

```sh
pnpm install --frozen-lockfile
pnpm verify
```

`pnpm test` runs the library and example test suites. It builds
`starfx` for the example tests, but skips lint and demo builds. Use
`pnpm test:run` to run the library suite. `pnpm verify` runs the same checks as
CI in one local command.

The build checks that `src/query/api-types.ts` matches the generated version without
rewriting it. Run `pnpm template` to regenerate and format the file after
changing `api-type-template.mts`, then commit both files.

The public API snapshots track runtime exports and generated declarations for every
package export. They run with the Vitest suite. Run `pnpm api:check` to rebuild and
check them, or `pnpm api:update` after an intentional API change to regenerate the
snapshots in `src/test/__snapshots__/tsnapi`.
For an intentional breaking change, use `TSNAPI_ALLOW_BREAKING=1 pnpm api:update`.
