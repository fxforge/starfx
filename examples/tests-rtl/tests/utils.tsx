import { type RenderOptions, render } from "@testing-library/react";
import type React from "react";
import type { ReactElement } from "react";
import { Provider } from "starfx/react";
import { schema } from "../src/api";
import { setupStore } from "../src/store";

const AllTheProviders = ({ children }: { children: React.ReactNode }) => {
  const store = setupStore({});
  return (
    <Provider schema={schema} store={store}>
      {children}
    </Provider>
  );
};

const customRender = (
  ui: ReactElement,
  options?: Omit<RenderOptions, "wrapper">,
) => render(ui, { wrapper: AllTheProviders, ...options });

// re-export everything
export * from "@testing-library/react";

// override render method
export { customRender as render };
