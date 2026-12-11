import { describe, expect, it } from "vitest";
import { pickVideoSource, progressMilestones, shouldShowCta } from "@/lib/vsl";

const s = { hd: "/vsl/vsl-720.mp4", sd: "/vsl/vsl-480.mp4" };

describe("pickVideoSource", () => {
  it("usa SD em 3g, 2g e slow-2g", () => {
    expect(pickVideoSource({ effectiveType: "3g" }, s)).toBe(s.sd);
    expect(pickVideoSource({ effectiveType: "2g" }, s)).toBe(s.sd);
    expect(pickVideoSource({ effectiveType: "slow-2g" }, s)).toBe(s.sd);
  });
  it("usa SD com saveData", () => {
    expect(pickVideoSource({ saveData: true, effectiveType: "4g" }, s)).toBe(s.sd);
  });
  it("usa HD em 4g e quando a API não existe (iOS Safari)", () => {
    expect(pickVideoSource({ effectiveType: "4g" }, s)).toBe(s.hd);
    expect(pickVideoSource(undefined, s)).toBe(s.hd);
    expect(pickVideoSource({}, s)).toBe(s.hd);
  });
});

describe("progressMilestones", () => {
  it("devolve os marcos atingidos", () => {
    expect(progressMilestones(61, 120, new Set())).toEqual(["vsl_25", "vsl_50"]);
  });
  it("ignora os já enviados", () => {
    expect(progressMilestones(61, 120, new Set(["vsl_25"]))).toEqual(["vsl_50"]);
  });
  it("completa perto do fim", () => {
    expect(progressMilestones(120, 120, new Set())).toEqual(["vsl_25", "vsl_50", "vsl_75", "vsl_complete"]);
  });
  it("duração inválida dá vazio", () => {
    expect(progressMilestones(10, 0, new Set())).toEqual([]);
    expect(progressMilestones(10, NaN, new Set())).toEqual([]);
    expect(progressMilestones(10, Infinity, new Set())).toEqual([]);
  });
});

describe("shouldShowCta", () => {
  it("aparece no segundo configurado", () => {
    expect(shouldShowCta(120, 120, 0)).toBe(true);
    expect(shouldShowCta(119, 120, 0)).toBe(false);
  });
  it("aparece após 8 s bloqueado", () => {
    expect(shouldShowCta(10, 120, 8000)).toBe(true);
    expect(shouldShowCta(10, 120, 7999)).toBe(false);
  });
});
