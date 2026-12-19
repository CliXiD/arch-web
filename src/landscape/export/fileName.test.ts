import { describe, expect, it } from "vitest";

import { exportFileName } from "./fileName";

describe("exportFileName", () => {
  // 2026-12-19 20:30 UTC is already 2026-12-20 in Bangkok.
  const at = new Date("2026-12-19T20:30:00Z");

  it("names the file after the environment and the local date", () => {
    expect(exportFileName("dev", "svg", at, "UTC")).toBe("architecture-dev-2026-12-19.svg");
    expect(exportFileName("dev", "drawio", at, "Asia/Bangkok")).toBe("architecture-dev-2026-12-20.drawio");
  });

  it("replaces characters outside A-Z, a-z, 0-9, dot, underscore and dash", () => {
    expect(exportFileName("../prod eu/1:ä", "mmd", at, "UTC")).toBe("architecture-..-prod-eu-1---2026-12-19.mmd");
  });
});
