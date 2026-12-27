import { createContext, type Scope } from "effection";

export type InspectorAttributes = {
  name: string;
} & Record<string, string | number | boolean>;

export const InspectorAttributesContext = createContext<InspectorAttributes>(
  "@effection/attributes",
  { name: "anonymous" },
);
const defaultAttributes: InspectorAttributes = { name: "anonymous" };

export function setInspectorAttributes(
  scope: Scope,
  attributes: Partial<InspectorAttributes>,
): void {
  const current = scope.get(InspectorAttributesContext);
  scope.set(InspectorAttributesContext, {
    ...(current ?? defaultAttributes),
    ...attributes,
  });
}
