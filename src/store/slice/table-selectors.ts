import { createSelector } from "reselect";
import type { IdProp } from "../../types.js";

type Table<Row> = Readonly<Record<IdProp, Row>>;
type ById = { id: IdProp };
type ByIds = { ids: readonly IdProp[] };
type Empty<Row> = Row | (() => Row);

export interface TableReadSelectors<Snapshot, Row, Found = Row | undefined> {
  findById: (table: Table<Row>, props: ById) => Row | undefined;
  findByIds: (table: Table<Row>, props: ByIds) => Row[];
  tableAsList: (table: Table<Row>) => Row[];
  selectTable: (snapshot: Snapshot) => Table<Row>;
  selectById: (snapshot: Snapshot, props: ById) => Found;
  selectByIds: (snapshot: Snapshot, props: ByIds) => readonly Row[];
  selectTableAsList: (snapshot: Snapshot) => readonly Row[];
}

/** Build pure, memoized table selectors for any immutable read snapshot. */
export function createTableSelectors<Snapshot, Row>(
  selectTable: (snapshot: Snapshot) => Table<Row>,
  options: { empty: Empty<NoInfer<Row>> },
): TableReadSelectors<Snapshot, Row, Row>;
export function createTableSelectors<Snapshot, Row>(
  selectTable: (snapshot: Snapshot) => Table<Row>,
  options?: { empty?: Empty<NoInfer<Row>> },
): TableReadSelectors<Snapshot, Row>;
export function createTableSelectors<Snapshot, Row>(
  selectTable: (snapshot: Snapshot) => Table<Row>,
  { empty }: { empty?: Empty<NoInfer<Row>> } = {},
): TableReadSelectors<Snapshot, Row> {
  const findById = (table: Table<Row>, { id }: ById) =>
    // biome-ignore lint/suspicious/noPrototypeBuiltins: Object.hasOwn requires ES2022.
    Object.prototype.hasOwnProperty.call(table, id) ? table[id] : undefined;
  const findByIds = (table: Table<Row>, { ids }: ByIds) =>
    ids.flatMap((id) => {
      const row = findById(table, { id });
      return row === undefined ? [] : [row];
    });
  const tableAsList = (table: Table<Row>) => Object.values(table);

  return {
    findById,
    findByIds,
    tableAsList,
    selectTable,
    selectById(snapshot, props) {
      const row = findById(selectTable(snapshot), props);
      if (row !== undefined) return row;
      return isFactory(empty) ? empty() : empty;
    },
    ...memoizeTableSelectors(selectTable, findByIds, tableAsList),
  };
}

export function memoizeTableSelectors<Snapshot, Row>(
  selectTable: (snapshot: Snapshot) => Table<Row>,
  findByIds: TableReadSelectors<Snapshot, Row>["findByIds"],
  tableAsList: TableReadSelectors<Snapshot, Row>["tableAsList"],
) {
  return {
    selectByIds: createSelector(
      selectTable,
      (_: Snapshot, props: ByIds) => props.ids,
      (table, ids) => findByIds(table, { ids }),
    ),
    selectTableAsList: createSelector(selectTable, tableAsList),
  };
}

function isFactory<Row>(value: Empty<Row> | undefined): value is () => Row {
  return typeof value === "function";
}
