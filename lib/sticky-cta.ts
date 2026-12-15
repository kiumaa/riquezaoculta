/**
 * Botão fixo de compra do /resultado ("EU QUERO", vai ao checkout). Aparece depois de a pessoa ter passado
 * as páginas do livro (`previewSeen`) e enquanto nem a oferta nem o botão do topo estão à vista.
 * Antes da primeira medição (`undefined`) fica escondido.
 */
export function shouldShowStickyCta(visible: { offer?: boolean; heroCta?: boolean; previewSeen?: boolean }): boolean {
  if (visible.offer === undefined || visible.heroCta === undefined) return false;
  if (!visible.previewSeen) return false;
  return !visible.offer && !visible.heroCta;
}
