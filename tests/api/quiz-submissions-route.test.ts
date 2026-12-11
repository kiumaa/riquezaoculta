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

const req = (body: unknown) =>
  new Request("http://localhost/api/quiz-submissions", { method: "POST", body: JSON.stringify(body) });

const valid = {
  phone: "+244900000000",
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
