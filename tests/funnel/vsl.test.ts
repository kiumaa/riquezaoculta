import { describe, expect, it } from "vitest";
import { advanceWatched, effectiveCtaSecond, endedMilestones, pickVideoSource, progressMilestones, seekRevertTarget, shouldShowCta } from "@/lib/vsl";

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

describe("advanceWatched", () => {
  it("soma passos normais", () => {
    expect(advanceWatched(10, 10, 10.25)).toEqual({ watched: 10.25, lastT: 10.25 });
  });
  it("ignora saltos para a frente e retrocessos, mas atualiza lastT", () => {
    expect(advanceWatched(10, 10, 60)).toEqual({ watched: 10, lastT: 60 });
    expect(advanceWatched(10, 60, 5)).toEqual({ watched: 10, lastT: 5 });
  });
});

describe("effectiveCtaSecond", () => {
  it("limita ao fim do vídeo", () => {
    expect(effectiveCtaSecond(120, 30)).toBe(29);
    expect(effectiveCtaSecond(10, 30)).toBe(10);
  });
  it("sem duração conhecida mantém o valor", () => {
    expect(effectiveCtaSecond(120, NaN)).toBe(120);
    expect(effectiveCtaSecond(120, 0)).toBe(120);
  });
});

describe("endedMilestones", () => {
  it("saltar para o fim (pouco tempo visto) não envia vsl_50 nem os outros", () => {
    expect(endedMilestones(10, 120, new Set())).toEqual([]);
  });
  it("visto até metade e saltou para o fim → só 25 e 50", () => {
    expect(endedMilestones(60, 120, new Set())).toEqual(["vsl_25", "vsl_50"]);
  });
  it("visto inteiro → envia o que falta, incluindo complete", () => {
    expect(endedMilestones(119, 120, new Set(["vsl_25", "vsl_50"]))).toEqual(["vsl_75", "vsl_complete"]);
  });
  it("duração desconhecida → nada", () => {
    expect(endedMilestones(60, NaN, new Set())).toEqual([]);
  });
});

describe("seekRevertTarget", () => {
  it("deixa passar a reprodução normal", () => {
    expect(seekRevertTarget(10, 10.4)).toBeNull();
    expect(seekRevertTarget(10, 11.5)).toBeNull();
  });
  it("devolve o ponto anterior quando se salta para a frente", () => {
    expect(seekRevertTarget(10, 60)).toBe(10);
  });
  it("devolve o ponto anterior quando se recua", () => {
    expect(seekRevertTarget(30, 5)).toBe(30);
  });
});
