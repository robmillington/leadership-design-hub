import { describe, expect, it } from "vitest";
import { shouldRunFluid, trailDissipation, velocityDissipation } from "./fluidConfig";

describe("trailDissipation", () => {
  it("leaves a trail essentially gone once fadeSeconds has passed", () => {
    expect(trailDissipation(0, 0.8)).toBeCloseTo(1);
    expect(trailDissipation(0.8, 0.8)).toBeLessThan(0.05);
    expect(trailDissipation(1, 0.8)).toBeLessThan(0.02);
  });

  it("lets velocity settle inside about a second as well", () => {
    expect(velocityDissipation(0.8, 0.8)).toBeLessThan(0.12);
    expect(velocityDissipation(1.15, 0.8)).toBeLessThan(0.04);
  });
});

describe("shouldRunFluid", () => {
  it("stays off for reduced motion, coarse pointers and narrow viewports", () => {
    expect(shouldRunFluid({ reducedMotion: false, finePointer: true, viewportWidth: 1280 })).toBe(
      true
    );
    expect(shouldRunFluid({ reducedMotion: true, finePointer: true, viewportWidth: 1280 })).toBe(
      false
    );
    expect(shouldRunFluid({ reducedMotion: false, finePointer: false, viewportWidth: 1280 })).toBe(
      false
    );
    expect(shouldRunFluid({ reducedMotion: false, finePointer: true, viewportWidth: 390 })).toBe(
      false
    );
  });
});
