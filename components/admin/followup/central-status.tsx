"use client";

import { useEffect, useState } from "react";

type CentralStatus = {
  configured: boolean;
  connected: boolean | null;
  peopleToday: number;
  followupsToday: number;
  failedToday: number;
};

function useCentralStatus() {
  const [status, setStatus] = useState<CentralStatus | null>(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    fetch("/api/admin/central")
      .then(r => (r.ok ? r.json() : Promise.reject()))
      .then(setStatus)
      .catch(() => setError(true));
  }, []);
  return { status, error };
}

function label(s: CentralStatus): { text: string; ok: boolean } {
  if (!s.configured) return { text: "Central não configurada", ok: false };
  return s.connected ? { text: "WhatsApp ligado", ok: true } : { text: "WhatsApp desligado", ok: false };
}

/** Pequeno indicador do estado da Central, para o topo das páginas. */
export function CentralStatusBadge() {
  const { status } = useCentralStatus();
  if (!status) return null;
  const { text, ok } = label(status);
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold ${ok ? "border-brand/30 bg-brand/[0.08] text-brand" : "border-red-500/30 bg-red-500/[0.08] text-red-400"}`}
      title="Estado do número na Central de WhatsApp"
    >
      <span className={`h-2 w-2 rounded-full ${ok ? "bg-brand" : "bg-red-400"}`} />
      {text}
    </span>
  );
}

/** Cartão do Dashboard: estado da Central e o que o site lhe pediu hoje. */
export function CentralCard() {
  const { status, error } = useCentralStatus();
  const state = status ? label(status) : null;
  return (
    <section aria-labelledby="central-titulo" className="space-y-4 rounded-2xl border border-white/5 bg-black/20 p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="central-titulo" className="text-sm font-bold text-ink">Central de WhatsApp</h2>
        {state ? (
          <span className={`inline-flex items-center gap-1.5 text-xs font-semibold ${state.ok ? "text-brand" : "text-red-400"}`}>
            <span className={`h-2 w-2 rounded-full ${state.ok ? "bg-brand" : "bg-red-400"}`} />
            {state.text}
          </span>
        ) : null}
      </div>
      {error ? (
        <p className="text-sm text-red-400">Não foi possível ler o estado da Central.</p>
      ) : !status ? (
        <p className="text-sm text-muted">A carregar…</p>
      ) : (
        <>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            {[
              { k: "Pessoas contactadas hoje", v: status.peopleToday },
              { k: "Follow-ups hoje", v: status.followupsToday },
              { k: "Envios falhados hoje", v: status.failedToday }
            ].map(({ k, v }) => (
              <div key={k} className="rounded-xl border border-white/5 bg-black/20 p-3">
                <p className="text-[10px] font-bold uppercase tracking-widest text-muted">{k}</p>
                <p className="mt-1 text-2xl font-black tabular-nums text-ink">{v}</p>
              </div>
            ))}
          </div>
          <p className="text-xs leading-relaxed text-muted">
            Contas do site, pelo dia de Luanda. Quantos contactos novos ainda restam hoje só aparece no painel da Central:
            o número novo começa com 10 por dia e sobe até 150 em 3 semanas.
          </p>
        </>
      )}
    </section>
  );
}
