import { describe, expect, it } from "vitest";
import { isRevealTarget, planReveal, type TextMotionTuning } from "./textMotion";
import { TEXT_MOTION } from "./PageTransition";

const tuning: TextMotionTuning = {
  duration: 0.68,
  stagger: 0.04,
  maxDelay: 0.18,
  distance: 14,
  blur: 6,
  exitDuration: 0.34,
  exitDistance: 12,
};

describe("planReveal", () => {
  it("lets headings start before body copy", () => {
    const plan = planReveal(2, 3, tuning);
    expect(plan.headingDelays[0]).toBe(0);
    expect(plan.bodyDelays[0]).toBeGreaterThan(plan.headingDelays[0]);
    expect(plan.bodyDelays[0]).toBeGreaterThanOrEqual(plan.headingDelays[1]);
  });

  it("never starts a line after maxDelay", () => {
    const plan = planReveal(8, 40, tuning);
    for (const delay of [...plan.headingDelays, ...plan.bodyDelays]) {
      expect(delay).toBeLessThanOrEqual(tuning.maxDelay);
    }
  });

  it("returns empty lists when a page has no matching text", () => {
    expect(planReveal(0, 0, tuning)).toEqual({ headingDelays: [], bodyDelays: [] });
  });

  it("still staggers body copy when there is no heading", () => {
    const plan = planReveal(0, 3, tuning);
    expect(plan.bodyDelays).toEqual([0, 0.04, 0.08]);
  });
});

describe("TEXT_MOTION", () => {
  it("stays inside the timing window for an entrance and an exit", () => {
    const totalIn = TEXT_MOTION.duration + TEXT_MOTION.maxDelay;
    expect(totalIn).toBeGreaterThanOrEqual(0.6);
    expect(totalIn).toBeLessThanOrEqual(0.9);
    expect(TEXT_MOTION.exitDuration).toBeGreaterThanOrEqual(0.3);
    expect(TEXT_MOTION.exitDuration).toBeLessThanOrEqual(0.4);
    expect(TEXT_MOTION.distance).toBeGreaterThan(0);
    expect(TEXT_MOTION.stagger).toBeGreaterThan(0);
  });
});

describe("isRevealTarget", () => {
  it("skips nested blocks and anything marked data-no-reveal", () => {
    const root = document.createElement("div");
    root.innerHTML = `
      <h1>Title</h1>
      <li><p>Nested</p></li>
      <div data-no-reveal><h2>Skip</h2></div>
      <p> </p>
    `;
    const title = root.querySelector("h1") as HTMLElement;
    const nested = root.querySelector("li p") as HTMLElement;
    const item = root.querySelector("li") as HTMLElement;
    const skipped = root.querySelector("[data-no-reveal] h2") as HTMLElement;
    const empty = root.querySelectorAll("p")[1] as HTMLElement;

    expect(isRevealTarget(title)).toBe(true);
    expect(isRevealTarget(item)).toBe(true);
    expect(isRevealTarget(nested)).toBe(false);
    expect(isRevealTarget(skipped)).toBe(false);
    expect(isRevealTarget(empty)).toBe(false);
  });
});
