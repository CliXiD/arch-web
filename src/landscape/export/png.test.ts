import { describe, expect, it } from "vitest";

import { PNG_MAX_SIDE, pngScale } from "./png";

describe("pngScale", () => {
  it.each([
    [800, 600, 1],
    [8192, 8192, 1],
    [16384, 4096, 0.5],
    [4096, 32768, 0.25],
    [100000, 100, 0.08192],
  ])("scales %i × %i by %f", (width, height, scale) => {
    expect(pngScale(width, height)).toBeCloseTo(scale);
  });

  it("never yields a side over the maximum, nor scales up", () => {
    for (const [w, h] of [
      [10, 10],
      [9000, 50],
      [50, 12345],
      [40000, 30000],
    ] as const) {
      const scale = pngScale(w, h);
      expect(scale).toBeLessThanOrEqual(1);
      expect(Math.floor(w * scale)).toBeLessThanOrEqual(PNG_MAX_SIDE);
      expect(Math.floor(h * scale)).toBeLessThanOrEqual(PNG_MAX_SIDE);
    }
  });
});
