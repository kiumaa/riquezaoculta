import type { RecoveryStep } from "@/lib/recovery/schedule";

const OPT_OUT_FOOTER = "\n\nSe não quiseres mais mensagens, responde SAIR.";
const MAX_NAME_LENGTH = 30;
// Só letras, com hífen/apóstrofo internos. Nada de dígitos, ".", "/", ":", "@"…
const SAFE_NAME = /^[\p{L}][\p{L}'-]*$/u;

type Template = (name: string, link: string) => string;

// Sem nome de produto: o produto muda no projecto 2. Sem promessas de ganhos (Meta-safe).
// Cada variante tem versão sem nome, usada quando o nome não passa no filtro.
const TEMPLATES: Record<RecoveryStep, [Template, Template]> = {
  m10: [
    (n, l) =>
      `${n ? `Olá ${n}!` : "Olá!"} Vi que o teu pagamento ficou a meio. Se deu algum problema, é só tocar aqui para continuar de onde paraste: ${l}\nPodes pagar por Multicaixa Express ou referência (no ATM ou na app do banco).`,
    (n, l) =>
      `${n ? `${n}, a tua` : "A tua"} encomenda ainda está guardada. Para terminar o pagamento em 1 minuto: ${l}\nAlguma dúvida? Responde a esta mensagem.`
  ],
  h2: [
    (n, l) =>
      `${n ? `Olá ${n},` : "Olá,"} ainda queres o teu acesso ao guia? O link continua activo: ${l}\nTens garantia de 7 dias: se não gostares, devolvemos o valor.`,
    (n, l) => `${n ? `${n}, só` : "Só"} para lembrar: o teu pedido continua à espera. Terminas aqui: ${l}\nGarantia de 7 dias, sem risco.`
  ]
};

/**
 * Primeiro nome seguro para pôr numa mensagem enviada do número da empresa. O nome vem do
 * formulário (qualquer pessoa pode pôr um telefone alheio e um "nome" como "visita evil.co/x"),
 * por isso só passam letras, com hífen/apóstrofo internos, até 30 caracteres. Senão: "".
 */
export function safeFirstName(name: string): string {
  const token = name.normalize("NFC").trim().split(/\s+/)[0] ?? "";
  if (!SAFE_NAME.test(token)) return "";
  return token.slice(0, MAX_NAME_LENGTH);
}

/** Duas variantes por passo, escolhidas por `variant % 2`. Usa só o primeiro nome (filtrado). */
export function recoveryText(step: RecoveryStep, name: string, link: string, variant: number): string {
  const template = TEMPLATES[step][Math.abs(Math.trunc(variant)) % 2];
  return template(safeFirstName(name), link) + OPT_OUT_FOOTER;
}
