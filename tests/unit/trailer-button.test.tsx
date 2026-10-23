// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";
import { TrailerButton } from "@/components/movies/trailer-button";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

afterEach(() => {
  document.body.innerHTML = "";
});

async function mount() {
  const container = document.createElement("div");
  document.body.append(container);
  await act(async () =>
    createRoot(container).render(<TrailerButton trailerKey="zSWdZVtXT7E" title="Interstellar" />),
  );
  return container;
}
const trigger = (container: HTMLElement) =>
  [...container.querySelectorAll("button")].find((b) =>
    b.textContent?.includes("Guarda il trailer"),
  ) as HTMLButtonElement;

describe("TrailerButton", () => {
  it("requests nothing from YouTube until the button is pressed", async () => {
    await mount();
    expect(document.querySelector("iframe")).toBeNull();
    expect(document.body.innerHTML).not.toContain("youtube");
  });

  it("opens a dialog with the cookie-less player, titled, and a way out to YouTube", async () => {
    const container = await mount();
    await act(async () => trigger(container).click());

    const dialog = document.querySelector('[role="dialog"]');
    expect(dialog).not.toBeNull();
    expect(dialog?.textContent).toContain("Trailer di Interstellar");
    const frame = document.querySelector("iframe") as HTMLIFrameElement;
    expect(frame.src).toBe(
      "https://www.youtube-nocookie.com/embed/zSWdZVtXT7E?autoplay=1&rel=0&playsinline=1",
    );
    expect(frame.title).toBe("Trailer di Interstellar");
    expect(frame.getAttribute("allow")).toContain("fullscreen");
    const link = dialog?.querySelector("a") as HTMLAnchorElement;
    expect(link.href).toBe("https://www.youtube.com/watch?v=zSWdZVtXT7E");
    expect(link.rel).toBe("noopener noreferrer");
    expect(link.target).toBe("_blank");
  });

  it("removes the player when the dialog is closed, which stops the video", async () => {
    const container = await mount();
    await act(async () => trigger(container).click());
    const close = [...document.querySelectorAll("button")].find((b) =>
      b.textContent?.includes("Chiudi"),
    ) as HTMLButtonElement;
    expect(close).toBeDefined();
    await act(async () => close.click());
    await act(async () => new Promise((resolve) => setTimeout(resolve, 300)));
    expect(document.querySelector("iframe")).toBeNull();
  });
});
