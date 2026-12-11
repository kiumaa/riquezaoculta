"use client";

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import type { Route } from "next";
import { FunnelShell } from "@/components/funnel/funnel-shell";
import { PERGUNTAS } from "@/lib/diagnostico/fugas";
import { trackFunnel } from "@/lib/funnel-tracking";
import { useFunnelStore } from "@/lib/store/funnel-store";

export default function DiagnosticoPage() {
  const router = useRouter();
  const diagAnswers = useFunnelStore(s => s.diagAnswers);
  const answerDiag = useFunnelStore(s => s.answerDiag);
  const finalizeDiagnostico = useFunnelStore(s => s.finalizeDiagnostico);
  const resetDiagnostico = useFunnelStore(s => s.resetDiagnostico);
  const name = useFunnelStore(s => s.name);
  const leaving = useRef(false);
  const firstName = name.trim().split(/\s+/)[0] ?? "";

  // Quem volta a /diagnostico depois de o ter concluído recomeça do zero.
  useEffect(() => {
    if (useFunnelStore.getState().diagnostico) resetDiagnostico();
  }, [resetDiagnostico]);

  const total = PERGUNTAS.length;
  const answered = PERGUNTAS.filter(q => diagAnswers[q.id] !== undefined).length;
  const index = Math.min(answered, total - 1);
  const current = PERGUNTAS[index];

  function handleAnswer(optionId: string, e: React.MouseEvent<HTMLButtonElement>) {
    if (leaving.current) return;
    e.currentTarget.blur();
    if (index === 0) trackFunnel("quiz_start");
    answerDiag(current.id, optionId);

    if (index >= total - 1) {
      leaving.current = true;
      trackFunnel("quiz_complete");
      finalizeDiagnostico();
      router.push("/diagnostico/contacto" as Route);
    }
  }

  const progress = Math.round(((index + 1) / total) * 100);
  const LETTERS = ["A", "B", "C", "D", "E", "F"];

  return (
    <FunnelShell>
      <section className="mx-auto w-full max-w-md space-y-5">
        {/* Cabeçalho: questão à esquerda, nome do teste à direita, barra fina por baixo */}
        <div className="space-y-2.5">
          <div className="flex items-baseline justify-between gap-3 font-mono text-[11px] uppercase tracking-[0.14em] text-soft/80">
            <span className="min-w-0 truncate">
              {firstName ? `${firstName}, ` : ""}Questão {index + 1}/{total}
            </span>
            <span className="shrink-0">Diagnóstico</span>
          </div>
          <div
            role="progressbar"
            aria-label={`Questão ${index + 1} de ${total}`}
            aria-valuenow={progress}
            aria-valuemin={0}
            aria-valuemax={100}
            className="h-[3px] overflow-hidden rounded-full bg-white/[0.08]"
          >
            <div
              className="h-full rounded-full bg-brand transition-[width] duration-500 [box-shadow:0_0_10px_rgba(32,230,126,0.6)] motion-reduce:transition-none"
              style={{ width: `${progress}%` }}
            />
          </div>
        </div>

        {/* Cartão da pergunta. key por pergunta desmonta os botões e elimina estados hover/focus residuais */}
        <div key={current.id} className="animate-fade-in rounded-2xl border border-white/[0.08] bg-black/40 p-5 shadow-[0_20px_60px_-20px_rgba(0,0,0,0.8)] backdrop-blur-sm sm:p-6">
          <h1 className="text-pretty text-[19px] font-semibold leading-snug text-ink sm:text-xl">{current.prompt}</h1>

          <div className="mt-6 space-y-3">
            {current.options.map((option, i) => (
              <button
                key={option.id}
                type="button"
                onClick={e => handleAnswer(option.id, e)}
                className="group flex min-h-[64px] w-full items-center gap-4 rounded-xl border border-white/[0.08] bg-white/[0.04] px-4 py-3.5 text-left text-[15px] leading-snug text-ink transition hover:border-brand/45 hover:bg-brand/10 active:border-brand/45 active:bg-brand/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brandBright"
              >
                <span
                  aria-hidden
                  className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-white/25 font-mono text-[11px] text-soft transition group-hover:border-brand group-hover:text-brand group-active:border-brand group-active:text-brand"
                >
                  {LETTERS[i] ?? i + 1}
                </span>
                <span className="min-w-0">{option.label}</span>
              </button>
            ))}
          </div>
        </div>
      </section>
    </FunnelShell>
  );
}
