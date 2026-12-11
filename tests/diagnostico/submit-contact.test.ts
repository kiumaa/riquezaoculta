import { describe, expect, it, vi } from "vitest";
import { submitLeadThenQuiz } from "@/lib/diagnostico/submit-contact";

const lead = { name: "Ana", phone: "244923000000" };
const quiz = { phone: "244923000000", answers: {} };

function okFetch(log: string[], delays: Record<string, number> = {}) {
  return vi.fn((url: string, init?: RequestInit) => {
    log.push(`start:${url}`);
    return new Promise<Response>((resolve, reject) => {
      const t = setTimeout(() => {
        log.push(`end:${url}`);
        resolve(new Response("{}", { status: 200 }));
      }, delays[url] ?? 0);
      init?.signal?.addEventListener("abort", () => {
        clearTimeout(t);
        reject(new DOMException("aborted", "AbortError"));
      });
    });
  });
}

describe("submitLeadThenQuiz", () => {
  it("envia o lead primeiro e só depois o quiz", async () => {
    const log: string[] = [];
    const fetchImpl = okFetch(log, { "/api/leads": 20 });
    await submitLeadThenQuiz(lead, quiz, { fetchImpl, budgetMs: 1000 });
    expect(log).toEqual(["start:/api/leads", "end:/api/leads", "start:/api/quiz-submissions", "end:/api/quiz-submissions"]);
  });

  it("falha do quiz nunca rejeita (o funil segue)", async () => {
    const fetchImpl = vi.fn(async (url: string) => {
      if (url === "/api/quiz-submissions") throw new Error("rede");
      return new Response("{}");
    });
    await expect(submitLeadThenQuiz(lead, quiz, { fetchImpl, budgetMs: 1000 })).resolves.toBeUndefined();
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it("falha do lead não impede o envio do quiz nem rejeita", async () => {
    const fetchImpl = vi.fn(async (url: string) => {
      if (url === "/api/leads") throw new Error("rede");
      return new Response("{}");
    });
    await expect(submitLeadThenQuiz(lead, quiz, { fetchImpl, budgetMs: 1000 })).resolves.toBeUndefined();
    expect(fetchImpl.mock.calls.map(c => c[0])).toEqual(["/api/leads", "/api/quiz-submissions"]);
  });

  it("respeita o orçamento total: um lead lento não faz esperar mais do que budgetMs", async () => {
    const log: string[] = [];
    const fetchImpl = okFetch(log, { "/api/leads": 10_000, "/api/quiz-submissions": 10_000 });
    const t0 = Date.now();
    await submitLeadThenQuiz(lead, quiz, { fetchImpl, budgetMs: 80 });
    expect(Date.now() - t0).toBeLessThan(500);
  });
});
