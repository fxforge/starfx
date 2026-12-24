import { createContext, createScope, ensure, useScope } from "effection";
import { takeLatest } from "../action.js";
import { setInspectorAttributes } from "../inspector.js";
import { createThunks } from "../query/thunk.js";
import { createSchema, slice } from "../store/index.js";
import { createStore } from "../store/store.js";
import { describe, expect, test } from "../test.js";

const InspectorPackageAttributes = createContext<{
  name: string;
  kind?: string;
}>("@effection/attributes");

describe("Inspector attributes", () => {
  test("uses the context name as a package-independent interop key", async () => {
    const [scope, destroy] = createScope();
    setInspectorAttributes(scope, { name: "StarFX Store", kind: "store" });
    try {
      const received = await scope.run(() =>
        InspectorPackageAttributes.expect(),
      );
      expect(received).toEqual({ name: "StarFX Store", kind: "store" });
    } finally {
      await destroy();
    }
  });

  test("allows applications to give the store scope a stable name", async () => {
    const [scope, destroy] = createScope();
    const store = createStore({
      scope,
      schema: createSchema({ value: slice.obj({ value: 1 })("value") }),
      inspector: { name: "Finatr Store", store: "finatr" },
    });
    let received:
      | { name: string; store?: string; storeId?: number }
      | undefined;

    await store.getScope().run(function* () {
      received = yield* InspectorPackageAttributes.expect();
    });
    await destroy();

    expect(received).toMatchObject({
      name: "Finatr Store",
      store: "finatr",
    });
    expect(received?.storeId).toEqual(expect.any(Number));
  });

  test.each([false, true])(
    "leaves caller attributes untouched during an inline thunk (own label: %s)",
    async (ownLabel) => {
      const [scope, destroy] = createScope();
      const thunks = createThunks();
      const load = thunks.create<string>("load");
      const actionType = String(load);
      const original = { name: "Caller", kind: "store-task", store: "finatr" };
      let during: unknown;
      let cleaned = false;
      thunks.use(function* () {
        during = yield* InspectorPackageAttributes.expect();
        yield* ensure(() => {
          cleaned = true;
        });
      });
      setInspectorAttributes(scope, original);

      try {
        await scope.run(function* () {
          const caller = yield* useScope();
          if (ownLabel)
            setInspectorAttributes(caller, { name: "Inline caller" });
          const before = yield* InspectorPackageAttributes.expect();
          yield* load.run({
            type: actionType,
            payload: {
              name: "load",
              key: "private-key",
              options: "private",
              _result: undefined,
            },
          });
          expect(during).toBe(before);
          expect(cleaned).toBe(false);
          expect(caller.hasOwn(InspectorPackageAttributes)).toBe(ownLabel);
          expect(yield* InspectorPackageAttributes.expect()).toBe(before);
        });
        expect(cleaned).toBe(true);
      } finally {
        await destroy();
      }
    },
  );

  test.each([undefined, takeLatest])(
    "labels the supervisor without labeling individual runs (%p)",
    async (supervisor) => {
      const [scope, destroy] = createScope();
      const store = createStore({
        scope,
        schema: createSchema(),
        inspector: { store: "finatr" },
      });
      const thunks = createThunks({ supervisor });
      const load = thunks.create<string>("load");
      let during: unknown;
      thunks.use(function* () {
        during = yield* InspectorPackageAttributes.expect();
      });

      try {
        store.run(thunks.register);
        store.dispatch(load("private"));
        expect(during).toMatchObject({
          name: "Thunk supervisor: load",
          kind: "thunk-supervisor",
          thunk: "load",
          actionType: String(load),
          strategy: supervisor?.name ?? "takeEvery",
          store: "finatr",
          storeId: expect.any(Number),
        });
        expect(during).not.toHaveProperty("runId");
      } finally {
        await destroy();
      }
    },
  );
});
