export type FugaId = string;

export type Fuga = {
  id: FugaId;
  nome: string;
  resumo: string;
  descricao: string;
  parteMetodo: 1 | 2 | 3;
  parteMetodoTexto: string;
  icone: string;
};

export type DiagOption = {
  id: string;
  label: string;
  pesos: Partial<Record<FugaId, number>>;
};

export type DiagQuestion = {
  id: string;
  prompt: string;
  options: DiagOption[];
};

export type DiagnosticoResult = {
  principal: FugaId;
  percentagens: Record<FugaId, number>;
};
