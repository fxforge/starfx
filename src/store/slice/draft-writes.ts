// Built-in draft writes carry their destination, unlike raw draft callbacks.
export const draftSliceKey = Symbol("starfx:draft-slice-key");
export const draftAction = Symbol("starfx:draft-action");
declare const draftSliceShape: unique symbol;

type KeyedWrite<Key extends string, Args extends unknown[]> = {
  (...args: Args): void;
  readonly [draftSliceKey]: Key;
  readonly [draftSliceShape]?: (args: Args) => Args;
};

export type KeyedActions<Actions, Key extends string> = {
  [P in keyof Actions]: Actions[P] extends (
    ...args: infer Payload
  ) => (...args: infer Args) => void
    ? (...args: Payload) => KeyedWrite<Key, Args>
    : Actions[P];
};

// Keep the payload and draft argument types of each write factory intact.
export function keyDraftAction<Key extends string>(key: Key) {
  return <Payload extends unknown[], Args extends unknown[]>(
    action: (...payload: Payload) => (...args: Args) => void,
  ): ((...payload: Payload) => KeyedWrite<Key, Args>) =>
    Object.assign(
      (...payload: Payload) =>
        Object.assign(action(...payload), { [draftSliceKey]: key }),
      { [draftAction]: true },
    );
}

/** Instantiates a built-in slice factory's write keys at schema registration. */
export type BindDraftSlice<Slice, Key extends string> = {
  [P in keyof Slice]: Slice[P] extends (...args: infer Payload) => infer Write
    ? Write extends KeyedWrite<infer Name, infer Args>
      ? string extends Name
        ? (...args: Payload) => KeyedWrite<Key, Args>
        : Slice[P]
      : Slice[P]
    : Slice[P];
};
