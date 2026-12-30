import { render, screen } from "@testing-library/react";
import {
  createSchema,
  createScope,
  createStore,
  PERSIST_LOADER_ID,
} from "starfx";
import { Provider, useSelector } from "starfx/react";
import { expect, test } from "vitest";
import { fetchUsers } from "../src/api";

test("application selectors can explicitly read the default registry snapshot", async () => {
  const [scope, destroy] = createScope();
  const schema = createSchema();
  const store = createStore({
    scope,
    schema: { default: schema, other: createSchema() },
  });
  const action = fetchUsers();
  const id = action.payload.key;
  function Status() {
    const value = useSelector((root: ReturnType<typeof store.getState>) => {
      const loader = schema.loaders.selectById(root.default, { id });
      const cached = schema.cache.selectById(root.default, { id });
      const persistence = schema.loaders.selectById(root.default, {
        id: PERSIST_LOADER_ID,
      });
      return `${loader.status} ${String(cached)} ${persistence.status}`;
    });
    return <span>{value}</span>;
  }
  try {
    await store.run(() =>
      schema.update([
        schema.loaders.success({ id: PERSIST_LOADER_ID }),
        schema.loaders.success({ id }),
        schema.cache.add({ [id]: "cached" }),
      ]),
    );
    render(
      <Provider store={store}>
        <Status />
      </Provider>,
    );
    expect(screen.getByText("success cached success")).toBeInTheDocument();
  } finally {
    await destroy();
  }
});
