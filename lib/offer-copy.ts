/**
 * Ajustes de texto da oferta, aplicados também a textos antigos gravados no admin.
 */

/** Tira o "Riqueza Oculta:" do início da promessa quando o nome do produto já está logo acima. */
export function promiseWithoutName(text: string): string {
  const rest = text.replace(/^\s*Riqueza Oculta\s*:\s*/i, "");
  if (rest === text) return text;
  return rest.charAt(0).toUpperCase() + rest.slice(1);
}

/** Nomes antigos das partes ("Parte 1 — Descobrir…") passam para os nomes do livro. */
export function normalizePartName(text: string): string {
  const t = text.replace(/^(\s*Parte\s+\d)\s*[—–-]\s*/i, "$1: ");
  return t.replace(/^Parte 1: Descobrir para onde o dinheiro foge\s*$/i, "Parte 1: Ver para onde o dinheiro foge");
}
