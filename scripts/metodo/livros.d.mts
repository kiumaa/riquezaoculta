export type PaginaQa = { type: string; title: string };

export interface Livro {
  id: string;
  produto: string;
  pasta: string;
  ficheiros: string[];
  saida: string;
  fichas: { ficheiro: string; saida: string } | null;
  qa: string;
  orcamento: number;
  paginasQa: (pages: PaginaQa[], pick: (pred: (p: PaginaQa) => boolean) => number) => Record<string, number>;
}

export const LIVROS: Record<string, Livro>;
