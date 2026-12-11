const MAX_NAME_LENGTH = 30;
// Só letras, com hífen/apóstrofo internos. Nada de dígitos, ".", "/", ":", "@"…
const SAFE_NAME = /^[\p{L}][\p{L}'-]*$/u;

/**
 * Primeiro nome seguro para pôr numa mensagem (WhatsApp/SMS) enviada pelo número da empresa.
 * O nome vem do formulário — qualquer pessoa pode pôr um telefone alheio e um "nome" como
 * "visita evil.co/x" — por isso só passam letras, com hífen/apóstrofo internos, até 30 caracteres.
 * Se não passar, devolve "" e o texto é escrito sem nome.
 */
export function safeFirstName(name: string): string {
  const token = name.normalize("NFC").trim().split(/\s+/)[0] ?? "";
  if (!SAFE_NAME.test(token)) return "";
  return token.slice(0, MAX_NAME_LENGTH);
}
