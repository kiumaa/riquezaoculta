/**
 * Lê o `ref` de afiliado do URL, ignorando os `ref` que são referências de checkout.
 * Em /acesso e /checkout/* o `?ref=` é a referência da compra (ex.: ROV2-…), não um afiliado,
 * e não pode reescrever o cookie do afiliado. Referências com o prefixo de checkout também
 * são ignoradas em qualquer página.
 */
const CHECKOUT_REF = /^ROV2-/i;

export function affiliateRefFromUrl(pathname: string | null | undefined, ref: string | null | undefined): string | null {
  const value = ref?.trim();
  if (!value) return null;
  const path = pathname ?? "";
  if (path === "/acesso" || path.startsWith("/acesso/")) return null;
  if (path === "/checkout" || path.startsWith("/checkout/")) return null;
  if (CHECKOUT_REF.test(value)) return null;
  return value;
}
