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
  | "preview_view"
  | "preview_open"
  | "offer_view"
  | "offer_click";

const VISITOR_KEY = "ro-visitor";
const PIXEL_VIEW_CONTENT: ReadonlySet<FunnelStepEvent> = new Set(["vsl_play", "result_view"]);

let memoryVisitorId: string | null = null;
const sentInMemory = new Set<FunnelStepEvent>();

/** Id aleatório: crypto.randomUUID quando existe e não lança; senão um id simples. */
export function makeId(): string {
  try {
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") return crypto.randomUUID();
  } catch {
    // cai para o id simples
  }
  return `v-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

/** Identificador anónimo e estável do visitante (só no cliente). */
export function getVisitorId(): string {
  if (memoryVisitorId) return memoryVisitorId;
  try {
    const existing = localStorage.getItem(VISITOR_KEY);
    if (existing) {
      memoryVisitorId = existing;
      return existing;
    }
    const id = makeId();
    localStorage.setItem(VISITOR_KEY, id);
    memoryVisitorId = id;
    return id;
  } catch {
    memoryVisitorId = memoryVisitorId ?? makeId();
    return memoryVisitorId;
  }
}

/** Regista uma etapa do funil, no máximo uma vez por sessão. */
export function trackFunnel(event: FunnelStepEvent): void {
  if (typeof window === "undefined") return;
  if (sentInMemory.has(event)) return;
  sentInMemory.add(event);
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
    try {
      trackEvent("ViewContent", { content_name: productNames(CURRENT_CATALOG).main });
    } catch {
      // o pixel nunca pode partir a página
    }
  }
}
