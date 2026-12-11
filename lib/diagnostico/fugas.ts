import type { DiagQuestion, Fuga } from "./types";

// Textos provisórios: a rever antes do lançamento.
export const FUGAS: Fuga[] = [
  {
    id: "generoso",
    nome: "O Generoso",
    resumo: "O teu dinheiro sai primeiro para os outros.",
    descricao:
      "Tu pensas na família e nos amigos antes de pensares em ti. Quando alguém pede ajuda, é difícil dizer que não, e muitas vezes o salário já vai a meio do mês sem teres decidido para onde foi. Isto mostra o teu bom coração, só falta pôr um limite que te proteja a ti também.",
    parteMetodo: 2,
    parteMetodoTexto: "Parte 2 — Prender o dinheiro",
    icone: "handshake",
  },
  {
    id: "impulsivo",
    nome: "O Impulsivo",
    resumo: "O dinheiro foge na hora da vontade.",
    descricao:
      "Quando vês algo que queres, ou quando o dia foi pesado, a compra acontece depressa. Pode ser roupa, um jantar fora ou uma promoção que apareceu no telemóvel. Na hora sabe bem, só que no fim do mês o saldo parece mais pequeno do que esperavas.",
    parteMetodo: 2,
    parteMetodoTexto: "Parte 2 — Prender o dinheiro",
    icone: "zap",
  },
  {
    id: "adiador",
    nome: "O Adiador",
    resumo: "O dinheiro fica sem plano e vai saindo.",
    descricao:
      "Tu sabes que devias organizar o dinheiro, mas vais deixando para o próximo mês, quando o salário for maior ou a vida acalmar. Sem um plano, o dinheiro vai saindo conforme as coisas aparecem. O que ganhas hoje já dava para fazer mais, só precisa de um caminho.",
    parteMetodo: 3,
    parteMetodoTexto: "Parte 3 — Multiplicá-lo",
    icone: "hourglass",
  },
  {
    id: "invisivel",
    nome: "O Invisível",
    resumo: "Os pequenos gastos somam sem ninguém ver.",
    descricao:
      "Tu pagas as contas e até te organizas, mas no fim do mês sobra menos do que pensavas. O candongueiro, o almoço na rua, o saldo da Unitel e as pequenas compras parecem pouco cada um. Juntos, levam uma parte do salário sem fazerem barulho.",
    parteMetodo: 1,
    parteMetodoTexto: "Parte 1 — Descobrir para onde o dinheiro foge",
    icone: "search",
  },
];

export const PERGUNTAS: DiagQuestion[] = [
  {
    id: "salario",
    prompt: "Quando recebes o salário, o que acontece primeiro?",
    options: [
      { id: "salario-contas", label: "Pago as contas e vejo o que sobra", pesos: { invisivel: 3, adiador: 1 } },
      { id: "salario-familia", label: "Ajudo a família antes de tudo", pesos: { generoso: 3 } },
      { id: "salario-compro", label: "Compro algo que estava a adiar", pesos: { impulsivo: 3 } },
      { id: "salario-plano", label: "Não tenho um plano, vai saindo", pesos: { adiador: 3, invisivel: 1 } },
    ],
  },
  {
    id: "pedido",
    prompt: "Um familiar pede-te dinheiro a meio do mês. O que fazes?",
    options: [
      { id: "pedido-dou", label: "Dou o que tenho, mesmo que me falte depois", pesos: { generoso: 3 } },
      { id: "pedido-resolvo", label: "Dou e depois compenso com algo para mim", pesos: { impulsivo: 2, generoso: 1 } },
      { id: "pedido-depois", label: "Digo que vejo depois e vou adiando a resposta", pesos: { adiador: 3 } },
      { id: "pedido-conta", label: "Dou um pouco e nem registo para onde foi", pesos: { invisivel: 3, generoso: 1 } },
    ],
  },
  {
    id: "promocao",
    prompt: "Vês uma promoção de que gostas e não estava nos teus planos. O que fazes?",
    options: [
      { id: "promocao-compro", label: "Compro logo, depois logo se vê", pesos: { impulsivo: 3 } },
      { id: "promocao-presente", label: "Compro para oferecer a alguém", pesos: { generoso: 2, impulsivo: 1 } },
      { id: "promocao-penso", label: "Digo que penso nisso e acabo por não decidir", pesos: { adiador: 3 } },
      { id: "promocao-passo", label: "Passo, mas gasto em coisas pequenas durante o dia", pesos: { invisivel: 3 } },
    ],
  },
  {
    id: "poupar",
    prompt: "Quando pensas em guardar dinheiro, o que acontece?",
    options: [
      { id: "poupar-sobra", label: "Guardo o que sobrar, se sobrar", pesos: { invisivel: 2, adiador: 2 } },
      { id: "poupar-quebra", label: "Começo bem, mas uma emergência de alguém desfaz tudo", pesos: { generoso: 3 } },
      { id: "poupar-gasto", label: "Guardo, mas tiro logo quando aparece uma vontade", pesos: { impulsivo: 3 } },
      { id: "poupar-amanha", label: "Vou começar no próximo mês", pesos: { adiador: 3 } },
    ],
  },
  {
    id: "fimmes",
    prompt: "Na última semana do mês, o que costuma acontecer?",
    options: [
      { id: "fimmes-pouco", label: "Não sei explicar para onde foi o dinheiro", pesos: { invisivel: 3 } },
      { id: "fimmes-outros", label: "Gastei mais com os outros do que devia", pesos: { generoso: 3 } },
      { id: "fimmes-gostos", label: "Gastei em gostos que nem eram necessários", pesos: { impulsivo: 3 } },
      { id: "fimmes-aperto", label: "Ando a esticar o que resta e a prometer que no próximo mês muda", pesos: { adiador: 3 } },
    ],
  },
];
