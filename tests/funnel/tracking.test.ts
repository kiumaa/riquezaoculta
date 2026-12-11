import { beforeEach, describe, expect, it, vi } from "vitest";

const trackEvent = vi.fn();
vi.mock("@/lib/pixel", () => ({ trackEvent: (...a: unknown[]) => trackEvent(...a) }));

function memStorage() {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => (m.has(k) ? m.get(k)! : null),
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k)
  };
}

const fetchMock = vi.fn();

beforeEach(() => {
  vi.clearAllMocks();
  vi.resetModules();
  fetchMock.mockResolvedValue({ ok: true });
  Object.assign(globalThis, {
    localStorage: memStorage(),
    sessionStorage: memStorage(),
    fetch: fetchMock,
    window: globalThis
  });
});

describe("getVisitorId", () => {
  it("cria um id e reutiliza-o", async () => {
    const { getVisitorId } = await import("@/lib/funnel-tracking");
    const a = getVisitorId();
    expect(a).toMatch(/^[a-z0-9-]{8,64}$/);
    expect(getVisitorId()).toBe(a);
    expect(localStorage.getItem("ro-visitor")).toBe(a);
  });
});

describe("trackFunnel", () => {
  it("só envia uma vez por sessão", async () => {
    const { trackFunnel } = await import("@/lib/funnel-tracking");
    trackFunnel("hook_view");
    trackFunnel("hook_view");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("/api/funnel-event");
    expect(init.method).toBe("POST");
    expect(init.keepalive).toBe(true);
    const body = JSON.parse(init.body);
    expect(body.event).toBe("hook_view");
    expect(body.visitorId).toMatch(/^[a-z0-9-]{8,64}$/);
    expect(sessionStorage.getItem("ro-ev-hook_view")).toBe("1");
  });

  it("eventos diferentes enviam separadamente", async () => {
    const { trackFunnel } = await import("@/lib/funnel-tracking");
    trackFunnel("hook_view");
    trackFunnel("vsl_25");
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("espelha vsl_play e result_view no pixel como ViewContent", async () => {
    const { trackFunnel } = await import("@/lib/funnel-tracking");
    trackFunnel("vsl_play");
    trackFunnel("result_view");
    expect(trackEvent).toHaveBeenCalledTimes(2);
    expect(trackEvent).toHaveBeenCalledWith("ViewContent", { content_name: "Riqueza Oculta: o método" });
  });

  it("não espelha lead_submit nem outros eventos", async () => {
    const { trackFunnel } = await import("@/lib/funnel-tracking");
    trackFunnel("lead_submit");
    trackFunnel("hook_view");
    expect(trackEvent).not.toHaveBeenCalled();
  });

  it("não rebenta se o fetch falhar", async () => {
    fetchMock.mockRejectedValue(new Error("rede"));
    const { trackFunnel } = await import("@/lib/funnel-tracking");
    expect(() => trackFunnel("quiz_start")).not.toThrow();
  });
});
