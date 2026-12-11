import { beforeEach, describe, expect, it, vi } from "vitest";

type Ev = { id: number; event: string; phone: string | null; reference: string | null; meta?: unknown; createdAt: string };
let events: Ev[] = [];
let clock = Date.parse("2026-12-11T20:00:00Z");

const findLatestPaidCheckoutByPhone = vi.fn();
const sendAccessCode = vi.fn();

vi.mock("@/lib/storage", () => ({
  findLatestPaidCheckoutByPhone,
  insertFunnelEventStrict: vi.fn(async (e: { event: string; phone?: string; reference?: string; meta?: unknown }) => {
    events.push({ id: events.length + 1, event: e.event, phone: e.phone ?? null, reference: e.reference ?? null, meta: e.meta, createdAt: new Date(clock).toISOString() });
  }),
  listFunnelEvents: vi.fn(async (q: { event: string; phone?: string; since: Date; limit?: number }) =>
    events
      .filter(e => e.event === q.event && (!q.phone || e.phone === q.phone) && Date.parse(e.createdAt) >= q.since.getTime())
      .reverse()
      .slice(0, q.limit ?? 50)
  )
}));
vi.mock("@/lib/communication-service", () => ({ sendAccessCode }));
vi.mock("@/lib/recovery/jwt-secret", () => ({ getTokenSecret: () => new TextEncoder().encode("segredo-de-teste") }));

const { registerCodeRequest, deliverAccessCode, verifyAccessCode, generateCode } = await import("@/lib/access-recovery");

/** O que a rota faz: regista o pedido e, se aceite, envia (depois de responder). */
async function requestAccessCode(phone: string, now: number, makeCode?: () => string) {
  const r = await registerCodeRequest(phone, now);
  return r === "accepted" ? deliverAccessCode(phone, now, makeCode) : r;
}

const PHONE = "923 000 000";
const checkout = { reference: "ROV2-ABC", name: "Ana", phone: "244923000000" };

describe("código de acesso", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    events = [];
    clock = Date.parse("2026-12-11T20:00:00Z");
    sendAccessCode.mockResolvedValue(true);
    findLatestPaidCheckoutByPhone.mockResolvedValue(checkout);
  });

  it("gera sempre 6 dígitos", () => {
    for (let i = 0; i < 50; i++) expect(generateCode()).toMatch(/^\d{6}$/);
  });

  it("envia o código ao número da compra e guarda só o HMAC", async () => {
    expect(await requestAccessCode(PHONE, clock, () => "123456")).toBe("sent");
    expect(sendAccessCode).toHaveBeenCalledWith("244923000000", "123456", expect.objectContaining({ reference: "ROV2-ABC" }));
    const sent = events.find(e => e.event === "access_code_sent")!;
    expect(JSON.stringify(sent.meta)).not.toContain("123456");
  });

  it("código certo devolve a referência; usado uma vez, deixa de valer", async () => {
    await requestAccessCode(PHONE, clock, () => "123456");
    expect(await verifyAccessCode(PHONE, "123 456", clock)).toEqual({ status: "ok", reference: "ROV2-ABC" });
    clock += 1000;
    expect(await verifyAccessCode(PHONE, "123456", clock)).toEqual({ status: "expired" });
  });

  it("número sem compra não envia nada", async () => {
    findLatestPaidCheckoutByPhone.mockResolvedValue(null);
    expect(await requestAccessCode("923000001", clock)).toBe("not_found");
    expect(sendAccessCode).not.toHaveBeenCalled();
  });

  it("bloqueia o código ao fim de 5 tentativas erradas", async () => {
    await requestAccessCode(PHONE, clock, () => "123456");
    for (let left = 4; left >= 0; left--) {
      expect(await verifyAccessCode(PHONE, "000000", clock)).toEqual({ status: "wrong", attemptsLeft: left });
    }
    expect(await verifyAccessCode(PHONE, "123456", clock)).toEqual({ status: "locked" });
  });

  it("código expira ao fim de 10 minutos", async () => {
    await requestAccessCode(PHONE, clock, () => "123456");
    clock += 10 * 60_000 + 1;
    expect(await verifyAccessCode(PHONE, "123456", clock)).toEqual({ status: "expired" });
  });

  it("tentativas em simultâneo não passam das 5", async () => {
    await requestAccessCode(PHONE, clock, () => "123456");
    const results = await Promise.all(Array.from({ length: 10 }, () => verifyAccessCode(PHONE, "000000", clock)));
    // Cada tentativa regista-se antes de contar: nunca mais de 5 chegam a comparar o código.
    expect(results.filter(r => r.status === "wrong").length).toBeLessThanOrEqual(5);
    expect(results.every(r => r.status === "wrong" || r.status === "locked")).toBe(true);
    expect(await verifyAccessCode(PHONE, "123456", clock)).toEqual({ status: "locked" });
  });

  it("o registo do pedido não depende de haver compra", async () => {
    findLatestPaidCheckoutByPhone.mockResolvedValue(null);
    expect(await registerCodeRequest("923000001", clock)).toBe("accepted");
    expect(findLatestPaidCheckoutByPhone).not.toHaveBeenCalled();
  });

  it("o teto do site conta só códigos enviados", async () => {
    findLatestPaidCheckoutByPhone.mockResolvedValue(null);
    for (let i = 0; i < 300; i++) await requestAccessCode(`92${String(1000000 + i).slice(-7)}`, clock);
    findLatestPaidCheckoutByPhone.mockResolvedValue(checkout);
    expect(await requestAccessCode(PHONE, clock, () => "123456")).toBe("sent");
  });

  it("no máximo 5 pedidos por número por hora, haja ou não compra", async () => {
    findLatestPaidCheckoutByPhone.mockResolvedValue(null);
    for (let i = 0; i < 5; i++) expect(await requestAccessCode(PHONE, clock)).toBe("not_found");
    expect(await requestAccessCode(PHONE, clock)).toBe("rate_limited");
    clock += 60 * 60_000 + 1;
    expect(await requestAccessCode(PHONE, clock)).toBe("not_found");
  });

  it("código de outro número não serve", async () => {
    await requestAccessCode(PHONE, clock, () => "123456");
    expect(await verifyAccessCode("923999999", "123456", clock)).toEqual({ status: "expired" });
  });
});
