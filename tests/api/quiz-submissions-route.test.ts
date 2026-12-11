import { beforeEach, describe, expect, it, vi } from "vitest";

const getLeadIdByPhone = vi.fn();
const insertQuizSubmission = vi.fn();
const updateLeadQuizProfile = vi.fn();

vi.mock("@/lib/storage", () => ({
  getLeadIdByPhone: (...a: unknown[]) => getLeadIdByPhone(...a),
  insertQuizSubmission: (...a: unknown[]) => insertQuizSubmission(...a),
  updateLeadQuizProfile: (...a: unknown[]) => updateLeadQuizProfile(...a)
}));

import { POST } from "@/app/api/quiz-submissions/route";

let ipSeq = 0;
const req = (body: unknown, ip = `10.1.0.${++ipSeq}`) =>
  new Request("http://localhost/api/quiz-submissions", { method: "POST", headers: { "x-forwarded-for": ip }, body: JSON.stringify(body) });

const valid = {
  phone: "244900000000",
  answers: { salario: "salario-compro" },
  scores: { impulsivo: 60, generoso: 40 },
  profile: "impulsivo"
};

beforeEach(() => {
  vi.clearAllMocks();
  getLeadIdByPhone.mockResolvedValue("lead-1");
  insertQuizSubmission.mockResolvedValue(undefined);
  updateLeadQuizProfile.mockResolvedValue(undefined);
});

describe("/api/quiz-submissions", () => {
  it("400 sem profile", async () => {
    const semProfile: Record<string, unknown> = { ...valid };
    delete semProfile.profile;
    const res = await POST(req(semProfile));
    expect(res.status).toBe(400);
    expect(insertQuizSubmission).not.toHaveBeenCalled();
  });

  it("400 com profile acima de 50 caracteres ou scores não numéricos", async () => {
    expect((await POST(req({ ...valid, profile: "x".repeat(51) }))).status).toBe(400);
    expect((await POST(req({ ...valid, scores: { impulsivo: "alto" } }))).status).toBe(400);
  });

  it("400 com mais de 20 chaves, valor longo ou telefone inválido", async () => {
    const many = Object.fromEntries(Array.from({ length: 21 }, (_, i) => [`k${i}`, "a"]));
    expect((await POST(req({ ...valid, answers: many }))).status).toBe(400);
    expect((await POST(req({ ...valid, answers: { salario: "x".repeat(51) } }))).status).toBe(400);
    expect((await POST(req({ ...valid, scores: { a: 101 } }))).status).toBe(400);
    expect((await POST(req({ ...valid, phone: "123" }))).status).toBe(400);
    expect(insertQuizSubmission).not.toHaveBeenCalled();
  });

  it("normaliza o telefone antes de gravar", async () => {
    await POST(req({ ...valid, phone: "900 000 000" }));
    expect(insertQuizSubmission).toHaveBeenCalledWith(expect.objectContaining({ phone: "244900000000" }));
  });

  it("429 depois de 20 pedidos por minuto do mesmo IP", async () => {
    const statuses: number[] = [];
    for (let i = 0; i < 21; i++) statuses.push((await POST(req(valid, "10.9.9.9"))).status);
    expect(statuses.slice(0, 20).every(s => s === 200)).toBe(true);
    expect(statuses[20]).toBe(429);
  });

  it("400 com JSON inválido", async () => {
    const res = await POST(new Request("http://localhost/api/quiz-submissions", { method: "POST", body: "{" }));
    expect(res.status).toBe(400);
  });

  it("grava a fuga e as percentagens", async () => {
    const res = await POST(req(valid));
    expect(res.status).toBe(200);
    expect(insertQuizSubmission).toHaveBeenCalledWith(
      expect.objectContaining({ leadId: "lead-1", phone: valid.phone, profile: "impulsivo", scores: valid.scores, answers: valid.answers })
    );
    expect(updateLeadQuizProfile).toHaveBeenCalledWith("lead-1", "impulsivo");
  });
});
