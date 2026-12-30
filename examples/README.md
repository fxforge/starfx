# starfx examples

`pnpm dev` builds `starfx` before starting the selected example:

| Example | Command |
| --- | --- |
| [Basic React](./basic) | `pnpm dev basic-react` |
| [Vite + React](./vite-react) | `pnpm dev vite-react` |
| [Parcel + React](./parcel-react) | `pnpm dev parcel-react` |
| [Yjs](./yjs) | `pnpm dev yjs-example` |
| [Loro](./loro) | `pnpm dev loro-example` |
| [Automerge](./automerge) | `pnpm dev automerge-example` |
| [Patchwork](./patchwork) | `pnpm dev patchwork` |

Restart the example command after editing `starfx` source to rebuild the library. To build one example for production, run `pnpm --filter vite-react... build` with the example's workspace name.

Use `pnpm test` at the root to run both the library and
[React Testing Library](./tests-rtl) suites, or `pnpm verify` to also run lint, TypeScript checks, and example builds.

The root Biome config covers the examples. Run `pnpm lint` or `pnpm fmt` from the root.
