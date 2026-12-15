"use client";

import { useCallback, useEffect, useState } from "react";
import { formatPriceKz } from "@/lib/format";
import type { FollowupBlock } from "@/lib/messaging/followup";

type Row = {
  reference: string;
  name: string;
  phone: string;
  amount: number;
  status: string;
  createdAt: string;
  productName: string;
  consent: boolean;
  block: FollowupBlock | null;
  lastFollowupAt: string | null;
};

function ago(iso: string) {
  const m = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 60000));
  if (m < 60) return `há ${m} min`;
  const h = Math.floor(m / 60);
  return h < 24 ? `há ${h} h` : `há ${Math.floor(h / 24)} d`;
}

type Props = {
  onFollowup: (reference: string) => void;
  /** Muda quando um follow-up sai, para a lista se actualizar. */
  refreshKey: number;
};

/** Quem tentou pagar nas últimas 48 h e não pagou, uma linha por número, com o botão de follow-up. */
export function FollowupQueue({ onFollowup, refreshKey }: Props) {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [error, setError] = useState(false);

  const load = useCallback(() => {
    setError(false);
    fetch("/api/admin/followup/fila")
      .then(r => (r.ok ? r.json() : Promise.reject()))
      .then((d: { rows: Row[] }) => setRows(d.rows))
      .catch(() => setError(true));
  }, []);

  useEffect(() => { load(); }, [load, refreshKey]);

  const ready = rows?.filter(r => !r.block).length ?? 0;

  return (
    <section aria-labelledby="fila-titulo" className="overflow-hidden rounded-2xl border border-white/5 bg-black/20">
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 pt-4">
        <div>
          <h2 id="fila-titulo" className="text-sm font-bold text-ink">Para recuperar hoje</h2>
          <p className="mt-0.5 text-xs text-muted">Tentaram pagar nas últimas 48 h e não pagaram. Uma linha por número.</p>
        </div>
        {rows ? (
          <span className="rounded-full border border-brand/30 bg-brand/[0.08] px-2.5 py-1 text-[11px] font-semibold text-brand">
            {ready} {ready === 1 ? "pode receber" : "podem receber"} follow-up
          </span>
        ) : null}
      </div>

      {error ? (
        <p className="px-4 py-6 text-sm text-red-400">Não foi possível carregar a lista.</p>
      ) : !rows ? (
        <p className="px-4 py-6 text-sm text-muted">A carregar…</p>
      ) : rows.length === 0 ? (
        <p className="px-4 py-6 text-sm text-muted">Ninguém por recuperar nas últimas 48 h.</p>
      ) : (
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-white/5 text-[10px] font-bold uppercase text-muted">
              <tr>
                <th className="px-4 py-3">Nome</th>
                <th className="px-4 py-3">Contacto</th>
                <th className="px-4 py-3">Valor</th>
                <th className="px-4 py-3">Tentou</th>
                <th className="px-4 py-3">WhatsApp</th>
                <th className="px-4 py-3">Último follow-up</th>
                <th className="px-4 py-3"><span className="sr-only">Acção</span></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5">
              {rows.map(r => (
                <tr key={r.reference} className="transition-colors hover:bg-white/[0.02]">
                  <td className="px-4 py-3 font-medium">{r.name}</td>
                  <td className="px-4 py-3 font-mono text-xs text-muted">{r.phone}</td>
                  <td className="px-4 py-3 font-bold tabular-nums">{formatPriceKz(r.amount)}</td>
                  <td className="whitespace-nowrap px-4 py-3 text-xs text-muted">{ago(r.createdAt)}{r.status === "failed" ? " · falhou" : ""}</td>
                  <td className="px-4 py-3 text-xs">
                    {r.consent ? <span className="text-brand">Aceitou</span> : <span className="text-amber-300">Não marcou</span>}
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 text-xs text-muted">{r.lastFollowupAt ? ago(r.lastFollowupAt) : "Nunca"}</td>
                  <td className="px-4 py-3 text-right">
                    {r.block ? (
                      <span className="text-[11px] text-muted" title={r.block.message}>{r.block.message}</span>
                    ) : (
                      <button type="button" onClick={() => onFollowup(r.reference)}
                        className="min-h-[36px] whitespace-nowrap rounded-lg border border-brand/30 bg-brand/[0.08] px-3 text-xs font-bold text-brand transition hover:bg-brand/[0.16]">
                        Follow-up
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
