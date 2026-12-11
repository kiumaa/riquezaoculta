import { describe, expect, it } from "vitest";
import { FUGAS, PERGUNTAS } from "@/lib/diagnostico/fugas";
import { evaluateDiagnostico, getFuga } from "@/lib/diagnostico/engine";
import type { DiagQuestion } from "@/lib/diagnostico/types";

function favorecer(id: string): Record<string, string> {
  const answers: Record<string, string> = {};
  for (const q of PERGUNTAS) {
    const best = [...q.options].sort((a, b) => (b.pesos[id] ?? 0) - (a.pesos[id] ?? 0))[0];
    answers[q.id] = best.id;
  }
  return answers;
}

function mulberry32(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

describe("dados do diagnóstico", () => {
  it("tem exatamente 5 perguntas de 4 opções com pesos de 0 a 3", () => {
    expect(PERGUNTAS).toHaveLength(5);
    for (const q of PERGUNTAS) {
      expect(q.options).toHaveLength(4);
      for (const o of q.options) {
        for (const w of Object.values(o.pesos)) {
          expect(w).toBeGreaterThanOrEqual(0);
          expect(w).toBeLessThanOrEqual(3);
        }
      }
    }
    expect(PERGUNTAS[0].prompt).toBe("Quando recebes o salário, o que acontece primeiro?");
  });

  it("tem entre 4 e 6 fugas, na ordem esperada, com campos preenchidos", () => {
    expect(FUGAS.length).toBeGreaterThanOrEqual(4);
    expect(FUGAS.length).toBeLessThanOrEqual(6);
    expect(FUGAS.map((f) => f.id)).toEqual(["generoso", "impulsivo", "adiador", "invisivel"]);
    expect(FUGAS.map((f) => f.nome)).toEqual(["O Generoso", "O Impulsivo", "O Adiador", "O Invisível"]);
    for (const f of FUGAS) {
      expect(f.resumo.length).toBeGreaterThan(0);
      expect(f.descricao.length).toBeGreaterThan(0);
      expect(["handshake", "zap", "hourglass", "search"]).toContain(f.icone);
      expect([1, 2, 3]).toContain(f.parteMetodo);
      expect(f.parteMetodoTexto).toMatch(/^Parte [123] — /);
    }
  });

  it("cada opção só pesa em fugas que existem", () => {
    const ids = new Set(FUGAS.map((f) => f.id));
    for (const q of PERGUNTAS) for (const o of q.options) for (const k of Object.keys(o.pesos)) expect(ids.has(k)).toBe(true);
  });

  it("ids de opções são únicos", () => {
    const all = PERGUNTAS.flatMap((q) => q.options.map((o) => o.id));
    expect(new Set(all).size).toBe(all.length);
  });
});

describe("evaluateDiagnostico", () => {
  it("respostas que favorecem cada fuga dão essa fuga como principal", () => {
    for (const f of FUGAS) expect(evaluateDiagnostico(favorecer(f.id)).principal).toBe(f.id);
  });

  it("empate entre generoso e adiador dá generoso", () => {
    const fugas = FUGAS;
    const perguntas: DiagQuestion[] = [
      {
        id: "t1",
        prompt: "t",
        options: [
          { id: "t1a", label: "a", pesos: { adiador: 2 } },
          { id: "t1b", label: "b", pesos: { generoso: 2 } },
        ],
      },
    ];
    const r = evaluateDiagnostico({ t1: "t1a" }, fugas, perguntas);
    expect(r.principal).toBe("adiador");
    const perguntas2: DiagQuestion[] = [
      ...perguntas,
      { id: "t2", prompt: "t", options: [{ id: "t2a", label: "a", pesos: { generoso: 2 } }] },
    ];
    const empate = evaluateDiagnostico({ t1: "t1a", t2: "t2a" }, fugas, perguntas2);
    expect(empate.principal).toBe("generoso");
    expect(empate.percentagens.generoso).toBe(50);
    expect(empate.percentagens.adiador).toBe(50);
  });

  it("percentagens somam 100 em 50 combinações aleatórias com seed fixa", () => {
    const rnd = mulberry32(12345);
    for (let i = 0; i < 50; i++) {
      const answers: Record<string, string> = {};
      for (const q of PERGUNTAS) answers[q.id] = q.options[Math.floor(rnd() * q.options.length)].id;
      const r = evaluateDiagnostico(answers);
      const values = Object.values(r.percentagens);
      expect(values.reduce((a, b) => a + b, 0)).toBe(100);
      for (const v of values) expect(Number.isInteger(v)).toBe(true);
      expect(Object.keys(r.percentagens)).toEqual(FUGAS.map((f) => f.id));
    }
  });

  it("sem respostas dá a primeira fuga com 100", () => {
    expect(evaluateDiagnostico({})).toEqual({
      principal: "generoso",
      percentagens: { generoso: 100, impulsivo: 0, adiador: 0, invisivel: 0 },
    });
  });

  it("ignora respostas com id desconhecido", () => {
    const base = favorecer("impulsivo");
    const comLixo = { ...base, naoExiste: "x", [PERGUNTAS[0].id]: "opcao-inexistente" };
    const r = evaluateDiagnostico(comLixo);
    const sem = { ...base };
    delete sem[PERGUNTAS[0].id];
    expect(r).toEqual(evaluateDiagnostico(sem));
    expect(evaluateDiagnostico({ naoExiste: "x" }).principal).toBe("generoso");
  });

  it("usa o maior resto para arredondar", () => {
    const perguntas: DiagQuestion[] = [
      { id: "q", prompt: "q", options: [{ id: "a", label: "a", pesos: { generoso: 1, impulsivo: 1, adiador: 1 } }] },
    ];
    const r = evaluateDiagnostico({ q: "a" }, FUGAS, perguntas);
    expect(r.percentagens).toEqual({ generoso: 34, impulsivo: 33, adiador: 33, invisivel: 0 });
  });
});

describe("getFuga", () => {
  it("devolve a fuga ou undefined", () => {
    expect(getFuga("adiador")?.nome).toBe("O Adiador");
    expect(getFuga("nada")).toBeUndefined();
  });
});
