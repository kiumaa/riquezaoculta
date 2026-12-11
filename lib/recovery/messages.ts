import type { RecoveryStep } from "@/lib/recovery/schedule";

const OPT_OUT_FOOTER = "\n\nSe não quiseres mais mensagens, responde SAIR.";

// Sem nome de produto: o produto muda no projecto 2. Sem promessas de ganhos (Meta-safe).
const TEMPLATES: Record<RecoveryStep, [(n: string, l: string) => string, (n: string, l: string) => string]> = {
  m10: [
    (n, l) =>
      `Olá ${n}! Vi que o teu pagamento ficou a meio. Se deu algum problema, é só tocar aqui para continuar de onde paraste: ${l}\nPodes pagar por Multicaixa Express ou referência (no ATM ou na app do banco).`,
    (n, l) => `${n}, a tua encomenda ainda está guardada. Para terminar o pagamento em 1 minuto: ${l}\nAlguma dúvida? Responde a esta mensagem.`
  ],
  h2: [
    (n, l) =>
      `Olá ${n}, ainda queres o teu acesso ao guia? O link continua activo: ${l}\nTens garantia de 7 dias: se não gostares, devolvemos o valor.`,
    (n, l) => `${n}, só para lembrar: o teu pedido continua à espera. Terminas aqui: ${l}\nGarantia de 7 dias, sem risco.`
  ]
};

export function firstName(name: string): string {
  return name.trim().split(/\s+/)[0] ?? "";
}

/** Duas variantes por passo, escolhidas por `variant % 2`. Usa só o primeiro nome. */
export function recoveryText(step: RecoveryStep, name: string, link: string, variant: number): string {
  const template = TEMPLATES[step][Math.abs(Math.trunc(variant)) % 2];
  return template(firstName(name), link) + OPT_OUT_FOOTER;
}
