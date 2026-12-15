"use client";

import { useEffect, useState } from "react";
import { formatPriceKz } from "@/lib/format";
import { FOLLOWUP_TEXT_MAX, FOLLOWUP_TEXT_MIN, type FollowupBlock } from "@/lib/messaging/followup";

type Preview = {
  checkout: { reference: string; name: string; phone: string; amount: number; status: string; createdAt: string; productName: string };
  consent: boolean;
  text: string;
  block: FollowupBlock | null;
  lastFollowupAt: string | null;
};

type Props = {
  /** Uma compra concreta, ou o telefone (usa a compra por pagar mais recente). */
  reference?: string;
  phone?: string;
  onClose: () => void;
  /** Chamado quando a mensagem saiu ou ficou na fila da Central. */
  onSent?: () => void;
};

function when(iso: string) {
  const d = new Date(iso);
  return d.toLocaleDateString("pt-PT") + " " + d.toLocaleTimeString("pt-PT", { hour: "2-digit", minute: "2-digit" });
}

/** Janela do follow-up manual: mensagem proposta e editável, regras e resultado do envio pela Central. */
export function FollowupDialog({ reference, phone, onClose, onSent }: Props) {
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; message: string } | null>(null);

  useEffect(() => {
    const q = reference ? `reference=${encodeURIComponent(reference)}` : `phone=${encodeURIComponent(phone ?? "")}`;
    fetch(`/api/admin/followup?${q}`)
      .then(r => (r.ok ? r.json() : Promise.reject()))
      .then((d: { preview: Preview | null }) => {
        setPreview(d.preview);
        setText(d.preview?.text ?? "");
      })
      .catch(() => setLoadError(true))
      .finally(() => setLoading(false));
  }, [reference, phone]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  async function send() {
    if (!preview) return;
    setSending(true);
    setResult(null);
    try {
      const res = await fetch("/api/admin/followup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reference: preview.checkout.reference, text })
      });
      const body = (await res.json().catch(() => ({}))) as { message?: string; error?: string };
      if (res.ok) {
        setResult({ ok: true, message: body.message ?? "Enviado." });
        onSent?.();
      } else {
        setResult({ ok: false, message: body.error ?? "Não foi possível enviar." });
      }
    } catch {
      setResult({ ok: false, message: "Erro de rede. Tenta de novo." });
    } finally {
      setSending(false);
    }
  }

  const length = text.trim().length;
  const tooShort = length < FOLLOWUP_TEXT_MIN;
  const tooLong = length > FOLLOWUP_TEXT_MAX;
  const canSend = !!preview && !preview.block && !tooShort && !tooLong && !sending && !result?.ok;

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 p-0 sm:items-center sm:p-4" onClick={e => e.target === e.currentTarget && onClose()}>
      <div role="dialog" aria-modal="true" aria-labelledby="followup-titulo" className="flex max-h-[92dvh] w-full max-w-lg flex-col overflow-hidden rounded-t-2xl border border-white/10 bg-panel sm:rounded-2xl">
        <div className="flex items-center justify-between gap-4 border-b border-white/5 px-5 py-4">
          <h2 id="followup-titulo" className="text-base font-semibold text-ink">Follow-up por WhatsApp</h2>
          <button type="button" onClick={onClose} aria-label="Fechar"
            className="flex h-11 w-11 items-center justify-center rounded-full text-xl text-muted transition hover:bg-white/5 hover:text-ink">
            ✕
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
          {loading ? (
            <div className="flex h-32 items-center justify-center">
              <div className="h-6 w-6 animate-spin rounded-full border-2 border-brand border-t-transparent" />
            </div>
          ) : loadError ? (
            <p className="text-sm text-red-400">Não foi possível carregar esta compra. Fecha e tenta de novo.</p>
          ) : !preview ? (
            <p className="text-sm text-muted">Este contacto não tem nenhuma compra por pagar nos últimos 7 dias.</p>
          ) : (
            <>
              <div className="grid grid-cols-2 gap-2 text-sm">
                <div className="rounded-xl border border-white/5 bg-black/20 p-3">
                  <p className="text-[10px] font-bold uppercase tracking-widest text-muted">Pessoa</p>
                  <p className="mt-0.5 truncate text-ink">{preview.checkout.name}</p>
                  <p className="font-mono text-xs text-muted">{preview.checkout.phone}</p>
                </div>
                <div className="rounded-xl border border-white/5 bg-black/20 p-3">
                  <p className="text-[10px] font-bold uppercase tracking-widest text-muted">Compra</p>
                  <p className="mt-0.5 font-semibold tabular-nums text-ink">{formatPriceKz(preview.checkout.amount)}</p>
                  <p className="text-xs text-muted">{when(preview.checkout.createdAt)}</p>
                </div>
              </div>

              <div className="flex flex-wrap gap-2 text-[11px] font-semibold">
                <span className={`rounded-full border px-2.5 py-1 ${preview.consent ? "border-brand/30 bg-brand/[0.08] text-brand" : "border-amber-500/30 bg-amber-500/[0.08] text-amber-300"}`}>
                  {preview.consent ? "Aceitou mensagens no WhatsApp" : "Não marcou a caixa: só um follow-up"}
                </span>
                <span className="rounded-full border border-white/10 px-2.5 py-1 text-muted">
                  {preview.lastFollowupAt ? `Último follow-up: ${when(preview.lastFollowupAt)}` : "Nunca recebeu follow-up"}
                </span>
              </div>

              {preview.block ? (
                <p className="rounded-xl border border-red-500/30 bg-red-500/[0.08] p-3 text-sm text-red-300">{preview.block.message}</p>
              ) : null}

              <div className="space-y-1.5">
                <label htmlFor="followup-texto" className="text-[10px] font-bold uppercase tracking-widest text-muted">Mensagem</label>
                <textarea
                  id="followup-texto"
                  value={text}
                  onChange={e => setText(e.target.value)}
                  rows={7}
                  disabled={!!preview.block || !!result?.ok}
                  className="w-full resize-none rounded-xl border border-white/[0.08] bg-black/30 px-4 py-3 text-sm leading-relaxed text-ink focus:border-brand/50 focus:outline-none disabled:opacity-60"
                />
                <p className={`text-right text-[11px] tabular-nums ${tooLong ? "text-red-400" : "text-muted"}`}>
                  {length} / {FOLLOWUP_TEXT_MAX}
                </p>
              </div>

              <p className="text-xs leading-relaxed text-muted">
                Sai pelo número da Central. Só para quem deixou a compra a meio: mensagens que ninguém pediu podem bloquear o número.
              </p>

              {result ? (
                <p className={`rounded-xl border p-3 text-sm ${result.ok ? "border-brand/30 bg-brand/[0.08] text-brand" : "border-red-500/30 bg-red-500/[0.08] text-red-300"}`}>
                  {result.message}
                </p>
              ) : null}
            </>
          )}
        </div>

        <div className="flex items-center justify-end gap-3 border-t border-white/5 px-5 py-4">
          <button type="button" onClick={onClose}
            className="min-h-[44px] rounded-lg border border-white/[0.07] px-4 text-sm font-medium text-muted transition hover:text-ink">
            {result?.ok ? "Fechar" : "Cancelar"}
          </button>
          {preview && !result?.ok ? (
            <button type="button" onClick={send} disabled={!canSend}
              className="min-h-[44px] rounded-lg bg-brand px-5 text-sm font-bold text-black transition hover:bg-brandBright disabled:cursor-not-allowed disabled:opacity-40">
              {sending ? "A enviar…" : "Enviar pela Central"}
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );
}
