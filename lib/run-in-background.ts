import { after } from "next/server";
import { logError } from "@/lib/logger";

/**
 * Corre `task` depois da resposta, sem a função ser congelada (Vercel: `after` → waitUntil).
 * Fora de um pedido (cron chamado directamente, scripts, testes) `after` lança: corre já, sem esperar.
 */
export function runInBackground(scope: string, task: () => Promise<unknown>): void {
  const safe = () => Promise.resolve().then(task).catch(err => logError(scope, "Efeitos em segundo plano falharam", err));
  try {
    after(safe);
  } catch {
    void safe();
  }
}
