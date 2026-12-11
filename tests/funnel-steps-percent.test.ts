import { describe, expect, it } from "vitest";
import { stepPercent } from "@/lib/funnel-steps";

describe("stepPercent", () => {
  it("anterior a 0 dá —", () => {
    expect(stepPercent(0, 0)).toBe("—");
    expect(stepPercent(5, 0)).toBe("—");
  });
  it("arredonda", () => {
    expect(stepPercent(1, 3)).toBe("33%");
    expect(stepPercent(2, 3)).toBe("67%");
  });
  it("pode passar de 100%", () => {
    expect(stepPercent(3, 2)).toBe("150%");
  });
});
