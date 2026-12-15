"use client";

import { stripEmoji } from "@/lib/no-emoji";
import { CTA_PULSE_LIGHT } from "@/lib/cta-pulse";
import { CheckIcon, ClockIcon, HeadsetIcon, MessageIcon, ShieldCheckIcon } from "@/components/ui/icons";
import { type ButtonHTMLAttributes, type PropsWithChildren, type ReactNode, type SVGProps, useEffect, useState, Suspense } from "react";
import Image from "next/image";
import { useRouter, useSearchParams } from "next/navigation";
import { useFunnelStore } from "@/lib/store/funnel-store";
import mcLogo from "@/assets/mc.png";
import mcxLogo from "@/assets/mcx.png";
import ebookCover from "@/public/images/capa-1m-plana.webp";
// Capa plana do Método (gerada por scripts/capa/render.mjs).
import riquezaCover from "@/public/images/capa-metodo-plana.webp";
// No bump fica a capa original do 1M (quadrada), que se lê melhor em 64 px.
import bumpCover1m from "@/public/capa_1m_v1.jpg";
// Capa do Grupo VIP (gerada por scripts/capa/vip.mjs).
import vipCover from "@/public/images/capa-vip.webp";

const COVERS = { guia1m: ebookCover, riqueza: riquezaCover } as const;
const QUIZ_CONTENT_NAME = "1M Em Uma Semana Relatório Quiz";
import { trackEvent, trackCustomEvent, getFbp, getFbc } from "@/lib/pixel";
import { getActiveVariants, useABVariant } from "@/lib/use-ab";
import { AB_COPY } from "@/lib/ab-copy";
import { formatPriceKz } from "@/lib/format";
import { GUARANTEE_HOW } from "@/lib/guarantee";
import { WHATSAPP_CONSENT_TEXT } from "@/lib/messaging/consent";
import { SocialProofBar } from "@/components/funnel/social-proof-bar";
import { ChatWidget } from "@/components/funnel/chat-widget";
import { ModalPay } from "@/components/checkout/modal-pay";
import { AccessLoader } from "@/components/funnel/access-loader";
import { CURRENT_CATALOG, VIP_BUMP_COPY, VIP_BUMP_NAME, checkoutCopy, isPaidForCurrentCatalog, paidCheckoutView, productNames } from "@/lib/catalog";
import dynamic from "next/dynamic";
import animationData from "@/assets/Future tech Ui.json";
import Link from "next/link";

const Lottie = dynamic(() => import("lottie-react"), { ssr: false });

type PaymentData = {
  reference: string;
  method: "express" | "reference";
  payment: {
    entity?: string;
    reference: string;
    paymentUrl?: string;
    amount: number;
    mode: "live" | "simulated";
  };
};

type UIState = "capture" | "select" | "reference_active";

export type CheckoutPrefill = {
  name: string;
  phone: string;
  product: "ebook" | "quiz" | "ebook_upsell";
  orderBump: boolean;
  vipBump?: boolean;
};

function LockIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" viewBox="0 0 24 24" {...props}>
      <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
      <path d="M7 11V7a5 5 0 0 1 10 0v4" />
    </svg>
  );
}

function CopyIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" viewBox="0 0 24 24" {...props}>
      <rect x="9" y="9" width="13" height="13" rx="2" ry="2" />
      <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
    </svg>
  );
}

function CheckSmallIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" viewBox="0 0 24 24" {...props}>
      <path d="M20 6L9 17l-5-5" />
    </svg>
  );
}

/* ── Tema claro do checkout ──
   Página de pagamento dedicada, a condizer com o terminal branco da Multicaixa.
   O resto do funil continua escuro; aqui só mudam classes e estrutura. */

function CheckoutShell({ children }: PropsWithChildren) {
  return (
    <main className="min-h-[100dvh] bg-[#F4F5F7] text-[#0F172A]">
      {/* Espaço extra no fundo para o botão flutuante da Sofia não tapar o conteúdo. */}
      <div className="mx-auto w-full max-w-md space-y-3 px-4 pb-28 pt-4">{children}</div>
    </main>
  );
}

function Card({ children, className = "" }: PropsWithChildren<{ className?: string }>) {
  return <section className={`rounded-[14px] border border-[#E6E8EC] bg-white p-4 sm:p-5 ${className}`}>{children}</section>;
}

type PayButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & { loading?: boolean; loadingText?: ReactNode };

/** Mesmo contrato do PrimaryButton do funil, com o verde escuro do checkout claro. */
function PayButton({ loading, loadingText, children, className = "", ...props }: PayButtonProps) {
  return (
    <button className={`${PAY_BUTTON_CLASS} ${className}`} {...props}>
      {loading ? loadingText || "A processar..." : children}
    </button>
  );
}

const PAY_BUTTON_CLASS =
  "inline-flex min-h-[52px] w-full items-center justify-center rounded-xl bg-[#0B7A47] px-5 py-3.5 text-[15px] font-semibold text-white shadow-[0_1px_2px_rgba(15,23,42,0.08)] transition hover:bg-[#096A3D] active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0B7A47] focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60";

const INPUT_CLASS =
  "w-full rounded-xl border border-[#D7DBE1] bg-white px-4 py-3 text-base text-[#0F172A] placeholder:text-[#94A3B8] transition focus:border-[#0B7A47] focus:outline-none focus:ring-2 focus:ring-[#0B7A47]/20";

const LABEL_CLASS = "mb-1.5 block text-[13px] font-semibold text-[#0F172A]";

/**
 * Selos de confiança, sempre no fim do cartão activo (uma vez por página).
 * Só afirmações verdadeiras: Multicaixa (os dois logótipos que temos), entrega pelo WhatsApp,
 * garantia de 7 dias (em âmbar) e apoio em português no chat.
 */
function TrustSeals() {
  const row = "flex min-h-5 items-center gap-2";
  return (
    <div className="space-y-2">
      <p className="flex items-start gap-2 rounded-lg border border-[#FDE68A] bg-[#FFFBEB] px-3 py-2 text-[12px] leading-4 text-[#92400E]">
        <ShieldCheckIcon className="h-4 w-4 shrink-0 text-[#D97706]" />
        <span>
          <strong className="font-semibold">Garantia de 7 dias.</strong> Se não gostares, devolvemos o valor pago. {GUARANTEE_HOW}
        </span>
      </p>
      <ul
        className="space-y-2 rounded-lg border border-[#E6E8EC] bg-[#F8FAFC] px-3 py-3 text-[12px] font-medium leading-4 text-[#334155]"
        aria-label="Compra segura"
      >
        <li className={row}>
          <LockIcon aria-hidden="true" className="h-4 w-4 shrink-0 text-[#0B7A47]" />
          Pagamento seguro
        </li>
        <li className={row}>
          <MessageIcon className="h-4 w-4 shrink-0 text-[#0B7A47]" />
          Acesso imediato por WhatsApp
        </li>
        <li className={row}>
          <HeadsetIcon className="h-4 w-4 shrink-0 text-[#0B7A47]" />
          Suporte em português
        </li>
      </ul>
    </div>
  );
}

/** O que acontece depois do botão, antes de o terminal de pagamento abrir (é aí que mais gente desiste). */
const PAY_STEPS = [
  "Toca em Pagar com Multicaixa. Abre-se o terminal de pagamento.",
  "Escolhe Express, com o teu número, ou Referência, para pagar no ATM ou na app do banco.",
  "No Express, abre a app Multicaixa Express e aceita o pedido. Mantém esta página aberta: o acesso aparece aqui e no teu WhatsApp."
];

function PaySteps() {
  return (
    <div className="rounded-lg border border-[#E6E8EC] bg-[#F8FAFC] px-3 py-3">
      <p className="text-[12px] font-semibold uppercase tracking-wider text-[#64748B]">Como pagar em 3 passos</p>
      <ol className="mt-2 space-y-2">
        {PAY_STEPS.map((step, i) => (
          <li key={i} className="flex items-start gap-2.5">
            <span aria-hidden="true" className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#DCFCE7] text-[12px] font-semibold text-[#0B7A47]">
              {i + 1}
            </span>
            <span className="text-[14px] leading-5 text-[#334155]">{step}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}

type PaymentContent = {
  support_label: string;
  support_cta: string;
  support_context: string;
  benefit_2: string;
  benefit_3: string;
  quick_replies: string[];
  vip_cta: string;
  vip_context_payment: string;
  vip_context_confirmed: string;
  testimonial_1_name: string; testimonial_1_text: string; testimonial_1_stars: string;
  testimonial_2_name: string; testimonial_2_text: string; testimonial_2_stars: string;
  testimonial_3_name: string; testimonial_3_text: string; testimonial_3_stars: string;
  countdown_text: string;
  order_bump_label: string;
};

// Referência válida por 24 horas
const REFERENCE_EXPIRY_HOURS = 24;

function ReferenceDeadline() {
  const [deadline, setDeadline] = useState<string>("");
  
  useEffect(() => {
    const date = new Date(Date.now() + REFERENCE_EXPIRY_HOURS * 60 * 60 * 1000);
    const formatted = date.toLocaleString("pt-PT", {
      day: "numeric",
      month: "short",
      hour: "2-digit",
      minute: "2-digit"
    });
    setDeadline(formatted);
  }, []);

  return (
    <div className="rounded-xl border border-[#E6E8EC] bg-[#F8FAFC] px-4 py-3 text-center">
      <p className="text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">Referência válida até</p>
      <p className="mt-1 text-xl font-bold tabular-nums text-[#0F172A]">
        {deadline || "Amanhã"}
      </p>
      <p className="mt-1 text-[12px] text-[#64748B]">Tens 24 horas para pagar no ATM ou Internet Banking</p>
    </div>
  );
}

function CheckoutPagamentoInner({
  initialPrices,
  content,
  produto,
  flow,
  prefill,
  resumeToken,
}: {
  initialPrices: { priceOriginal: number; pricePromo: number; priceQuiz: number; priceOrderBump: number; priceVipBump: number };
  content: PaymentContent;
  produto: Record<string, string>;
  flow: "modal" | "legacy";
  prefill?: CheckoutPrefill;
  resumeToken?: string;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const name = useFunnelStore(state => state.name);
  const whatsapp = useFunnelStore(state => state.whatsapp);
  const affiliateToken = useFunnelStore(state => state.affiliateToken);
  const paymentReference = useFunnelStore(state => state.paymentReference);
  const setPaymentReference = useFunnelStore(state => state.setPaymentReference);
  const paymentStatus = useFunnelStore(state => state.paymentStatus);
  const setPaymentStatus = useFunnelStore(state => state.setPaymentStatus);
  const quizPaid = useFunnelStore(state => state.quizPaid);
  const ebookPaid = useFunnelStore(state => state.ebookPaid);
  const ebookPaidCatalog = useFunnelStore(state => state.ebookPaidCatalog);

  const [uiState, setUiState] = useState<UIState>("select");
  const [paymentMethod, setPaymentMethod] = useState<"express" | "reference" | null>(null);
  const [expressPhone, setExpressPhone] = useState("");
  const [loading, setLoading] = useState(false);
  const [loadingMessage, setLoadingMessage] = useState("");
  const [paymentData, setPaymentData] = useState<PaymentData | null>(null);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState<"entity" | "reference" | null>(null);
  const [isFaqOpen, setIsFaqOpen] = useState(false);
  const [isHowToPayOpen, setIsHowToPayOpen] = useState(false);
  const [testimonialSlide, setTestimonialSlide] = useState(0);
  const [orderBumpChecked, setOrderBumpChecked] = useState(false);
  // Segundo bump: acesso ao grupo VIP do WhatsApp (só no fluxo modal).
  const [vipBumpChecked, setVipBumpChecked] = useState(false);
  const [countdownSeconds, setCountdownSeconds] = useState(15 * 60); // 15 min
  const [expressWaitSec, setExpressWaitSec] = useState(0); // segundos à espera do push Express

  const productParam = searchParams.get("product") as "ebook" | "quiz" | "ebook_upsell" | null;
  const product = productParam || prefill?.product || "ebook";

  // A/B teste da copy do checkout (benefícios, countdown, order bump).
  const copyVariant = useABVariant("checkout_copy");
  const c = copyVariant === "B" ? { ...content, ...AB_COPY.checkout } : content;

  // Textos do produto (nome, bump, 1.º benefício) vêm do catálogo atual e de `produto`,
  // nunca de `payment` nem da variante B, que ainda falam do 1M como principal.
  const copy = checkoutCopy(CURRENT_CATALOG, produto);
  const names = productNames(CURRENT_CATALOG);
  const contentName = product === "quiz" ? QUIZ_CONTENT_NAME : copy.mainName;

  // `ebookPaid` só conta para o catálogo atual: um comprador v1 neste browser pode comprar o v2.
  const isProductPaid = product === "quiz" ? quizPaid : isPaidForCurrentCatalog(ebookPaid, ebookPaidCatalog);

  // Ecrã de sucesso: nomes, capa e botões seguem o catálogo da COMPRA (verify), não o atual.
  // `ebookPaid` é persistido e pode ser de uma compra v1 antiga; até o verify responder, texto neutro.
  const [paidVerify, setPaidVerify] = useState<unknown>(null);
  useEffect(() => {
    if (!isProductPaid || product === "quiz" || !paymentReference) {
      setPaidVerify(null);
      return;
    }
    let cancelled = false;
    fetch(`/api/payment/verify/${encodeURIComponent(paymentReference)}`)
      .then(r => (r.ok ? r.json() : null))
      .then(d => { if (!cancelled) setPaidVerify(d); })
      .catch(() => { if (!cancelled) setPaidVerify(null); });
    return () => { cancelled = true; };
  }, [isProductPaid, product, paymentReference]);
  const paidView = paidCheckoutView(paidVerify);

  // A entrega é só uma: o /acesso. Com o pagamento confirmado, o checkout passa para lá
  // (mostra o mesmo ecrã de passagem) em vez de desenhar a sua própria entrega.
  const goToAccess = product !== "quiz" && isProductPaid && !!paymentReference;
  useEffect(() => {
    if (goToAccess && paymentReference) router.replace(`/acesso?ref=${encodeURIComponent(paymentReference)}`);
  }, [goToAccess, paymentReference, router]);

  useEffect(() => {
    if (!isProductPaid && paymentStatus === "paid") {
      console.log("[Checkout] Resetting payment status because current product is not paid.");
      setPaymentStatus("idle");
      setPaymentReference(null);
    }
  }, [product, isProductPaid, paymentStatus, setPaymentStatus, setPaymentReference]);

  const prices = {
    priceOriginal: product === "quiz" ? Math.round(initialPrices.priceQuiz * 2.5) : initialPrices.priceOriginal,
    pricePromo: product === "quiz" ? initialPrices.priceQuiz : initialPrices.pricePromo
  };

  const benefits = product === "quiz"
    ? [
        "Análise completa dos teus 4 pilares financeiros",
        "Sabotador oculto identificado e como neutralizá-lo",
        "Plano prático de 7 dias para começar hoje",
        "Micro-hábito dos 2 minutos personalizado",
        "Acesso imediato — desbloqueio automático após pagamento",
        "7 dias de garantia total ou devolução do valor"
      ]
    : [
        copy.benefit1,
        c.benefit_2,
        c.benefit_3,
        "Audiobook para ouvir em qualquer lugar",
        "Garantia de 7 dias ou dinheiro de volta"
      ];

  // Estados para captura de dados quando não existem no store
  const [captureName, setCaptureName] = useState("");
  const [capturePhone, setCapturePhone] = useState("");
  // Consentimento para mensagens no WhatsApp: desmarcado por defeito, só a pessoa o marca.
  const [waConsent, setWaConsent] = useState(false);
  const [hasStoredData, setHasStoredData] = useState(false);
  const setStoreName = useFunnelStore(state => state.setName);
  const setStoreWhatsapp = useFunnelStore(state => state.setWhatsapp);

  // Preencher campos de captura se dados existirem no localStorage
  useEffect(() => {
    if (name || whatsapp) return; // Já temos dados no store
    
    try {
      const stored = localStorage.getItem("ro-v2-funnel");
      if (stored) {
        const parsed = JSON.parse(stored);
        if (parsed.state?.name) {
          setCaptureName(parsed.state.name);
          setHasStoredData(true);
        }
        if (parsed.state?.whatsapp) {
          // Remover prefixo +244 se existir
          const phone = parsed.state.whatsapp.replace(/^\+?244/, "");
          setCapturePhone(phone);
        }
      }
    } catch (e) {
      console.error("[Checkout] Erro ao ler dados:", e);
    }
  }, [name, whatsapp]);

  useEffect(() => {
    // Visualização do checkout (custom) — o InitiateCheckout passou para o clique real de pagamento
    trackCustomEvent("ViewCheckout", {
      content_name: contentName,
      value: prices.pricePromo,
      currency: "AOA"
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [product, prices.pricePromo]);

  // Countdown timer tick
  useEffect(() => {
    const t = setInterval(() => setCountdownSeconds(s => Math.max(0, s - 1)), 1000);
    return () => clearInterval(t);
  }, []);

  // Conta o tempo à espera do push Express, para oferecer um escape se a notificação não chegar.
  useEffect(() => {
    if (uiState !== "reference_active" || paymentData?.method !== "express") {
      setExpressWaitSec(0);
      return;
    }
    const t = setInterval(() => setExpressWaitSec(s => s + 1), 1000);
    return () => clearInterval(t);
  }, [uiState, paymentData?.method]);
  const cdHh = String(Math.floor(countdownSeconds / 3600)).padStart(2, "0");
  const cdMm = String(Math.floor((countdownSeconds % 3600) / 60)).padStart(2, "0");
  const cdSs = String(countdownSeconds % 60).padStart(2, "0");

  const ORDER_BUMP_PRICE = initialPrices.priceOrderBump;
  const VIP_BUMP_PRICE = initialPrices.priceVipBump;
  const showVipBump = flow === "modal" && product !== "quiz";
  const vipBumpOn = showVipBump && vipBumpChecked;
  const totalPrice = prices.pricePromo + (orderBumpChecked ? ORDER_BUMP_PRICE : 0) + (vipBumpOn ? VIP_BUMP_PRICE : 0);

  const checkoutTestimonials = [
    { name: content.testimonial_1_name, text: content.testimonial_1_text, stars: Number(content.testimonial_1_stars) || 5 },
    { name: content.testimonial_2_name, text: content.testimonial_2_text, stars: Number(content.testimonial_2_stars) || 5 },
    { name: content.testimonial_3_name, text: content.testimonial_3_text, stars: Number(content.testimonial_3_stars) || 5 },
  ];

  useEffect(() => {
    const t = setInterval(() => setTestimonialSlide(s => (s + 1) % checkoutTestimonials.length), 4000);
    return () => clearInterval(t);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Tentar recuperar dados do localStorage/Zustand na montagem
  useEffect(() => {
    // Se já temos dados, não precisamos fazer nada
    if (name && whatsapp) return;
    
    // Tentar recuperar do localStorage directamente (backup)
    try {
      const stored = localStorage.getItem("ro-v2-funnel");
      if (stored) {
        const parsed = JSON.parse(stored);
        if (parsed.state?.name && parsed.state?.whatsapp) {
          console.log("[Checkout] Recuperando dados do localStorage");
          setStoreName(parsed.state.name);
          setStoreWhatsapp(parsed.state.whatsapp);
          // Não mudamos o uiState aqui, o useEffect abaixo vai detectar os dados
        }
      }
    } catch (e) {
      console.error("[Checkout] Erro ao recuperar dados:", e);
    }
  }, [name, whatsapp, setStoreName, setStoreWhatsapp]);

  useEffect(() => {
    // Returned from KB Agency hosted payment page — do NOT trust the redirect alone.
    // Set reference and let the polling useEffect verify status in DB.
    if (searchParams.get("success") === "true") {
      const ref = searchParams.get("ref");
      if (ref) setPaymentReference(ref);
      setPaymentStatus("pending"); // will be updated by polling
      return;
    }
    // Se não temos dados do utilizador, mostrar formulário de captura em vez de redirecionar
    if ((!name || !whatsapp) && !prefill) {
      setUiState("capture");
    }
  }, [name, prefill, router, searchParams, setPaymentReference, setPaymentStatus, whatsapp]);

  // Poll for payment status - verificação imediata + polling a cada 2s
  useEffect(() => {
    if (!paymentReference || paymentStatus === "paid") return;

    let pollCount = 0;
    const maxPolls = 450; // ~30 minutos (450 * 4s) — a referência pode ser paga bem depois do countdown

    const checkStatus = async () => {
      try {
        const res = await fetch(`/api/payment/status/${paymentReference}`);
        if (!res.ok) return;

        const data = await res.json();
        if (data.status === "paid") {
          setPaymentStatus("paid");
          if (product === "quiz") {
            useFunnelStore.getState().setQuizPaid(true);
          } else {
            useFunnelStore.getState().setEbookPaid(true, CURRENT_CATALOG);
          }
          if (!data.metaTest) trackEvent("Purchase", {
            value: data.amount || prices.pricePromo,
            currency: "AOA",
            content_name: product === "quiz" ? "1M Em Uma Semana - Relatório Quiz" : copy.mainName,
            content_category: "Educação Financeira"
          }, {
            eventID: `purchase_${paymentReference}`
          });
          return true; // Stop polling
        }
        if (data.status === "failed") {
          setPaymentStatus("failed");
          // Tirar o utilizador do spinner: mostrar o motivo da KB (se houver) e voltar à escolha de método.
          setError(typeof data.message === "string" && data.message
            ? data.message
            : "O pagamento não foi confirmado (recusado ou expirado). Tenta novamente ou escolhe outro método.");
          setPaymentReference(null);
          setUiState("select");
          return true; // Stop polling
        }
      } catch (err) {
        console.error("[Payment Polling] Error:", err);
      }
      return false;
    };

    // Verificação imediata ao montar
    checkStatus();

    const interval = setInterval(async () => {
      pollCount++;
      if (pollCount > maxPolls) {
        clearInterval(interval);
        console.log("[Payment Polling] Max polls reached");
        return;
      }
      const shouldStop = await checkStatus();
      if (shouldStop) clearInterval(interval);
    }, 4000); // 4s — alinhado com a recomendação da KB (3-5s)

    return () => clearInterval(interval);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paymentReference, paymentStatus, setPaymentStatus]);

  // Retoma (?r=): preenche nome, telefone e order bump a partir do checkout original (só no fluxo modal).
  // Declarado depois dos efeitos que leem o localStorage para prevalecer sobre eles.
  useEffect(() => {
    if (flow !== "modal" || !prefill) return;
    setStoreName(prefill.name);
    setStoreWhatsapp(prefill.phone);
    setOrderBumpChecked(prefill.orderBump);
    setVipBumpChecked(prefill.vipBump === true);
  }, [flow, prefill, setStoreName, setStoreWhatsapp]);

  async function createSession(method: "express" | "reference") {
    setError("");
    setLoading(true);
    setPaymentStatus("pending");

    // Intenção real de pagamento — InitiateCheckout dispara no clique, não no pageview
    trackEvent("InitiateCheckout", {
      content_name: contentName,
      value: totalPrice,
      currency: "AOA",
      payment_method: method
    });

    // Mensagens progressivas para Express (demora ~10-12s)
    let messageInterval: NodeJS.Timeout | null = null;
    if (method === "express") {
      const messages = [
        "A contactar Multicaixa Express...",
        "A enviar notificação para o teu telemóvel...",
        "A aguardar resposta do banco...",
        "Quase pronto..."
      ];
      let msgIndex = 0;
      setLoadingMessage(messages[0]);
      messageInterval = setInterval(() => {
        msgIndex = (msgIndex + 1) % messages.length;
        setLoadingMessage(messages[msgIndex]);
      }, 3000); // Muda a cada 3 segundos
    } else {
      setLoadingMessage("A gerar referência...");
    }

    try {
      // MCX Express uses dedicated route pinned to Vercel Cape Town (cpt1) region
      // to ensure South African IP for KB Agency APIx compatibility
      const endpoint = method === "express" ? "/api/payment/express" : "/api/payment/session";
      const body: Record<string, unknown> = { name, phone: whatsapp, product };
      if (method === "express") body.expressPhone = expressPhone;
      if (method === "reference") body.method = "reference";
      if (affiliateToken) body.affiliateToken = affiliateToken;
      if (orderBumpChecked) body.orderBump = ORDER_BUMP_PRICE;
      const ab = getActiveVariants();
      if (Object.keys(ab).length > 0) body.ab = ab;
      const fbp = getFbp();
      const fbc = getFbc();
      if (fbp) body.fbp = fbp;
      if (fbc) body.fbc = fbc;

      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body)
      });

      const payload = await res.json();

      if (!res.ok) {
        throw new Error(payload.error ?? "Não foi possível iniciar o pagamento");
      }

      setPaymentReference(payload.reference);
      setPaymentData(payload as PaymentData);
      setUiState("reference_active");

      // Fire AddPaymentInfo event to pixel
      trackEvent("AddPaymentInfo", { 
        payment_method: method, 
        content_name: contentName
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro inesperado");
      setPaymentStatus("failed");
    } finally {
      if (messageInterval) clearInterval(messageInterval);
      setLoading(false);
      setLoadingMessage("");
    }
  }

  function copyToClipboard(text: string, field: "entity" | "reference") {
    navigator.clipboard.writeText(text).then(() => {
      setCopied(field);
      setTimeout(() => setCopied(null), 2000);
    });
  }

  function resetMethod() {
    setUiState("select");
    setError("");
    setExpressPhone("");
    setPaymentData(null);
    setPaymentReference(null);
    setPaymentStatus("idle");
    setPaymentMethod(null);
  }

  // Função para validar e salvar dados capturados
  function handleCaptureSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");

    const cleanName = captureName.trim();
    if (cleanName.length < 2) {
      setError("Insere o teu nome completo");
      return;
    }

    const phoneRegex = /^\d{9,15}$/;
    const cleanPhone = capturePhone.replace(/\D/g, "");
    if (!phoneRegex.test(cleanPhone)) {
      setError("Número de telefone inválido. Usa formato: 9XX XXX XXX");
      return;
    }

    // Salvar no store e continuar
    setStoreName(cleanName);
    setStoreWhatsapp(`244${cleanPhone}`);
    setUiState("select");
    
    // Enviar lead para API (non-blocking)
    fetch("/api/leads", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: cleanName,
        phone: `244${cleanPhone}`,
        source: "checkout-direct",
      }),
    }).catch(() => {});
  }

  /* ── Estado: pagamento confirmado ── */
  if (goToAccess) return <AccessLoader />;
  if (isProductPaid) {
    const isQuiz = product === "quiz";
    return (
      <CheckoutShell>
        <Card>
          <div className="space-y-6 text-center">
            <div className="space-y-2">
              <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[#DCFCE7] text-[#0B7A47]">
                <CheckSmallIcon className="h-6 w-6" />
              </span>
              <p className="text-[12px] font-semibold uppercase tracking-[0.16em] text-[#0B7A47]">
                {isQuiz ? "Análise Desbloqueada" : "Acesso libertado"}
              </p>
              <h1 className="text-2xl font-semibold leading-tight text-[#0F172A] sm:text-3xl">
                {isQuiz ? "Relatório Desbloqueado!" : paidView.heading}
              </h1>
              <p className="text-sm leading-relaxed text-[#64748B]">
                {isQuiz
                  ? "Parabéns! O teu pagamento foi confirmado e a tua análise financeira está 100% libertada."
                  : "O teu pagamento foi confirmado. Faz o download do guia."}
              </p>
            </div>

            {(isQuiz || paidView.mainCover) && (
              <div className="mx-auto w-40 sm:w-48">
                {isQuiz ? (
                  <div className="mx-auto h-40 w-40">
                    <Lottie animationData={animationData} loop={true} />
                  </div>
                ) : paidView.mainCover ? (
                  <Image src={COVERS[paidView.mainCover]} alt="" className="w-full rounded-lg object-contain drop-shadow-[0_16px_32px_rgba(15,23,42,0.18)]" />
                ) : null}
              </div>
            )}

            <div className="mx-auto w-full max-w-sm space-y-3">
              {isQuiz ? (
                <Link href="/diagnostico" className={PAY_BUTTON_CLASS}>
                  FAZER O DIAGNÓSTICO
                </Link>
              ) : paymentReference ? (
                <>
                  {/* Sem `item`: o servidor serve o principal do catálogo desta compra. */}
                  <a href={`/api/download/${encodeURIComponent(paymentReference)}`} className={`${PAY_BUTTON_CLASS} gap-2`}>
                    <svg className="h-4 w-4" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" viewBox="0 0 24 24">
                      <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>
                      <polyline points="7 10 12 15 17 10"/>
                      <line x1="12" y1="15" x2="12" y2="3"/>
                    </svg>
                    {paidView.mainLabel}
                  </a>
                  {[...(paidView.bump ? [paidView.bump] : []), ...paidView.extras].map(extra => (
                    <a
                      key={extra.id}
                      href={`/api/download/${encodeURIComponent(paymentReference)}?item=${extra.id}`}
                      className="inline-flex min-h-[52px] w-full items-center justify-center gap-2 rounded-xl border border-[#0B7A47] bg-white px-5 py-3.5 text-[15px] font-semibold text-[#0B7A47] transition hover:bg-[#F0FBF5]"
                    >
                      <svg className="h-4 w-4" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" viewBox="0 0 24 24">
                        <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>
                        <polyline points="7 10 12 15 17 10"/>
                        <line x1="12" y1="15" x2="12" y2="3"/>
                      </svg>
                      {extra.label}
                    </a>
                  ))}
                </>
              ) : null}

            </div>
          </div>
        </Card>
      </CheckoutShell>
    );
  }

  return (
    <CheckoutShell>
      <ChatWidget quickReplies={content.quick_replies} pricePromo={prices.pricePromo} />

      {/* Social proof: barra discreta junto ao topo */}
      <SocialProofBar variant="light" />

      {/* ── Resumo da compra ── */}
      <Card>
        <div className="space-y-1">
          {product === "quiz" ? (
            <>
              <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#0B7A47]">ANÁLISE COMPLETA DESBLOQUEADA</p>
              <h1 className="text-[22px] font-semibold leading-tight text-[#0F172A]">
                {uiState === "select" ? "Desbloquear Análise" : "Finalizar Pagamento"}
              </h1>
              <p className="text-[13px] leading-relaxed text-[#64748B]">
                O teu diagnóstico financeiro está pronto. Só precisas de confirmar o pagamento para ver tudo.
              </p>
            </>
          ) : (
            <>
              <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#0B7A47]">Passo 5 de 5</p>
              <h1 className="text-[22px] font-semibold leading-tight text-[#0F172A]">
                {uiState === "select" ? "Garantir acesso agora" : "Finalizar pagamento"}
              </h1>
              <p className="text-[13px] text-[#64748B]">Resumo da tua compra</p>
            </>
          )}
        </div>

        <div className="mt-4 flex items-center gap-3">
          <div className="flex w-14 shrink-0 items-center justify-center">
            {product === "quiz" ? (
              <div className="h-10 w-10">
                <Lottie animationData={animationData} loop={true} />
              </div>
            ) : (
              <Image src={COVERS[copy.mainCover]} alt={copy.mainName} className="w-full rounded-md object-contain" />
            )}
          </div>
          <p className="min-w-0 flex-1 text-[15px] font-semibold leading-snug text-[#0F172A]">
            {product === "quiz" ? "Desbloqueio: Relatório Financeiro Completo" : copy.mainName}
          </p>
        </div>

        <dl className="mt-4 space-y-2 border-t border-[#E6E8EC] pt-3 text-[14px]">
          <div className="flex items-center justify-between gap-3">
            <dt className="text-[#64748B]">Subtotal</dt>
            <dd className="flex items-center gap-2">
              <span className="sr-only">Preço original </span>
              <span className="text-[#94A3B8] line-through">{formatPriceKz(prices.priceOriginal)}</span>
              <span className="text-[#0F172A]">{formatPriceKz(prices.pricePromo)}</span>
            </dd>
          </div>
          {orderBumpChecked && product !== "quiz" && (
            <div className="flex items-center justify-between gap-3">
              <dt className="min-w-0 truncate text-[#64748B]">{names.bump}</dt>
              <dd className="shrink-0 text-[#0F172A]">+{formatPriceKz(ORDER_BUMP_PRICE)}</dd>
            </div>
          )}
          {vipBumpOn && (
            <div className="flex items-center justify-between gap-3">
              <dt className="min-w-0 truncate text-[#64748B]">{VIP_BUMP_NAME}</dt>
              <dd className="shrink-0 text-[#0F172A]">+{formatPriceKz(VIP_BUMP_PRICE)}</dd>
            </div>
          )}
          <div className="flex items-center justify-between gap-3 border-t border-[#E6E8EC] pt-3">
            <dt className="text-[16px] font-semibold text-[#0F172A]">Total</dt>
            <dd className="text-[18px] font-bold tabular-nums text-[#0F172A]">{formatPriceKz(totalPrice)}</dd>
          </div>
        </dl>

        {/* FAQ Toggle */}
        <button
          type="button"
          onClick={() => setIsFaqOpen(true)}
          className="mt-3 flex items-center gap-1 text-[13px] font-medium text-[#0B7A47] transition hover:underline"
        >
          O que acontece depois de pagar?
          <svg className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M9 5l7 7-7 7" />
          </svg>
        </button>
      </Card>

      {/* ── Countdown: urgência em vermelho (docs/design/regras-visuais.md) ── */}
      {uiState !== "reference_active" && countdownSeconds > 0 && (
        <div
          role="timer"
          className="flex min-h-[44px] items-center justify-between gap-3 rounded-[12px] border border-[#FECACA] bg-[#FEF2F2] px-4 py-2 text-[#B91C1C] animate-in fade-in duration-300"
        >
          <p className="flex min-w-0 items-center gap-2 text-[13px] font-medium leading-5 min-[380px]:text-[14px]">
            <ClockIcon className="h-4 w-4 shrink-0" />
            <span className="truncate">{c.countdown_text.replace(/:\s*$/, "")}</span>
          </p>
          <p className="shrink-0 text-[16px] font-bold tabular-nums">
            {cdHh !== "00" ? `${cdHh}:` : ""}{cdMm}:{cdSs}
          </p>
        </div>
      )}

      {/* ── Order Bump (produto do bump do catálogo atual) ── */}
      {uiState !== "reference_active" && product !== "quiz" && (
        <div className="animate-in fade-in slide-in-from-bottom-2 duration-300">
          <label
            htmlFor="order-bump"
            className={`flex cursor-pointer items-start gap-3 rounded-[14px] border-2 border-dashed p-3.5 transition-colors ${
              orderBumpChecked ? "border-[#0B7A47] bg-[#E6F7EE]" : "border-[#7CCBA0] bg-[#F0FBF5] hover:border-[#0B7A47]"
            }`}
          >
            {/* Indicador (checkbox) */}
            <div
              className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-md border-2 transition ${
                orderBumpChecked ? "border-[#0B7A47] bg-[#0B7A47] text-white" : "border-[#0B7A47]/60 bg-white"
              }`}
            >
              {orderBumpChecked && <CheckSmallIcon className="h-4 w-4" />}
            </div>
            <input
              id="order-bump"
              type="checkbox"
              checked={orderBumpChecked}
              onChange={(e) => setOrderBumpChecked(e.target.checked)}
              className="sr-only"
            />

            {/* Conteúdo */}
            <div className="min-w-0 flex-1 text-left">
              <span className="inline-flex items-center rounded-full bg-[#DCFCE7] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[#0B7A47]">
                {c.order_bump_label} · +{formatPriceKz(ORDER_BUMP_PRICE)}
              </span>
              <p className="mt-1.5 text-[15px] font-semibold leading-snug text-[#0F172A]">
                {copy.bumpTitle.replace("{preço}", formatPriceKz(ORDER_BUMP_PRICE))}
              </p>
              <p className="mt-0.5 text-[13px] leading-snug text-[#475569]">
                {copy.bumpSubtitle.replace("{preço}", formatPriceKz(ORDER_BUMP_PRICE))}
              </p>
            </div>

            {/* Capa do produto do bump */}
            <div className="h-16 w-16 shrink-0 overflow-hidden rounded-lg">
              <Image
                src={copy.bumpCover === "guia1m" ? bumpCover1m : COVERS[copy.bumpCover]}
                alt={names.bump}
                sizes="64px"
                className="h-full w-full object-cover"
              />
            </div>
          </label>
          {orderBumpChecked && !vipBumpOn && (
            <p className="mt-1.5 text-center text-[12px] text-[#0B7A47]">Total: {formatPriceKz(totalPrice)}</p>
          )}
        </div>
      )}

      {/* ── Segundo bump: grupo VIP do WhatsApp ── */}
      {uiState !== "reference_active" && showVipBump && (
        <div className="animate-in fade-in slide-in-from-bottom-2 duration-300">
          <label
            htmlFor="order-bump-vip"
            className={`flex cursor-pointer items-start gap-3 rounded-[14px] border-2 border-dashed p-3.5 transition-colors ${
              vipBumpChecked ? "border-[#0B7A47] bg-[#E6F7EE]" : "border-[#7CCBA0] bg-[#F0FBF5] hover:border-[#0B7A47]"
            }`}
          >
            <div
              className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-md border-2 transition ${
                vipBumpChecked ? "border-[#0B7A47] bg-[#0B7A47] text-white" : "border-[#0B7A47]/60 bg-white"
              }`}
            >
              {vipBumpChecked && <CheckSmallIcon className="h-4 w-4" />}
            </div>
            <input
              id="order-bump-vip"
              type="checkbox"
              checked={vipBumpChecked}
              onChange={(e) => setVipBumpChecked(e.target.checked)}
              className="sr-only"
            />

            <div className="min-w-0 flex-1 text-left">
              <span className="inline-flex items-center rounded-full bg-[#DCFCE7] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[#0B7A47]">
                {VIP_BUMP_COPY.label} · +{formatPriceKz(VIP_BUMP_PRICE)}
              </span>
              <p className="mt-1.5 text-[15px] font-semibold leading-snug text-[#0F172A]">{VIP_BUMP_COPY.title}</p>
              <p className="mt-0.5 text-[13px] leading-snug text-[#475569]">{VIP_BUMP_COPY.subtitle}</p>
            </div>

            {/* Capa do Grupo VIP */}
            <div className="h-16 w-16 shrink-0 overflow-hidden rounded-lg">
              <Image src={vipCover} alt={VIP_BUMP_COPY.title} sizes="64px" className="h-full w-full object-cover" />
            </div>
          </label>
          {vipBumpChecked && (
            <p className="mt-1.5 text-center text-[12px] text-[#0B7A47]">Total: {formatPriceKz(totalPrice)}</p>
          )}
        </div>
      )}

      {/* ── Estado: Capturar dados ── */}
      {uiState === "capture" && (
        <Card className="animate-in fade-in slide-in-from-bottom-2 duration-300">
          <div className="space-y-2">
            <h2 className="text-[16px] font-semibold text-[#0F172A]">Preenche os teus dados para continuar</h2>
            {hasStoredData && (
              <div className="rounded-lg border border-[#BBE5CD] bg-[#F0FBF5] px-3 py-2">
                <p className="flex items-start gap-1.5 text-[12px] text-[#0B7A47]">
                  <CheckIcon className="mt-px h-3.5 w-3.5 shrink-0" />
                  Recuperámos os teus dados do quiz. Verifica se estão correctos e continua.
                </p>
              </div>
            )}
          </div>
          <form onSubmit={handleCaptureSubmit} className="mt-3 space-y-3 text-left">
            <div>
              <label className={LABEL_CLASS}>
                Nome completo
              </label>
              <input
                type="text"
                value={captureName}
                onChange={(e) => setCaptureName(e.target.value)}
                placeholder="Como te chamas?"
                className={INPUT_CLASS}
                autoFocus
              />
            </div>
            <div>
              <label className={LABEL_CLASS}>
                WhatsApp / Telefone
              </label>
              <input
                type="tel"
                value={capturePhone}
                onChange={(e) => setCapturePhone(e.target.value)}
                placeholder="9XX XXX XXX"
                className={INPUT_CLASS}
              />
              <p className="mt-1.5 text-[12px] text-[#64748B]">
                Usamos para enviar a confirmação e acesso ao material.
              </p>
            </div>
            {error ? <p className="text-sm text-[#B91C1C]">{error}</p> : null}
            <PayButton type="submit" className={CTA_PULSE_LIGHT}>
              CONTINUAR →
            </PayButton>
          </form>
          <div className="mt-4">
            <TrustSeals />
          </div>
        </Card>
      )}

      {/* ── Estado: pagamento por modal PayKB (fluxo "modal") ── */}
      {uiState === "select" && flow === "modal" && (
        <Card className="space-y-3">
          <div className="flex items-center gap-2">
            <Image src={mcxLogo} alt="Multicaixa Express" className="h-7 w-auto" />
            <Image src={mcLogo} alt="Referência Multicaixa" className="h-7 w-auto" />
            <p className="text-[13px] text-[#64748B]">Express ou Referência</p>
          </div>
          <PaySteps />
          {/* Consentimento antes do botão: toda a gente passa aqui (quem vem do diagnóstico salta o formulário). */}
          <label className="flex min-h-11 cursor-pointer items-start gap-3 py-1">
            <input
              type="checkbox"
              checked={waConsent}
              onChange={(e) => setWaConsent(e.target.checked)}
              className="mt-px h-5 w-5 shrink-0 cursor-pointer rounded accent-[#0B7A47] [color-scheme:light]"
            />
            <span className="text-[12px] leading-5 text-[#475569]">{WHATSAPP_CONSENT_TEXT}</span>
          </label>
          <ModalPay
            product={product}
            contentName={product === "quiz" ? undefined : copy.mainName}
            name={name}
            phone={whatsapp}
            orderBump={orderBumpChecked}
            vipBump={vipBumpOn}
            affiliateToken={affiliateToken}
            resumeToken={resumeToken}
            whatsappConsent={waConsent}
            amount={totalPrice}
            onPaid={reference => {
              setPaymentReference(reference);
              setPaymentStatus("paid");
              if (product === "quiz") {
                useFunnelStore.getState().setQuizPaid(true);
              } else {
                useFunnelStore.getState().setEbookPaid(true, CURRENT_CATALOG);
              }
              // O efeito goToAccess leva ao /acesso; o quiz mostra o seu ecrã aqui.
            }}
          />
          <TrustSeals />
        </Card>
      )}

      {/* ── Estado: Selecionar método ── */}
      {uiState === "select" && flow !== "modal" && (
        <Card className="space-y-3">
          {/* Título de seleção */}
          <h2 className="text-[16px] font-semibold text-[#0F172A]">
            Escolhe o método de pagamento
          </h2>

          {/* Opção: Multicaixa Express */}
          <button
            type="button"
            onClick={() => setPaymentMethod("express")}
            className={`flex w-full items-center gap-4 rounded-xl border p-4 text-left transition-all ${
              paymentMethod === "express"
                ? "border-[#0B7A47] bg-[#F0FBF5] ring-1 ring-[#0B7A47]"
                : "border-[#E6E8EC] bg-white hover:border-[#CBD5E1]"
            }`}
          >
            <div className="flex h-10 w-10 shrink-0 items-center justify-center">
              <Image src={mcxLogo} alt="Multicaixa Express" className="w-full" />
            </div>
            <div className="flex-1">
              <p className="text-sm font-semibold text-[#0F172A]">Multicaixa Express</p>
              <p className="mt-0.5 text-[12px] text-[#64748B]">Pagamento direto no teu telemóvel</p>
            </div>
            <div className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full ${
              paymentMethod === "express" ? "bg-[#0B7A47] text-white" : "border border-[#CBD5E1]"
            }`}>
              {paymentMethod === "express" && <CheckSmallIcon className="h-4 w-4" />}
            </div>
          </button>

          {/* Opção: Referência */}
          <button
            type="button"
            onClick={() => setPaymentMethod("reference")}
            className={`flex w-full items-center gap-4 rounded-xl border p-4 text-left transition-all ${
              paymentMethod === "reference"
                ? "border-[#0B7A47] bg-[#F0FBF5] ring-1 ring-[#0B7A47]"
                : "border-[#E6E8EC] bg-white hover:border-[#CBD5E1]"
            }`}
          >
            <div className="flex h-10 w-10 shrink-0 items-center justify-center">
              <Image src={mcLogo} alt="Pagamento por Referência" className="w-full" />
            </div>
            <div className="flex-1">
              <p className="text-sm font-semibold text-[#0F172A]">Referência Multicaixa</p>
              <p className="mt-0.5 text-[12px] text-[#64748B]">ATM ou Internet Banking</p>
            </div>
            <div className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full ${
              paymentMethod === "reference" ? "bg-[#0B7A47] text-white" : "border border-[#CBD5E1]"
            }`}>
              {paymentMethod === "reference" && <CheckSmallIcon className="h-4 w-4" />}
            </div>
          </button>

          {/* Formulário Express */}
          {paymentMethod === "express" && (
            <div className="space-y-4 pt-2 animate-in fade-in slide-in-from-bottom-2 duration-300">
              <div>
                <label className={`${LABEL_CLASS} text-left`}>
                  Número do telemóvel (Multicaixa Express)
                </label>
                <input
                  type="tel"
                  value={expressPhone}
                  onChange={(e) => setExpressPhone(e.target.value)}
                  placeholder="9XX XXX XXX"
                  className={INPUT_CLASS}
                />
                <p className="mt-1.5 text-left text-[12px] text-[#64748B]">
                  Vais receber uma notificação no Multicaixa Express para aprovar o pagamento.
                </p>
              </div>

              <PayButton
                onClick={() => createSession("express")}
                loading={loading}
                loadingText={
                  <span className="flex items-center justify-center gap-2">
                    <span className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white" />
                    {loadingMessage || "A processar..."}
                  </span>
                }
                disabled={!expressPhone || expressPhone.length < 9}
                className={loading ? "" : CTA_PULSE_LIGHT}
              >
                PAGAR COM EXPRESS
              </PayButton>
            </div>
          )}

          {/* Formulário Referência */}
          {paymentMethod === "reference" && (
            <div className="space-y-4 pt-2 animate-in fade-in slide-in-from-bottom-2 duration-300">
              <PayButton
                onClick={() => createSession("reference")}
                loading={loading}
                className={loading ? "" : CTA_PULSE_LIGHT}
                loadingText={loadingMessage || "A gerar referência..."}
              >
                GERAR REFERÊNCIA
              </PayButton>
            </div>
          )}

          <div className="pt-2">
            <TrustSeals />
          </div>
        </Card>
      )}

      {/* ── Estado: Pagamento activo ── */}
      {uiState === "reference_active" && paymentData && (
        <Card className="space-y-3 text-left">
          {/* Valor */}
          <div className="rounded-xl border border-[#E6E8EC] bg-[#F8FAFC] px-4 py-4 text-center">
            <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#64748B]">Valor a pagar</p>
            <p className="mt-1 text-4xl font-bold leading-none tabular-nums text-[#0F172A]">
              {formatPriceKz(paymentData.payment.amount)}
            </p>
          </div>

          {/* Multicaixa Express: Animacao de espera */}
          {paymentData.method === "express" ? (
            <div className="space-y-4 rounded-xl border border-[#E6E8EC] bg-white px-6 py-6 text-center">
              <div className="flex items-center justify-center gap-2">
                <Image src={mcxLogo} alt="Multicaixa Express" className="h-6 w-auto" />
                <span className="text-sm font-semibold text-[#0F172A]">Multicaixa Express</span>
              </div>

              {/* Spinner animado */}
              <div className="flex justify-center">
                <div className="relative h-12 w-12">
                  <div className="absolute inset-0 rounded-full border-2 border-[#0B7A47]/20" />
                  <div className="absolute inset-0 animate-spin rounded-full border-2 border-[#0B7A47] border-t-transparent" />
                </div>
              </div>

              <div className="space-y-1">
                <p className="text-sm font-semibold text-[#0F172A]">A aguardar confirmação...</p>
                <p className="text-[13px] leading-relaxed text-[#64748B]">
                  Abre a app do Multicaixa Express no teu telemóvel e confirma o pagamento.
                </p>
              </div>

              <div className="space-y-2">
                <div className="rounded-lg bg-[#F1F5F9] px-3 py-2">
                  <p className="text-[12px] text-[#64748B]">
                    Ref: <span className="font-mono text-[#0F172A]">{paymentData.payment.reference}</span>
                  </p>
                </div>
                <p className="text-[12px] font-medium text-[#0B7A47]">
                  Tens até 5 minutos para confirmar
                </p>
              </div>

              {/* Escape se a notificação não chegar (push Express pode estar indisponível) */}
              {expressWaitSec >= 45 && (
                <div className="mt-1 space-y-2 border-t border-[#E6E8EC] pt-3 animate-in fade-in duration-300">
                  <p className="text-[12px] leading-relaxed text-[#475569]">
                    Não recebeste a notificação no telemóvel? O Multicaixa Express pode estar indisponível neste momento.
                  </p>
                  <button
                    type="button"
                    onClick={resetMethod}
                    className="inline-flex w-full items-center justify-center rounded-xl border border-[#0B7A47] bg-white px-4 py-2.5 text-[13px] font-semibold text-[#0B7A47] transition hover:bg-[#F0FBF5]"
                  >
                    Pagar por Referência (ATM / Internet Banking) →
                  </button>
                </div>
              )}
            </div>
          ) : (
            /* Referência: mostrar entidade + referência */
            <>
              {paymentData.payment.paymentUrl ? (
                <>
                  <p className="text-center text-sm text-[#475569]">
                    Clica no botão abaixo para pagar por ATM, Internet Banking ou Multicaixa Express.
                  </p>
                  <a href={paymentData.payment.paymentUrl} className={`${PAY_BUTTON_CLASS} ${CTA_PULSE_LIGHT}`}>
                    PROSSEGUIR PARA PAGAMENTO →
                  </a>
                </>
              ) : (
                /* Fallback: mostrar entidade + referência directamente */
                <>
                  {paymentData.payment.entity && (
                    <div className="flex items-center justify-between rounded-xl border border-[#E6E8EC] bg-[#F8FAFC] px-4 py-3">
                      <div>
                        <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#64748B]">Entidade</p>
                        <p className="mt-0.5 text-2xl font-semibold tabular-nums text-[#0F172A]">{paymentData.payment.entity}</p>
                      </div>
                      <button type="button" onClick={() => copyToClipboard(paymentData.payment.entity ?? "", "entity")} aria-label="Copiar entidade" className="ml-3 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#E6E8EC] bg-white text-[#64748B] transition hover:border-[#0B7A47] hover:text-[#0B7A47]">
                        {copied === "entity" ? <CheckSmallIcon className="h-4 w-4 text-[#0B7A47]" /> : <CopyIcon className="h-4 w-4" />}
                      </button>
                    </div>
                  )}
                  <div className="flex items-center justify-between rounded-xl border border-[#E6E8EC] bg-[#F8FAFC] px-4 py-3">
                    <div>
                      <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#64748B]">Referência</p>
                      <p className="mt-0.5 text-2xl font-semibold tracking-widest tabular-nums text-[#0F172A]">{paymentData.payment.reference}</p>
                    </div>
                    <button type="button" onClick={() => copyToClipboard(paymentData.payment.reference, "reference")} aria-label="Copiar referência" className="ml-3 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#E6E8EC] bg-white text-[#64748B] transition hover:border-[#0B7A47] hover:text-[#0B7A47]">
                      {copied === "reference" ? <CheckSmallIcon className="h-4 w-4 text-[#0B7A47]" /> : <CopyIcon className="h-4 w-4" />}
                    </button>
                  </div>
                </>
              )}
            </>
          )}

          {/* Deadline de 24h - só para Referência */}
          {paymentData.method !== "express" && <ReferenceDeadline />}

          {/* Botão Guardar no WhatsApp - só para Referência */}
          {paymentData.method !== "express" && paymentData.payment.entity && (
            <a
              href={`https://wa.me/?text=*Referência ${product === "quiz" ? "1M Em Uma Semana" : "Riqueza Oculta"}*%0A%0AEntidade: ${paymentData.payment.entity}%0AReferência: ${paymentData.payment.reference}%0AValor: ${paymentData.payment.amount} Kz%0A%0APaga no ATM ou Internet Banking.%0A%0ASite: ${typeof window !== 'undefined' ? window.location.origin : 'https://riquezaoculta.vercel.app'}`}
              target="_blank"
              rel="noopener noreferrer"
              className="flex w-full items-center justify-center gap-2 rounded-xl border border-[#25D366]/50 bg-[#25D366]/10 px-4 py-3 text-sm text-[#0E7A3E] transition hover:bg-[#25D366]/20"
            >
              <svg className="h-5 w-5 text-[#25D366]" fill="currentColor" viewBox="0 0 24 24">
                <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z"/>
              </svg>
              <span className="font-medium">Guardar referência no WhatsApp</span>
            </a>
          )}

          {/* Como pagar? - só para Referência */}
          {paymentData.method !== "express" && (
            <button
              type="button"
              onClick={() => setIsHowToPayOpen(true)}
              className="flex w-full items-center justify-center gap-1.5 text-[13px] font-medium text-[#0B7A47] transition hover:underline"
            >
              <svg className="h-3.5 w-3.5 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
              Como pagar? Ver guia passo a passo
            </button>
          )}

          {/* O que recebes */}
          <div className="space-y-2.5 rounded-xl border border-[#E6E8EC] bg-[#F8FAFC] px-4 py-3">
            <p className="text-[11px] font-bold uppercase tracking-widest text-[#64748B]">Após o pagamento recebes</p>
            {/* A garantia fica nos selos, por isso não se repete aqui. */}
            {(product === "quiz" ? benefits : benefits.slice(0, 3)).filter(item => !/garantia/i.test(item)).map(item => (
              <div key={item} className="flex items-center gap-2.5 text-left">
                <CheckSmallIcon className="h-3.5 w-3.5 shrink-0 text-[#0B7A47]" />
                <span className="text-[13px] text-[#334155]">{item}</span>
              </div>
            ))}
          </div>

          {/* Testemunho rotativo */}
          <div className="relative min-h-[84px] rounded-xl border border-[#E6E8EC] bg-white px-4 py-3">
            {checkoutTestimonials.map((t, i) => (
              <div
                key={t.name}
                className={`transition-opacity duration-500 ${i === testimonialSlide ? "opacity-100" : "pointer-events-none absolute inset-0 px-4 py-3 opacity-0"}`}
              >
                <p className="text-[13px] italic leading-relaxed text-[#334155]">&ldquo;{t.text}&rdquo;</p>
                <p className="mt-1.5 text-[12px] font-semibold text-[#0B7A47]">— {t.name}</p>
              </div>
            ))}
          </div>

          <TrustSeals />
          <button type="button" onClick={resetMethod} className="w-full text-center text-[12px] text-[#64748B] transition hover:text-[#0F172A]">
            ← Mudar método
          </button>
        </Card>
      )}

      {error && uiState !== "capture" ? <p className="text-center text-sm text-[#B91C1C]">{error}</p> : null}

      {/* FAQ Modal Content */}
      {isFaqOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F172A]/50 p-4 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="relative w-full max-w-sm rounded-[18px] border border-[#E6E8EC] bg-white p-6 text-[#0F172A] shadow-2xl">
            <button
              type="button"
              aria-label="Fechar FAQ"
              onClick={() => setIsFaqOpen(false)}
              className="absolute right-4 top-4 flex h-8 w-8 items-center justify-center rounded-full bg-[#F1F5F9] text-[#64748B] transition hover:bg-[#E2E8F0] hover:text-[#0F172A]"
            >
              <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>

            <h3 className="mb-6 pr-8 text-lg font-bold text-[#0F172A]">Como funciona?</h3>

            <ul className="mb-6 space-y-5 text-left">
              <li className="flex gap-4">
                <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#DCFCE7] text-[#0B7A47]">
                  <span className="text-xs font-bold">1</span>
                </div>
                <div>
                  <p className="text-sm font-semibold text-[#0F172A]">Confirmação Mágica</p>
                  <p className="mt-1 text-[13px] leading-relaxed text-[#64748B]">Assim que o pagamento for aprovado via Multicaixa ou Express, nós detectamos automaticamente.</p>
                </div>
              </li>
              <li className="flex gap-4">
                <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#DCFCE7] text-[#0B7A47]">
                  <span className="text-xs font-bold">2</span>
                </div>
                <div>
                  <p className="text-sm font-semibold text-[#0F172A]">Acesso Libertado</p>
                  <p className="mt-1 text-[13px] leading-relaxed text-[#64748B]">O ecrã actualiza na hora e poderás fazer o download imediato do teu Guia Definitivo.</p>
                </div>
              </li>
              {vipBumpOn && (
                <li className="flex gap-4">
                  <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#DCFCE7] text-[#0B7A47]">
                    <span className="text-xs font-bold">3</span>
                  </div>
                  <div>
                    <p className="text-sm font-semibold text-[#0F172A]">Grupo VIP</p>
                    <p className="mt-1 text-[13px] leading-relaxed text-[#64748B]">Vais receber o link directo para o grupo de WhatsApp, para tirares dúvidas e teres acompanhamento.</p>
                  </div>
                </li>
              )}
            </ul>

            <PayButton onClick={() => setIsFaqOpen(false)}>
              ENTENDI
            </PayButton>
          </div>
        </div>
      )}

      {/* Como Pagar Modal */}
      {isHowToPayOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F172A]/50 p-4 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="relative max-h-[90vh] w-full max-w-sm overflow-y-auto rounded-[18px] border border-[#E6E8EC] bg-white p-6 text-[#0F172A] shadow-2xl">
            <button
              type="button"
              aria-label="Fechar guia"
              onClick={() => setIsHowToPayOpen(false)}
              className="absolute right-4 top-4 flex h-8 w-8 items-center justify-center rounded-full bg-[#F1F5F9] text-[#64748B] transition hover:bg-[#E2E8F0] hover:text-[#0F172A]"
            >
              <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>

            <h3 className="mb-5 pr-8 text-lg font-bold text-[#0F172A]">Como pagar passo a passo</h3>

            <div className="mb-6 space-y-5 text-left">
              <div>
                <p className="mb-3 text-[11px] font-bold uppercase tracking-widest text-[#0B7A47]">Via ATM</p>
                <ol className="space-y-2">
                  {["Introduzir o cartão", "Pagamentos de Serviços", "Referências", "Introduzir Entidade", "Introduzir Referência", "Confirmar valor e aprovação"].map((step, i) => (
                    <li key={step} className="flex items-start gap-2.5">
                      <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#F1F5F9] text-[10px] font-bold text-[#64748B]">{i + 1}</span>
                      <span className="text-[13px] text-[#334155]">{step}</span>
                    </li>
                  ))}
                </ol>
              </div>

              <div className="border-t border-[#E6E8EC] pt-4">
                <p className="mb-3 text-[11px] font-bold uppercase tracking-widest text-[#0B7A47]">Via Internet Banking</p>
                <ol className="space-y-2">
                  {["Aceder ao teu banco online", "Transferências / Pagamentos", "Pagar por Referência", "Introduzir Entidade + Referência + Valor", "Confirmar operação"].map((step, i) => (
                    <li key={step} className="flex items-start gap-2.5">
                      <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#F1F5F9] text-[10px] font-bold text-[#64748B]">{i + 1}</span>
                      <span className="text-[13px] text-[#334155]">{step}</span>
                    </li>
                  ))}
                </ol>
              </div>
            </div>

            <PayButton onClick={() => setIsHowToPayOpen(false)}>
              ENTENDI
            </PayButton>
          </div>
        </div>
      )}
    </CheckoutShell>
  );
}

export default function CheckoutPagamentoClient({
  initialPrices,
  content,
  produto,
  flow = "modal",
  prefill,
  resumeToken,
}: {
  initialPrices: { priceOriginal: number; pricePromo: number; priceQuiz: number; priceOrderBump: number; priceVipBump: number };
  content: PaymentContent;
  produto: Record<string, string>;
  flow?: "modal" | "legacy";
  prefill?: CheckoutPrefill;
  resumeToken?: string;
}) {
  return (
    <Suspense>
      <CheckoutPagamentoInner
        initialPrices={initialPrices}
        content={content}
        produto={produto}
        flow={flow}
        prefill={prefill}
        resumeToken={resumeToken}
      />
    </Suspense>
  );
}
