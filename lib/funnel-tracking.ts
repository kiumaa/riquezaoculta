import { CURRENT_CATALOG, productNames } from "@/lib/catalog";
import { trackEvent } from "@/lib/pixel";

export type FunnelStepEvent =
  | "hook_view"
  | "vsl_play"
  | "vsl_25"
  | "vsl_50"
  | "vsl_75"
  | "vsl_complete"
  | "vsl_cta_click"
  | "quiz_start"
  | "quiz_complete"
  | "lead_submit"
  | "result_view"
  | "offer_click";

const VISITOR_KEY = "ro-visitor";
const PIXEL_VIEW_CONTENT: ReadonlySet<FunnelStepEvent> = new Set(["vsl_play", "result_view"]);

/** Identificador anónimo e estável do visitante (só no cliente). */
export function getVisitorId(): string {
  try {
    const existing = localStorage.getItem(VISITOR_KEY);
    if (existing) return existing;
    const id = crypto.randomUUID();
    localStorage.setItem(VISITOR_KEY, id);
    return id;
  } catch {
    return crypto.randomUUID();
  }
}

/** Regista uma etapa do funil, no máximo uma vez por sessão. */
export function trackFunnel(event: FunnelStepEvent): void {
  if (typeof window === "undefined") return;
  const key = `ro-ev-${event}`;
  try {
    if (sessionStorage.getItem(key)) return;
    sessionStorage.setItem(key, "1");
  } catch {
    // sem sessionStorage: envia na mesma
  }

  try {
    void fetch("/api/funnel-event", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ event, visitorId: getVisitorId() }),
      keepalive: true
    }).catch(() => undefined);
  } catch {
    // a medição nunca pode partir a página
  }

  if (PIXEL_VIEW_CONTENT.has(event)) {
    trackEvent("ViewContent", { content_name: productNames(CURRENT_CATALOG).main });
  }
}
