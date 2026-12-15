/**
 * Caixa de consentimento para mensagens no WhatsApp (texto pedido pela Central de WhatsApp).
 * Desmarcada por defeito; o texto exacto fica gravado com a data no checkout.
 */
export const WHATSAPP_CONSENT_TEXT =
  "Aceito receber mensagens no WhatsApp sobre a minha inscrição e compras. Posso parar quando quiser.";

export type WhatsappConsent = { aceitou: true; em: string; texto: string };
