import fs from "fs";
import os from "os";
import path from "path";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/db", () => ({ db: null }));

type Storage = typeof import("@/lib/storage");
let storage: Storage;
let tmp: string;
let file: string;

beforeAll(async () => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), "funnel-steps-"));
  fs.mkdirSync(path.join(tmp, "data"));
  file = path.join(tmp, "data", "runtime.json");
  vi.spyOn(process, "cwd").mockReturnValue(tmp);
  storage = await import("@/lib/storage");
});

afterEach(() => vi.useRealTimers());

afterAll(() => {
  vi.restoreAllMocks();
  fs.rmSync(tmp, { recursive: true, force: true });
});

let id = 0;
function ev(event: string, visitorId: string | null, createdAt: string) {
  return { id: ++id, reference: null, phone: null, event, meta: visitorId ? { visitorId } : null, createdAt };
}

describe("getFunnelStepCounts (fallback JSON)", () => {
  it("conta visitantes distintos por etapa, na ordem de FUNNEL_STEPS, com 0 nas etapas vazias", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-11T12:00:00Z"));
    fs.writeFileSync(file, JSON.stringify({
      leads: [],
      checkouts: [],
      funnelEvents: [
        ev("hook_view", "visitor-aaaa", "2026-12-10T10:00:00Z"),
        ev("hook_view", "visitor-aaaa", "2026-12-10T10:05:00Z"),
        ev("hook_view", "visitor-bbbb", "2026-12-10T11:00:00Z"),
        ev("hook_view", "visitor-cccc", "2026-12-11T09:00:00Z"),
        ev("vsl_play", "visitor-aaaa", "2026-12-10T10:01:00Z"),
        ev("hook_view", "visitor-old0", "2026-12-01T10:00:00Z"),
        ev("checkout_view", "visitor-aaaa", "2026-12-10T10:02:00Z"),
        ev("hook_view", null, "2026-12-10T10:03:00Z")
      ]
    }));

    const r7 = await storage.getFunnelStepCounts(7);
    expect(r7.map(r => r.event)).toEqual([...storage.FUNNEL_STEPS]);
    expect(r7.find(r => r.event === "hook_view")?.visitors).toBe(3);
    expect(r7.find(r => r.event === "vsl_play")?.visitors).toBe(1);
    expect(r7.find(r => r.event === "offer_click")?.visitors).toBe(0);

    const r30 = await storage.getFunnelStepCounts(30);
    expect(r30.find(r => r.event === "hook_view")?.visitors).toBe(4);
  });

  it("sem eventos devolve todas as etapas a 0", async () => {
    fs.writeFileSync(file, JSON.stringify({ leads: [], checkouts: [] }));
    const r = await storage.getFunnelStepCounts(7);
    expect(r).toHaveLength(storage.FUNNEL_STEPS.length);
    expect(r.every(x => x.visitors === 0)).toBe(true);
  });
});
