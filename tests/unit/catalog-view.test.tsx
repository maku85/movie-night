// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { CATALOG_VIEW_KEY, CatalogViewToggle } from "@/components/movies/catalog-view";
import { CatalogViewScope } from "@/components/movies/catalog-view-scope";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe("CatalogViewScope", () => {
  it("is sent as a grid and carries the script that restores a saved list", () => {
    const out = renderToStaticMarkup(
      <CatalogViewScope>
        <p>risultati</p>
      </CatalogViewScope>,
    );
    expect(out).toContain('id="catalog-scope"');
    expect(out).toContain('data-catalog-view="grid"');
    expect(out).toContain("group/catalog");
    expect(out).toContain(CATALOG_VIEW_KEY);
    expect(out.indexOf("<script")).toBeLessThan(out.indexOf("risultati"));
  });

  it("the script turns the scope into a list only when a list is saved", () => {
    const run = (saved: string | null) => {
      localStorage.clear();
      if (saved) localStorage.setItem(CATALOG_VIEW_KEY, saved);
      document.body.innerHTML = renderToStaticMarkup(<CatalogViewScope>x</CatalogViewScope>);
      const script = document.querySelector("script") as HTMLScriptElement;
      // jsdom does not run scripts it parses from a string: run the source with currentScript.
      new Function("document", script.textContent ?? "").call(
        null,
        Object.create(document, { currentScript: { value: script } }),
      );
      return document.getElementById("catalog-scope")?.getAttribute("data-catalog-view");
    };
    expect(run("list")).toBe("list");
    expect(run("grid")).toBe("grid");
    expect(run(null)).toBe("grid");
  });
});

describe("CatalogViewToggle", () => {
  let container: HTMLDivElement;

  beforeEach(() => {
    localStorage.clear();
    document.body.innerHTML =
      '<div id="catalog-scope" data-catalog-view="grid"></div><div id="root"></div>';
    container = document.getElementById("root") as HTMLDivElement;
  });
  afterEach(() => {
    localStorage.clear();
  });

  const mount = async () => {
    const root = createRoot(container);
    await act(async () => root.render(<CatalogViewToggle />));
    return root;
  };
  const button = (name: string) =>
    [...container.querySelectorAll("button")].find(
      (b) => b.textContent === name,
    ) as HTMLButtonElement;
  const scope = () => document.getElementById("catalog-scope")?.getAttribute("data-catalog-view");

  it("offers two labelled buttons, the grid pressed by default", async () => {
    await mount();
    expect(container.querySelector("legend")?.textContent).toBe("Visualizzazione");
    expect(button("Griglia").getAttribute("aria-pressed")).toBe("true");
    expect(button("Elenco").getAttribute("aria-pressed")).toBe("false");
  });

  it("switches the page and remembers the choice", async () => {
    await mount();
    await act(async () => button("Elenco").click());
    expect(scope()).toBe("list");
    expect(localStorage.getItem(CATALOG_VIEW_KEY)).toBe("list");
    expect(button("Elenco").getAttribute("aria-pressed")).toBe("true");

    await act(async () => button("Griglia").click());
    expect(scope()).toBe("grid");
    expect(localStorage.getItem(CATALOG_VIEW_KEY)).toBe("grid");
  });

  it("applies a saved list when it appears on a page reached without a reload", async () => {
    localStorage.setItem(CATALOG_VIEW_KEY, "list");
    await mount();
    expect(scope()).toBe("list");
    expect(button("Elenco").getAttribute("aria-pressed")).toBe("true");
  });
});
