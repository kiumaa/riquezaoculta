"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { trackEvent, getFbp, getFbc } from "@/lib/pixel";
import { getActiveVariants } from "@/lib/use-ab";
import { isValidPhone } from "@/lib/phone";

type Product = "ebook" | "quiz" | "ebook_upsell";
type FunnelEvent = "checkout_view" | "modal_open" | "modal_close_unpaid" | "rescue_retry_click";

type ModalPayProps = {
  product: Product;
  name: string;
  phone: string;
  orderBump: boolean;
  affiliateToken?: string | null;
  /** Token de retoma (?r=): segue só na primeira cobrança. */
  resumeToken?: string;
  /** Valor total mostrado ao cliente — usado apenas no evento de pixel (o servidor calcula o preço real). */
  amount: number;
  onPaid: (reference: string) => void;
};

const POLL_INTERVAL_MS = 2500;
const POLL_AFTER_CLOSE_MS = 10 * 60_000;
const OPEN_CHAT_EVENT = "ro:open-chat";

function sendFunnelEvent(event: FunnelEvent, reference?: string) {
  try {
    fetch("/api/funnel-event", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(reference ? { event, reference } : { event }),
      keepalive: true
    }).catch(() => {});
  } catch {
    /* fire-and-forget */
  }
}

function ShieldIcon() {
  return (
    <svg className="mt-0.5 h-5 w-5 shrink-0 text-brand" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
    </svg>
  );
}

const BUTTON_CLASS =
  "group relative inline-flex w-full items-center justify-center overflow-hidden rounded-xl bg-gradient-to-br from-brandDark via-brand to-accent px-5 py-3.5 text-sm font-semibold text-[#04140c] shadow-hero transition-all duration-300 hover:scale-[1.02] hover:shadow-glow active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-60 sm:text-base";

export function ModalPay({ product, name, phone, orderBump, affiliateToken, resumeToken, amount, onPaid }: ModalPayProps) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [reference, setReference] = useState<string | null>(null);
  const [modalUrl, setModalUrl] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [rescue, setRescue] = useState(false);
  const [polling, setPolling] = useState(false);
  const router = useRouter();

  const payButtonRef = useRef<HTMLButtonElement>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const chargingRef = useRef(false); // trava síncrona: o estado React não chega para duplo clique
  const chargedOnceRef = useRef(false);
  const viewSentRef = useRef(false);
  const paidRef = useRef(false);
  const purchasedRefs = useRef(new Set<string>());
  const stopTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const onPaidRef = useRef(onPaid);
  useEffect(() => {
    onPaidRef.current = onPaid;
  }, [onPaid]);

  const contentName = product === "quiz" ? "1M Em Uma Semana - Relatório Quiz" : "Guia 1M Em Uma Semana";

  useEffect(() => {
    if (viewSentRef.current) return;
    viewSentRef.current = true;
    sendFunnelEvent("checkout_view");
  }, []);

  useEffect(() => () => {
    if (stopTimerRef.current) clearTimeout(stopTimerRef.current);
  }, []);

  const clearStopTimer = () => {
    if (stopTimerRef.current) {
      clearTimeout(stopTimerRef.current);
      stopTimerRef.current = null;
    }
  };

  const handlePaid = useCallback(
    (paidReference: string) => {
      if (purchasedRefs.current.has(paidReference)) return;
      purchasedRefs.current.add(paidReference);
      paidRef.current = true;
      if (stopTimerRef.current) {
        clearTimeout(stopTimerRef.current);
        stopTimerRef.current = null;
      }
      setPolling(false);
      setOpen(false);
      setRescue(false);
      trackEvent(
        "Purchase",
        { value: amount, currency: "AOA", content_name: contentName, content_category: "Educação Financeira" },
        { eventID: `purchase_${paidReference}` }
      );
      onPaidRef.current(paidReference);
    },
    [amount, contentName]
  );

  // Polling: um único intervalo por referência; erros de rede não o interrompem.
  useEffect(() => {
    if (!reference || !polling) return;
    let stopped = false;
    let inFlight = false;

    const tick = async () => {
      if (inFlight) return;
      inFlight = true;
      try {
        const res = await fetch(`/api/payment/status/${encodeURIComponent(reference)}`, { cache: "no-store" });
        if (!res.ok || stopped) return;
        const data = (await res.json()) as { status?: string };
        if (stopped) return;
        // Só pára em "paid" (ou no limite de 10 min depois de fechar): um "failed" não é final —
        // a PayKB deixa repetir dentro da mesma cobrança e o servidor volta a verificar.
        if (data.status === "paid") {
          stopped = true;
          handlePaid(reference);
        }
      } catch {
        /* tolera erros de rede: continua a tentar */
      } finally {
        inFlight = false;
      }
    };

    const id = setInterval(tick, POLL_INTERVAL_MS);
    return () => {
      stopped = true;
      clearInterval(id);
    };
  }, [reference, polling, handlePaid]);

  // <dialog> modal: abrir no topo da página e bloquear o scroll de fundo.
  useEffect(() => {
    if (!open) return;
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
    };
  }, [open]);

  const closeModal = useCallback(() => {
    setOpen(false);
    if (!paidRef.current) {
      setRescue(true);
      sendFunnelEvent("modal_close_unpaid", reference ?? undefined);
      clearStopTimer();
      stopTimerRef.current = setTimeout(() => setPolling(false), POLL_AFTER_CLOSE_MS);
    }
    setTimeout(() => payButtonRef.current?.focus(), 0);
  }, [reference]);

  async function startCharge(retryReference?: string) {
    if (chargingRef.current) return;
    setError("");

    const cleanName = name.trim();
    if (cleanName.length < 2) {
      setError("Insere o teu nome completo para continuar.");
      return;
    }
    if (!isValidPhone(phone)) {
      setError("Número de telefone inválido. Usa o formato 9XX XXX XXX.");
      return;
    }

    chargingRef.current = true;
    setLoading(true);
    try {
      const body: Record<string, unknown> = { name: cleanName, phone, product, orderBump };
      if (affiliateToken) body.affiliateToken = affiliateToken;
      const ab = getActiveVariants();
      if (Object.keys(ab).length > 0) body.ab = ab;
      const fbp = getFbp();
      const fbc = getFbc();
      if (fbp) body.fbp = fbp;
      if (fbc) body.fbc = fbc;
      if (retryReference) body.retryReference = retryReference;
      if (resumeToken && !chargedOnceRef.current) body.resumeToken = resumeToken;

      const res = await fetch("/api/payment/charge", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body)
      });
      const payload = (await res.json().catch(() => ({}))) as {
        reference?: string;
        modalUrl?: string;
        paidReference?: string;
        error?: string;
      };
      // Este browser já pagou este produto: vai para o acesso em vez de cobrar outra vez.
      if (res.ok && payload.paidReference) {
        router.push(`/acesso?ref=${encodeURIComponent(payload.paidReference)}`);
        return;
      }
      if (!res.ok || !payload.reference || !payload.modalUrl) {
        throw new Error(payload.error ?? "Não foi possível iniciar o pagamento. Tenta outra vez.");
      }

      chargedOnceRef.current = true;
      clearStopTimer();
      setReference(payload.reference);
      setModalUrl(payload.modalUrl);
      setRescue(false);
      setPolling(true);
      setOpen(true);
      sendFunnelEvent("modal_open", payload.reference);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro inesperado. Tenta outra vez.");
    } finally {
      chargingRef.current = false;
      setLoading(false);
    }
  }

  function handlePayClick() {
    if (chargingRef.current) return;
    trackEvent("InitiateCheckout", {
      content_name: contentName,
      value: amount,
      currency: "AOA",
      payment_method: "multicaixa"
    });
    void startCharge(rescue ? (reference ?? undefined) : undefined);
  }

  function handleRetryClick() {
    if (chargingRef.current) return;
    const retryRef = reference ?? undefined;
    // O evento segue depois da cobrança, para não competir com ela (fallback JSON de dev não é atómico).
    void startCharge(retryRef).finally(() => sendFunnelEvent("rescue_retry_click", retryRef));
  }

  function openSofia() {
    window.dispatchEvent(new Event(OPEN_CHAT_EVENT));
  }

  return (
    <div className="space-y-3">
      <button ref={payButtonRef} type="button" className={BUTTON_CLASS} onClick={handlePayClick} disabled={loading}>
        <span className="pointer-events-none absolute inset-0 -translate-x-full bg-gradient-to-r from-transparent via-white/25 to-transparent transition-transform duration-[650ms] ease-in-out group-hover:translate-x-full" />
        <span className="relative">{loading ? "A preparar o pagamento..." : "Pagar com Multicaixa"}</span>
      </button>

      {error && (
        <p role="alert" className="rounded-lg border border-red-500/30 bg-red-500/[0.08] px-3 py-2 text-center text-xs text-red-300">
          {error}
        </p>
      )}

      {rescue && !open && (
        <div className="space-y-3 rounded-xl border border-white/[0.12] bg-white/[0.04] px-4 py-4 text-left">
          <p className="text-sm font-semibold text-white">Tiveste algum problema?</p>
          <ul className="space-y-1.5 text-xs leading-relaxed text-soft">
            <li>
              <strong className="text-white">Express:</strong> abre a app Multicaixa Express e aceita
            </li>
            <li>
              <strong className="text-white">Referência:</strong> paga no ATM ou na app do teu banco
            </li>
          </ul>
          <div className="flex items-start gap-2.5 rounded-lg border border-brand/20 bg-brand/[0.06] px-3 py-2.5">
            <ShieldIcon />
            <p className="text-xs font-semibold text-brand">Garantia 7 dias</p>
          </div>
          <button
            type="button"
            className={BUTTON_CLASS}
            onClick={handleRetryClick}
            disabled={loading}
          >
            <span className="relative">{loading ? "A preparar o pagamento..." : "Tentar outra vez"}</span>
          </button>
          <button type="button" onClick={openSofia} className="w-full text-center text-xs font-medium text-brandBright underline underline-offset-4">
            Falar com a Sofia
          </button>
        </div>
      )}

      {open && modalUrl && (
        <dialog
          ref={dialogRef}
          aria-labelledby="modal-pay-title"
          onCancel={e => {
            e.preventDefault();
            closeModal();
          }}
          className="fixed inset-0 m-0 h-[100dvh] max-h-none w-full max-w-none overflow-hidden bg-[#0c130e] p-0 text-white backdrop:bg-black/80 sm:m-auto sm:h-[min(760px,92dvh)] sm:max-w-md sm:rounded-2xl sm:border sm:border-white/10"
        >
          <div className="flex h-full flex-col">
            <div className="flex h-12 shrink-0 items-center justify-between border-b border-white/10 px-4">
              <h2 id="modal-pay-title" className="text-sm font-semibold">
                Pagamento Multicaixa
              </h2>
              <button
                type="button"
                aria-label="Fechar"
                onClick={closeModal}
                className="flex h-9 w-9 items-center justify-center rounded-full text-xl leading-none text-soft hover:bg-white/10 hover:text-white"
              >
                <span aria-hidden="true">×</span>
              </button>
            </div>
            <iframe
              title="Pagamento Multicaixa"
              src={modalUrl}
              allow="payment"
              sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox allow-top-navigation-by-user-activation"
              className="min-h-0 w-full flex-1 border-0 bg-white"
            />
          </div>
        </dialog>
      )}
    </div>
  );
}
