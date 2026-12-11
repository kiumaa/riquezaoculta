/**
 * O CTA fixo do /resultado só aparece quando nenhum CTA está à vista:
 * nem a secção da oferta (com o seu botão), nem o botão do topo.
 * Antes da primeira medição (`undefined`) fica escondido.
 */
export function shouldShowStickyCta(visible: { offer?: boolean; heroCta?: boolean }): boolean {
  if (visible.offer === undefined || visible.heroCta === undefined) return false;
  return !visible.offer && !visible.heroCta;
}
