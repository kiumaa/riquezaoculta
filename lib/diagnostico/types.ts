export type FugaId = string;

/** Chave do ícone SVG da fuga (ver components/funnel/fuga-icon.tsx). Sem emojis na UI. */
export type FugaIconKey = "handshake" | "zap" | "hourglass" | "search";

export type Fuga = {
  id: FugaId;
  nome: string;
  resumo: string;
  descricao: string;
  parteMetodo: 1 | 2 | 3;
  parteMetodoTexto: string;
  icone: FugaIconKey;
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
