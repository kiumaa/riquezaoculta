/**
 * Tira emojis e marcas tipográficas que viram emoji (▶ ✓ ✔ ✅) de um texto editável no admin.
 * Os ícones vêm agora de SVG; o texto guardado com o glifo antigo continua a ficar limpo.
 */
const EMOJI = /[\p{Extended_Pictographic}\u{1F1E6}-\u{1F1FF}\u{FE0F}\u{200D}\u{20E3}\u{2713}\u{2714}\u{25B6}]/gu;

export function stripEmoji(text: string): string {
  return text.replace(EMOJI, "").replace(/[ \t]{2,}/g, " ").replace(/[ \t]+\n/g, "\n").trim();
}
