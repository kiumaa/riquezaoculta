import { formatPriceKz } from "@/lib/format";

/**
 * `{preço}` nas respostas rápidas é o preço de venda atual (admin). Um preço escrito à mão
 * antes do token existir ("2499 Kz é muito caro?") também passa a seguir o admin.
 */
export function withPrice(text: string, pricePromo?: number): string {
  if (!pricePromo) return text.replace("{preço}", "O preço");
  const price = formatPriceKz(pricePromo);
  return text.replace("{preço}", price).replace(/^\d[\d.\s]*\s?Kz(?= é muito caro\?)/, price);
}
