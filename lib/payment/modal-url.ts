import { isProd } from "@/lib/env";

/**
 * Hosts que podem ir para o <iframe> do modal (e ser devolvidos ao browser). Só https, sem porta nem
 * credenciais. Fora de produção também o simulador local `/checkout/simulado`.
 */
const ALLOWED_HOSTS = new Set(["pay.kbagency.me", "pay.wiza.ao"]);
const SIMULATED_PATH = "/checkout/simulado";

export function isAllowedModalUrl(url: string): boolean {
  if (typeof url !== "string" || !url) return false;

  if (url.startsWith("/") && !url.startsWith("//")) {
    if (isProd) return false;
    try {
      return new URL(url, "http://app.invalid").pathname === SIMULATED_PATH;
    } catch {
      return false;
    }
  }

  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return false;
  }
  return (
    parsed.protocol === "https:" &&
    ALLOWED_HOSTS.has(parsed.hostname) &&
    parsed.port === "" &&
    parsed.username === "" &&
    parsed.password === ""
  );
}
