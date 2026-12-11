type FetchLike = (url: string, init?: RequestInit) => Promise<Response>;

const DEFAULT_BUDGET_MS = 5000;

async function postJson(fetchImpl: FetchLike, url: string, body: unknown, timeoutMs: number): Promise<void> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), Math.max(0, timeoutMs));
  try {
    await fetchImpl(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: controller.signal
    });
  } catch {
    // Falhas de rede e pedidos lentos nunca bloqueiam o funil.
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Envia o lead e SÓ DEPOIS o diagnóstico (o /api/quiz-submissions associa-se ao lead já gravado).
 * Os dois pedidos partilham um orçamento total (5 s por omissão); nunca rejeita, para a navegação
 * seguir sempre. Se o lead gastar o orçamento todo, o quiz parte na mesma (keepalive) sem esperar.
 */
export async function submitLeadThenQuiz(
  lead: unknown,
  quiz: unknown,
  opts: { fetchImpl?: FetchLike; budgetMs?: number } = {}
): Promise<void> {
  const fetchImpl: FetchLike = opts.fetchImpl ?? ((url, init) => fetch(url, init));
  const deadline = Date.now() + (opts.budgetMs ?? DEFAULT_BUDGET_MS);

  await postJson(fetchImpl, "/api/leads", lead, deadline - Date.now());

  const remaining = deadline - Date.now();
  if (remaining > 0) {
    await postJson(fetchImpl, "/api/quiz-submissions", quiz, remaining);
    return;
  }
  try {
    void fetchImpl("/api/quiz-submissions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(quiz),
      keepalive: true
    }).catch(() => {});
  } catch {
    // ignora
  }
}
