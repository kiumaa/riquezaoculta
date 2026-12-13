import { z } from "zod";

/**
 * Identificadores da Meta (_fbp/_fbc) vindos do browser. Só servem para atribuir anúncios:
 * se vierem inválidos ou compridos demais são ignorados, nunca fazem recusar um lead ou um pagamento.
 */
export const metaIdSchema = z.string().max(1000).optional().catch(undefined);
