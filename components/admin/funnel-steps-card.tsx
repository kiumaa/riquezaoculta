"use client";

import { useEffect, useState } from "react";

const LABELS: Record<string, string> = {
  hook_view: "Viu o gancho",
  vsl_play: "Deu play no vídeo",
  vsl_50: "Viu 50% do vídeo",
  vsl_cta_click: "Clicou no botão do vídeo",
  quiz_start: "Começou o diagnóstico",
  quiz_complete: "Terminou o diagnóstico",
  lead_submit: "Deixou o contacto",
  result_view: "Viu o resultado",
  offer_click: "Clicou na oferta"
};

type Step = { event: string; visitors: number };

/** Percentagem face à etapa anterior; "—" quando a anterior tem 0 visitantes. */
export function stepPercent(visitors: number, previous: number): string {
  if (previous <= 0) return "—";
  return `${Math.round((visitors / previous) * 100)}%`;
}

export default function FunnelStepsCard() {
  const [days, setDays] = useState<7 | 30>(7);
  const [steps, setSteps] = useState<Step[] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setSteps(null);
    setFailed(false);
    fetch(`/api/admin/funnel-steps?days=${days}`)
      .then(r => (r.ok ? r.json() : Promise.reject(new Error("erro"))))
      .then(d => { if (!cancelled) setSteps(d.steps ?? []); })
      .catch(() => { if (!cancelled) setFailed(true); });
    return () => { cancelled = true; };
  }, [days]);

  return (
    <section className="rounded-2xl border border-white/[0.06] bg-black/20 p-4 space-y-3" aria-labelledby="funnel-steps-title">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="funnel-steps-title" className="text-sm font-bold text-ink">Conversão por etapa</h2>
        <div className="flex gap-1 rounded-xl border border-white/[0.06] bg-black/20 p-1" role="group" aria-label="Período">
          {([7, 30] as const).map(d => (
            <button key={d} type="button" onClick={() => setDays(d)} aria-pressed={days === d}
              className={`min-h-[44px] rounded-lg px-4 text-xs font-semibold transition-all ${
                days === d ? "bg-brand/15 text-brand border border-brand/25" : "text-muted hover:text-ink"
              }`}>
              {d} dias
            </button>
          ))}
        </div>
      </div>

      {failed ? (
        <p className="text-xs text-muted">Não foi possível carregar os dados.</p>
      ) : steps === null ? (
        <div className="h-24 animate-pulse rounded-xl bg-white/5" />
      ) : steps.length === 0 ? (
        <p className="text-xs text-muted">Ainda sem dados para este período.</p>
      ) : (
        <ol className="divide-y divide-white/[0.06]">
          {steps.map((s, i) => (
            <li key={s.event} className="flex items-center justify-between gap-3 py-2 text-sm">
              <span className="text-ink">{LABELS[s.event] ?? s.event}</span>
              <span className="flex items-baseline gap-3 tabular-nums">
                <span className="font-semibold text-ink">{s.visitors}</span>
                <span className="w-12 text-right text-xs text-muted">
                  {i === 0 ? "" : stepPercent(s.visitors, steps[i - 1].visitors)}
                </span>
              </span>
            </li>
          ))}
        </ol>
      )}
      <p className="text-[11px] text-muted">Visitantes únicos. A percentagem é face à etapa anterior.</p>
    </section>
  );
}
