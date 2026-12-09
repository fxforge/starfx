import { createApi, createSchema, type IdProp, mdw, slice } from "starfx";
import { createTypedHooks } from "starfx/react";

interface User {
  id: IdProp;
  name: string;
}

export const schema = createSchema({
  users: slice.table<User>({ empty: { id: "", name: "" } }),
  cache: slice.table(),
  loaders: slice.loaders(),
});

export const api = createApi();
api.use(mdw.api({ schema }));
api.use(api.routes());
api.use(mdw.fetch({ baseUrl: "https://jsonplaceholder.typicode.com" }));

export const fetchUsers = api.get<never, User[]>(
  "/users",
  function* (ctx, next) {
    yield* next();

    if (!ctx.json.ok) {
      return;
    }

    const users = ctx.json.value.reduce<Record<IdProp, User>>((acc, user) => {
      acc[user.id] = user;
      return acc;
    }, {});

    yield* schema.update(schema.users.add(users));
  },
);

export const { useSelector } = createTypedHooks(schema);
