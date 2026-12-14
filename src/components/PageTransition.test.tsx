import { render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PageTransition } from "./PageTransition";

const originalMatchMedia = window.matchMedia;

const rect = {
  x: 0,
  y: 0,
  top: 12,
  left: 0,
  right: 240,
  bottom: 48,
  width: 240,
  height: 36,
  toJSON() {
    return {};
  },
} as DOMRect;

describe("PageTransition", () => {
  beforeEach(() => {
    vi.spyOn(window, "scrollTo").mockImplementation(() => {});
  });

  afterEach(() => {
    window.matchMedia = originalMatchMedia;
    vi.restoreAllMocks();
  });

  it("reveals headings before body copy and leaves the text in the document", () => {
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue(rect);

    const { container, getByRole } = render(
      <PageTransition>
        <main>
          <h1>I lead product design teams</h1>
          <p>A quieter line of body copy sits underneath.</p>
        </main>
      </PageTransition>
    );

    const heading = getByRole("heading", { level: 1 });
    const copy = container.querySelector("p") as HTMLElement;

    expect(heading).toHaveTextContent("I lead product design teams");
    expect(heading.classList.contains("text-reveal-heading")).toBe(true);
    expect(copy.classList.contains("text-reveal-body")).toBe(true);
    expect(heading.getAttribute("aria-hidden")).toBeNull();

    const headingDelay = Number.parseFloat(heading.style.getPropertyValue("--reveal-delay"));
    const copyDelay = Number.parseFloat(copy.style.getPropertyValue("--reveal-delay"));
    expect(headingDelay).toBeLessThan(copyDelay);
  });

  it("does not animate when reduced motion is requested", () => {
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue(rect);
    window.matchMedia = vi.fn().mockImplementation((query: string) => ({
      matches: query.includes("prefers-reduced-motion"),
      media: query,
      onchange: null,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => false,
    }));

    const { container } = render(
      <PageTransition>
        <main>
          <h1>Still</h1>
          <p>No motion.</p>
        </main>
      </PageTransition>
    );

    expect(container.querySelector(".text-reveal")).toBeNull();
    expect(container.querySelector("h1")).toHaveTextContent("Still");
  });
});
