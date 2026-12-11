import { productNames } from "@/lib/catalog";

/**
 * Os textos antigos dizem "do teu Guia 1M…", "ao Guia 1M…": o artigo é do "Guia".
 * O nome v2 ("Riqueza Oculta: O Método") pede outra preposição, por isso a frase escolhe-se
 * pelo nome: `legacy` para o nome v1 (texto de sempre, byte a byte), `current` para os outros.
 */
export function pickPhrase(productName: string, legacy: string, current: string): string {
  return productName === productNames("v1").main ? legacy : current;
}

/** Dentro de uma frase que já tem ":" — "Riqueza Oculta: O Metodo" → "Riqueza Oculta (O Metodo)". */
export function colonSafe(productName: string): string {
  return productName.replace(/^([^:]+): (.+)$/, "$1 ($2)");
}
