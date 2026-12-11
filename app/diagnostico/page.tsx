"use client";

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import type { Route } from "next";
import { FunnelShell } from "@/components/funnel/funnel-shell";
import { ProgressBar } from "@/components/funnel/progress-bar";
import { PERGUNTAS } from "@/lib/diagnostico/fugas";
import { trackFunnel } from "@/lib/funnel-tracking";
import { useFunnelStore } from "@/lib/store/funnel-store";

export default function DiagnosticoPage() {
  const router = useRouter();
  const diagAnswers = useFunnelStore(s => s.diagAnswers);
  const answerDiag = useFunnelStore(s => s.answerDiag);
  const finalizeDiagnostico = useFunnelStore(s => s.finalizeDiagnostico);
  const resetDiagnostico = useFunnelStore(s => s.resetDiagnostico);
  const leaving = useRef(false);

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

  return (
    <FunnelShell>
      <section className="mx-auto w-full max-w-xl space-y-6">
        <div className="space-y-3">
          <p className="text-center text-xs font-medium uppercase tracking-[0.18em] text-brandBright">
            Pergunta {index + 1} de {total}
          </p>
          <ProgressBar current={index + 1} total={total} />
        </div>

        <h1 className="text-balance text-center text-xl font-semibold leading-tight sm:text-2xl">{current.prompt}</h1>

        {/* key por pergunta desmonta os botões e elimina estados hover/focus residuais */}
        <div key={current.id} className="space-y-3">
          {current.options.map(option => (
            <button
              key={option.id}
              type="button"
              onClick={e => handleAnswer(option.id, e)}
              className="min-h-[56px] w-full rounded-xl border border-white/12 bg-black/30 px-4 py-3.5 text-center text-base font-light leading-snug text-ink transition hover:border-brand/45 hover:bg-brand/10 active:border-brand/45 active:bg-brand/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brandBright"
            >
              {option.label}
            </button>
          ))}
        </div>
      </section>
    </FunnelShell>
  );
}
