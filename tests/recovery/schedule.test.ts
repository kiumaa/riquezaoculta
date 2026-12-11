import { describe, expect, it } from "vitest";
import { isQuietHours, pickRecoveryStep } from "@/lib/recovery/schedule";

// Hora de Luanda (UTC+1, sem horário de verão).
const L = (day: string, hm: string) => new Date(`${day}T${hm}:00+01:00`);
const D1 = "2026-12-11";
const D2 = "2026-12-12";

describe("isQuietHours (Luanda, 23h00–07h00)", () => {
  it("limites", () => {
    expect(isQuietHours(L(D1, "22:59"))).toBe(false);
    expect(isQuietHours(L(D1, "23:00"))).toBe(true);
    expect(isQuietHours(L(D2, "03:00"))).toBe(true);
    expect(isQuietHours(L(D2, "06:59"))).toBe(true);
    expect(isQuietHours(L(D2, "07:00"))).toBe(false);
  });
});

describe("pickRecoveryStep", () => {
  const created = L(D1, "09:00");

  it("aos 12 min → m10", () => {
    expect(pickRecoveryStep({ createdAt: created, now: L(D1, "09:12") })).toBe("m10");
  });

  it("aos 8 min → null", () => {
    expect(pickRecoveryStep({ createdAt: created, now: L(D1, "09:08") })).toBeNull();
  });

  it("criado 22:50, agora 23:01 → null (silêncio)", () => {
    expect(pickRecoveryStep({ createdAt: L(D1, "22:50"), now: L(D1, "23:01") })).toBeNull();
  });

  it("mesmo checkout às 07:01 do dia seguinte → m10", () => {
    expect(pickRecoveryStep({ createdAt: L(D1, "22:50"), now: L(D2, "07:01") })).toBe("m10");
  });

  it("m10 às 07:01: às 07:30 → null, às 08:35 → h2", () => {
    const c = { createdAt: L(D1, "22:50"), sentM10At: L(D2, "07:01") };
    expect(pickRecoveryStep({ ...c, now: L(D2, "07:30") })).toBeNull();
    expect(pickRecoveryStep({ ...c, now: L(D2, "08:35") })).toBe("h2");
  });

  it("criado há 25 h → null", () => {
    const now = L(D2, "10:00");
    const createdAt = new Date(now.getTime() - 25 * 3_600_000);
    expect(pickRecoveryStep({ createdAt, now })).toBeNull();
    expect(pickRecoveryStep({ createdAt, now, sentM10At: new Date(now.getTime() - 20 * 3_600_000) })).toBeNull();
  });

  it("m10 só até às 12 h", () => {
    expect(pickRecoveryStep({ createdAt: created, now: L(D1, "20:59") })).toBe("m10");
    expect(pickRecoveryStep({ createdAt: created, now: L(D1, "21:00") })).toBeNull();
  });

  it("h2 exige m10 enviada e nunca repete", () => {
    expect(pickRecoveryStep({ createdAt: created, now: L(D1, "11:30") })).toBe("m10");
    const sent = { createdAt: created, sentM10At: L(D1, "09:10") };
    expect(pickRecoveryStep({ ...sent, now: L(D1, "10:59") })).toBeNull(); // < 120 min
    expect(pickRecoveryStep({ ...sent, now: L(D1, "11:00") })).toBe("h2");
    expect(pickRecoveryStep({ ...sent, sentH2At: L(D1, "11:00"), now: L(D1, "12:00") })).toBeNull();
  });

  it("h2 nunca nas horas de silêncio", () => {
    const sent = { createdAt: L(D1, "20:00"), sentM10At: L(D1, "20:10") };
    expect(pickRecoveryStep({ ...sent, now: L(D1, "23:30") })).toBeNull();
    expect(pickRecoveryStep({ ...sent, now: L(D2, "07:00") })).toBe("h2");
  });
});
