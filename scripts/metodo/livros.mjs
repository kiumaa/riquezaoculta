// Os livros que o build sabe fazer. Cada um lê content/<pasta>/*.md e escreve um PDF em data/.
//   node scripts/metodo/build.mjs                 -> Método (livro e fichas)
//   node scripts/metodo/build.mjs --book 1m       -> 1M em Uma Semana
// A primeira página de cada livro é a capa; "# Parte N: …" abre uma parte; o primeiro e o último
// ficheiro dão o nome da secção no cabeçalho ("Começar" e "Fecho").

/** @type {Record<string, import("./livros.d.mts").Livro>} */
export const LIVROS = {
  metodo: {
    id: "metodo",
    produto: "Riqueza Oculta: O Método",
    pasta: "content/metodo",
    ficheiros: ["00-abertura.md", "01-ver.md", "02-prender.md", "03-multiplicar.md", "04-fecho.md"],
    saida: "data/riqueza-oculta-o-metodo.pdf",
    fichas: { ficheiro: "fichas.md", saida: "data/riqueza-oculta-fichas.pdf" },
    qa: ".superpowers/metodo-qa",
    orcamento: 8 * 1024 * 1024,
    paginasQa: (pages, pick) => ({
      "01-capa": 1,
      "02-parte": pick((p) => p.type === "parte"),
      "03-dia": pick((p) => p.title.startsWith("Dia 2:")),
      "04-dia-longo": pick((p) => p.title.startsWith("Dia 30")),
      "05-fuga": pick((p) => p.type === "fuga"),
      "06-exemplo": pick((p) => p.title.startsWith("O custo escondido do Adiador")),
      "07-tabela": pick((p) => p.title === "O mapa da Joana"),
      "08-checklist": pick((p) => p.title.startsWith("Teste: Generoso")),
      "09-plano": pick((p) => p.title === "O plano de 15 minutos"),
      "10-dia-nota": pick((p) => p.title.startsWith("Dia 13")),
      "11-texto": pick((p) => p.title === "Como funciona o depósito a prazo"),
      "12-fecho": pages.length,
    }),
  },
  "1m": {
    id: "1m",
    produto: "1M em Uma Semana",
    pasta: "content/1m",
    ficheiros: ["00-abertura.md", "01-montar.md", "02-preparar.md", "03-vender.md", "04-fecho.md"],
    saida: "data/guia-1m-em-uma-semana.pdf",
    fichas: null,
    qa: ".superpowers/1m-qa",
    orcamento: 6 * 1024 * 1024,
    paginasQa: (pages, pick) => ({
      "01-capa": 1,
      "02-regra": pick((p) => p.title === "A regra de ouro"),
      "03-tabela": pick((p) => p.title === "A matemática do 1M"),
      "04-parte": pick((p) => p.type === "parte"),
      "05-dia": pick((p) => p.title.startsWith("Dia 1:")),
      "06-dia-longo": pick((p) => p.title.startsWith("Dia 7:")),
      "07-mensagens": pick((p) => p.title.startsWith("Mensagens prontas: abrir")),
      "08-exemplo": pick((p) => p.title === "Regista cada venda"),
      "09-checklist": pick((p) => p.title === "Antes de lançares"),
      "10-plano": pick((p) => p.title === "O teu plano numa página"),
      "11-fecho": pages.length,
    }),
  },
};
