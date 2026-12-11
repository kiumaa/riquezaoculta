// Copy da VARIANTE B (agressiva, Meta-safe) por superfície do funil.
// A variante A é a copy atual (admin/defaults). Cada objeto é um override parcial:
// o componente faz { ...content, ...AB_COPY.x } quando a variante é "B".
//
// Princípio: persuasão afiada (dor, identidade, urgência, objeções, prova) SEM
// promessas de rendimento. Urgência sobre preço/vagas/acesso, nunca sobre ganho.

export const AB_COPY = {
  provas: {
    headline: "Vê quem já parou de adiar — e o que mudou em 48 horas",
    subtitle:
      "Conversas reais de quem comprou o Guia e aplicou. O próximo print aqui podes ser tu."
  },
  // Nome do produto, bump e 1.º benefício vêm de `produto` (lib/catalog checkoutCopy), nunca daqui.
  checkout: {
    benefit_2: "Pagamento seguro por Multicaixa (Express ou Referência)",
    benefit_3: "7 dias de garantia — ou devolvemos tudo",
    countdown_text: "O preço promocional segura por:",
    order_bump_label: "Só aqui, só agora"
  }
};
