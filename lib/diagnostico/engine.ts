import { FUGAS, PERGUNTAS } from "./fugas";
import type { DiagnosticoResult, DiagQuestion, Fuga, FugaId } from "./types";

export function getFuga(id: FugaId): Fuga | undefined {
  return FUGAS.find((f) => f.id === id);
}

export function evaluateDiagnostico(
  answers: Record<string, string>,
  fugas: Fuga[] = FUGAS,
  perguntas: DiagQuestion[] = PERGUNTAS,
): DiagnosticoResult {
  const totais: Record<FugaId, number> = {};
  for (const f of fugas) totais[f.id] = 0;

  for (const q of perguntas) {
    const escolhida = q.options.find((o) => o.id === answers[q.id]);
    if (!escolhida) continue;
    for (const f of fugas) totais[f.id] += escolhida.pesos[f.id] ?? 0;
  }

  const soma = fugas.reduce((acc, f) => acc + totais[f.id], 0);
  const percentagens: Record<FugaId, number> = {};

  if (soma === 0) {
    for (const f of fugas) percentagens[f.id] = 0;
    percentagens[fugas[0].id] = 100;
    return { principal: fugas[0].id, percentagens };
  }

  // Maior resto: parte inteira primeiro, o que falta vai para os maiores restos.
  const partes = fugas.map((f, i) => {
    const exato = (totais[f.id] * 100) / soma;
    return { id: f.id, i, base: Math.floor(exato), resto: exato - Math.floor(exato) };
  });
  let falta = 100 - partes.reduce((acc, p) => acc + p.base, 0);
  const porResto = [...partes].sort((a, b) => b.resto - a.resto || a.i - b.i);
  for (const p of porResto) {
    if (falta <= 0) break;
    p.base += 1;
    falta -= 1;
  }
  for (const p of partes) percentagens[p.id] = p.base;

  let principal = fugas[0].id;
  for (const f of fugas) if (totais[f.id] > totais[principal]) principal = f.id;

  return { principal, percentagens };
}
