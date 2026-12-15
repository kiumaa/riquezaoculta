import type { FugaId } from "@/lib/diagnostico/types";

/**
 * Amostras reais do "Riqueza Oculta: O Método" mostradas no /resultado, antes da oferta.
 * As imagens saem dos PDFs entregues ao comprador (`npm run metodo:amostras`, scripts/metodo/amostras.mjs)
 * e ficam em public/images/metodo/. Mudar o livro obriga a gerar as imagens de novo.
 *
 * Só se diz o que está nas páginas: sem números de resultado, sem promessas além da promessa aprovada.
 */

export type Amostra = {
  /** Nome do ficheiro em public/images/metodo/, sem extensão. */
  id: string;
  src: string;
  legenda: string;
  alt: string;
  /** Página cortada de propósito: a legenda já o diz, o componente não acrescenta nada. */
  cortada?: boolean;
};

/** Dimensões de todas as amostras (3:4), usadas pelo next/image. */
export const AMOSTRA_W = 900;
export const AMOSTRA_H = 1200;

const FUGAS_CONHECIDAS = ["generoso", "impulsivo", "adiador", "invisivel"] as const;
type FugaConhecida = (typeof FUGAS_CONHECIDAS)[number];

const NOME: Record<FugaConhecida, string> = {
  generoso: "Generoso",
  impulsivo: "Impulsivo",
  adiador: "Adiador",
  invisivel: "Invisível"
};

function amostra(id: string, legenda: string, alt: string, cortada = false): Amostra {
  return { id, src: `/images/metodo/${id}.webp`, legenda, alt, ...(cortada ? { cortada } : {}) };
}

function isConhecida(id: FugaId): id is FugaConhecida {
  return (FUGAS_CONHECIDAS as readonly string[]).includes(id);
}

/**
 * Seis amostras pela ordem em que aparecem, a começar pela fuga da pessoa.
 * Uma fuga desconhecida cai no Invisível (a mais comum no diagnóstico), para a secção nunca ficar vazia.
 */
export function amostrasPara(fugaId: FugaId): Amostra[] {
  const fuga: FugaConhecida = isConhecida(fugaId) ? fugaId : "invisivel";
  const nome = NOME[fuga];
  const regra =
    fuga === "adiador"
      ? amostra(
          "livro-regra-adiador",
          "A regra do Adiador: o plano de 15 minutos (continua no livro)",
          "Página do livro com o início do plano de 15 minutos para o dia do salário.",
          true
        )
      : amostra(
          `livro-regra-${fuga}`,
          `A regra que fecha a fuga do ${nome} (continua no livro)`,
          `Página do livro com o início da regra do ${nome}.`,
          true
        );
  const segundaFicha =
    fuga === "adiador"
      ? amostra("ficha-plano-15", "Ficha 6: o plano de 15 minutos", "Ficha para imprimir com os passos do plano de 15 minutos e as contas fixas.")
      : amostra("ficha-regras", "Ficha 5: as minhas regras", "Ficha para imprimir onde escreves o valor que te pagas primeiro e a tua regra.");

  return [
    amostra(
      `livro-custo-${fuga}`,
      `O custo escondido do ${nome}, num exemplo em Kz`,
      `Página do livro com um exemplo calculado em Kz do custo da fuga do ${nome}.`
    ),
    regra,
    amostra("livro-dia-1", "Dia 1: a tarefa, o porquê e quando está feita", "Página do Dia 1 do livro: escrever tudo o que sai, com a tarefa e o porquê."),
    amostra("livro-mapa-joana", "O mapa do salário, num exemplo feito", "Página do livro com o mapa do salário da Joana, linha a linha, em Kz e em percentagem."),
    amostra("ficha-mapa-salario", "Ficha 3: o mapa do teu salário", "Ficha para imprimir com a tabela do mapa do salário."),
    segundaFicha
  ];
}

/** Lista de todos os ficheiros usados (para os testes confirmarem que existem). */
export function todasAsAmostras(): string[] {
  const ids = new Set<string>();
  for (const f of FUGAS_CONHECIDAS) for (const a of amostrasPara(f)) ids.add(a.id);
  return [...ids];
}

// ── Secção "Como funciona" ──────────────────────────────────────────────────

export const METODO_PARTES = [
  { parte: 1, nome: "Ver", dias: "Dias 1 a 7", texto: "Registas tudo o que sai e montas o mapa do teu salário em Kz." },
  { parte: 2, nome: "Prender", dias: "Dias 8 a 21", texto: "Pagas-te primeiro e aplicas a regra que fecha a tua fuga." },
  { parte: 3, nome: "Multiplicar", dias: "Dias 22 a 30", texto: "Começas a tua reserva e conheces o depósito a prazo e os títulos do Tesouro." }
] as const;

/** O que tens ao fim dos 30 dias (página 3 do livro). */
export const METODO_RESULTADOS = [
  "Um mapa do teu salário em Kz",
  "A tua fuga principal fechada, com uma regra simples",
  "Um valor fixo que te pagas primeiro, no dia do salário",
  "Um fundo de emergência começado"
] as const;

export const METODO_PERGUNTAS = [
  {
    pergunta: "E se ganho pouco?",
    resposta:
      "O método trabalha com o salário que tens hoje. Começas por te pagar 5% e só sobes quando ficar fácil. Os exemplos do livro são de salários entre 150.000 e 220.000 Kz."
  },
  {
    pergunta: "E se falhar um dia?",
    resposta: "Fazes a tarefa no dia seguinte e continuas. O livro tem um dia só para isso, o Dia 18."
  },
  {
    pergunta: "Como recebo?",
    resposta:
      "Logo depois do pagamento abre a tua página de acesso, com o download do livro e das fichas. Também te enviamos o link por mensagem."
  },
  {
    pergunta: "Como pago?",
    resposta: "Por Multicaixa Express ou por Referência Multicaixa. Não precisas de cartão nem de partilhar dados bancários."
  }
] as const;
