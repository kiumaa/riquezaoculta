import { revalidatePath } from "next/cache";
import { logError } from "@/lib/logger";

/**
 * Renova já todas as páginas do funil em cache (ISR) depois de o admin gravar preços,
 * textos ou o link do grupo. Sem isto, as páginas com `revalidate` mostravam o valor
 * antigo até 5 minutos.
 */
export function revalidateFunnel(): void {
  try {
    revalidatePath("/", "layout");
  } catch (err) {
    // Fora de um pedido do Next (testes, scripts) não há cache a renovar.
    logError("Revalidate", "Falha ao renovar as páginas do funil", err);
  }
}
