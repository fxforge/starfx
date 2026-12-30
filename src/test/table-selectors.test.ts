import { expectTypeOf } from "vitest";
import { createTableSelectors } from "../store/index.js";
import { expect, test } from "../test.js";

type Snapshot = {
  plan: { rows: Readonly<Record<string, number>> };
  count: number;
};
const selectRows = (snapshot: Snapshot) => snapshot.plan.rows;

test("table read helpers work on a nested snapshot and reuse derived results", () => {
  const selectors = createTableSelectors(selectRows);
  const snapshot: Snapshot = { plan: { rows: { present: 0 } }, count: 0 };
  const ids = ["present", "missing", "constructor"];
  const list = selectors.selectTableAsList(snapshot);
  expect(list).toEqual([0]);
  expect(selectors.selectByIds(snapshot, { ids })).toEqual([0]);
  expect(selectors.selectById(snapshot, { id: "constructor" })).toBeUndefined();
  expect(selectors.selectTableAsList({ ...snapshot, count: 1 })).toBe(list);
  expectTypeOf(selectors.selectById).returns.toEqualTypeOf<
    number | undefined
  >();

  const withFallback = createTableSelectors(selectRows, { empty: () => -1 });
  expect(withFallback.selectById(snapshot, { id: "present" })).toBe(0);
  expect(withFallback.selectById(snapshot, { id: "missing" })).toBe(-1);
  expectTypeOf(withFallback.selectById).returns.toEqualTypeOf<number>();
});
