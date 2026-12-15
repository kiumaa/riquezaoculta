"use client";

import { CTA_PULSE_LIGHT } from "@/lib/cta-pulse";
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { trackEvent, getFbp, getFbc } from "@/lib/pixel";
import { getActiveVariants } from "@/lib/use-ab";
import { isValidPhone } from "@/lib/phone";
import { CURRENT_CATALOG, productNames } from "@/lib/catalog";

type Product = "ebook" | "quiz" | "ebook_upsell";
type FunnelEvent =
  | "checkout_view"
  | "modal_open"
  | "modal_close_unpaid"
  | "rescue_retry_click"
  | "modal_loaded"
  | "modal_slow";

type ModalPayProps = {
  product: Product;
  name: string;
  phone: string;
  orderBump: boolean;
  /** Segundo bump: grupo VIP do WhatsApp. O servidor recalcula o valor. */
  vipBump?: boolean;
  /** Reference do checkout principal: cobra só o grupo VIP (oferta pós-compra no /acesso). Ignora nome, telefone e bumps. */
  vipFor?: string;
  affiliateToken?: string | null;
  /** Token de retoma (?r=): segue só na primeira cobrança. */
  resumeToken?: string;
  /** A pessoa marcou a caixa de consentimento para mensagens no WhatsApp. */
  whatsappConsent?: boolean;
  /** Valor total mostrado ao cliente — usado apenas no evento de pixel (o servidor calcula o preço real). */
  amount: number;
  /** Nome do produto para o pixel (o principal do catálogo atual). Ignorado no quiz. */
  contentName?: string;
  onPaid: (reference: string) => void;
};

const POLL_INTERVAL_MS = 2500;
// Sem o iframe da WiPay carregar em 8 s, regista-se `modal_slow` (diagnóstico: janela em branco ou lenta).
const MODAL_SLOW_MS = 8000;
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

// Tema claro do checkout: verde escuro da marca com texto branco (contraste em fundo branco).
const BUTTON_CLASS =
  "inline-flex min-h-[52px] w-full items-center justify-center rounded-xl bg-[#0B7A47] px-5 py-3.5 text-[15px] font-semibold text-white shadow-[0_1px_2px_rgba(15,23,42,0.08)] transition hover:bg-[#096A3D] active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0B7A47] focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60";

export function ModalPay({ product, name, phone, orderBump, vipBump = false, vipFor, affiliateToken, resumeToken, whatsappConsent = false, amount, contentName: mainName, onPaid }: ModalPayProps) {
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

  const contentName =
    product === "quiz" ? "1M Em Uma Semana - Relatório Quiz" : (mainName ?? productNames(CURRENT_CATALOG).main);

  useEffect(() => {
    if (viewSentRef.current) return;
    viewSentRef.current = true;
    // A oferta do grupo VIP no /acesso não é uma visita ao checkout: não entra no funil.
    if (!vipFor) sendFunnelEvent("checkout_view");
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
    (paidReference: string, metaTest = false) => {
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
      // Compra de teste: o servidor manda-a para "Testar eventos"; aqui não conta como venda.
      if (!metaTest) {
        trackEvent(
          "Purchase",
          { value: amount, currency: "AOA", content_name: contentName, content_category: "Educação Financeira" },
          { eventID: `purchase_${paidReference}` }
        );
      }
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
        const data = (await res.json()) as { status?: string; metaTest?: boolean };
        if (stopped) return;
        // Só pára em "paid" (ou no limite de 10 min depois de fechar): um "failed" não é final —
        // a PayKB deixa repetir dentro da mesma cobrança e o servidor volta a verificar.
        if (data.status === "paid") {
          stopped = true;
          handlePaid(reference, data.metaTest === true);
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

  // Diagnóstico do iframe (não vemos o que a WiPay mostra lá dentro): `modal_loaded` quando carrega,
  // `modal_slow` se passarem 8 s sem carregar. O tempo = diferença para `modal_open` do mesmo checkout.
  const modalLoadedRef = useRef(false);
  useEffect(() => {
    if (!open || !modalUrl || !reference) return;
    modalLoadedRef.current = false;
    const timer = setTimeout(() => {
      if (!modalLoadedRef.current) sendFunnelEvent("modal_slow", reference);
    }, MODAL_SLOW_MS);
    return () => clearTimeout(timer);
  }, [open, modalUrl, reference]);

  const handleModalLoaded = useCallback(() => {
    if (modalLoadedRef.current) return;
    modalLoadedRef.current = true;
    if (reference) sendFunnelEvent("modal_loaded", reference);
  }, [reference]);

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
    if (!vipFor && cleanName.length < 2) {
      setError("Insere o teu nome completo para continuar.");
      return;
    }
    if (!vipFor && !isValidPhone(phone)) {
      setError("Número de telefone inválido. Usa o formato 9XX XXX XXX.");
      return;
    }

    chargingRef.current = true;
    setLoading(true);
    try {
      // Grupo VIP avulso: o servidor só precisa da reference (nome, telefone e valor vêm do checkout pago).
      const body: Record<string, unknown> = vipFor ? { vipFor } : { name: cleanName, phone, product, orderBump };
      if (vipBump && !vipFor) body.vipBump = true;
      if (affiliateToken && !vipFor) body.affiliateToken = affiliateToken;
      const ab = getActiveVariants();
      if (Object.keys(ab).length > 0) body.ab = ab;
      const fbp = getFbp();
      const fbc = getFbc();
      if (fbp) body.fbp = fbp;
      if (fbc) body.fbc = fbc;
      if (retryReference && !vipFor) body.retryReference = retryReference;
      if (resumeToken && !chargedOnceRef.current && !vipFor) body.resumeToken = resumeToken;
      if (whatsappConsent && !vipFor) body.whatsappConsent = true;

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
    void startCharge();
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
      <button
        ref={payButtonRef}
        type="button"
        className={`${BUTTON_CLASS} ${CTA_PULSE_LIGHT}`}
        onClick={rescue ? handleRetryClick : handlePayClick}
        disabled={loading}
      >
        {loading ? "A preparar o pagamento..." : rescue ? "Tentar outra vez" : "Pagar com Multicaixa"}
      </button>

      {error && (
        <p role="alert" className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 text-center text-[13px] text-[#B91C1C]">
          {error}
        </p>
      )}

      {rescue && !open && (
        <div className="space-y-3 rounded-xl border border-[#E6E8EC] bg-[#F8FAFC] px-4 py-4 text-left">
          <p className="text-sm font-semibold text-[#0F172A]">Tiveste algum problema?</p>
          <ul className="space-y-1.5 text-[13px] leading-relaxed text-[#475569]">
            <li>
              <strong className="text-[#0F172A]">Express:</strong> abre a app Multicaixa Express e aceita
            </li>
            <li>
              <strong className="text-[#0F172A]">Referência:</strong> paga no ATM ou na app do teu banco
            </li>
          </ul>
          <button type="button" onClick={openSofia} className="w-full text-center text-[13px] font-medium text-[#0B7A47] underline underline-offset-4">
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
          className="fixed inset-0 !m-0 h-[100dvh] max-h-none w-full max-w-none overflow-hidden bg-white p-0 text-[#0F172A] backdrop:bg-[#0F172A]/60 sm:!m-auto sm:h-[min(760px,92dvh)] sm:max-w-md sm:rounded-2xl sm:border sm:border-[#E6E8EC]"
        >
          <div className="flex h-full flex-col">
            <div className="flex h-12 shrink-0 items-center justify-between border-b border-[#E6E8EC] bg-white px-4">
              <h2 id="modal-pay-title" className="text-sm font-semibold">
                Pagamento Multicaixa
              </h2>
              <button
                type="button"
                aria-label="Fechar"
                onClick={closeModal}
                className="flex h-9 w-9 items-center justify-center rounded-full text-xl leading-none text-[#64748B] hover:bg-[#F1F5F9] hover:text-[#0F172A]"
              >
                <span aria-hidden="true">×</span>
              </button>
            </div>
            <iframe
              title="Pagamento Multicaixa"
              src={modalUrl}
              onLoad={handleModalLoaded}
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
