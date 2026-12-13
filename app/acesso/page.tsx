"use client";

import { useState, useEffect } from "react";
import { FunnelShell } from "@/components/funnel/funnel-shell";
import { GlassCard } from "@/components/funnel/glass-card";
import { UpsellModal } from "@/components/funnel/upsell-modal";
import { useFunnelStore } from "@/lib/store/funnel-store";
import { trackEvent } from "@/lib/pixel";
import { bumpDeliverableId, productNames, type Catalog } from "@/lib/catalog";
import { AccessLoader } from "@/components/funnel/access-loader";
import { RecoverAccess } from "@/components/funnel/recover-access";
import { VipAddonOffer } from "@/components/funnel/vip-addon-offer";

// Se a verificação demorar, a entrega aparece na mesma, com um botão genérico.
const DETAILS_TIMEOUT_MS = 6000;

export default function AcessoPage() {
  const [mounted, setMounted] = useState(false);
  const [showUpsell, setShowUpsell] = useState(false);
  const [upsellAccepted, setUpsellAccepted] = useState(false);
  const [upsellDeclined, setUpsellDeclined] = useState(false);
  const name = useFunnelStore(state => state.name);
  const ebookPaid = useFunnelStore(state => state.ebookPaid);
  const paymentReference = useFunnelStore(state => state.paymentReference);
  const [urlRef, setUrlRef] = useState<string | null>(null);
  const [verifiedRef, setVerifiedRef] = useState<string | null>(null);
  const [verifying, setVerifying] = useState(false);
  const [verifyFailed, setVerifyFailed] = useState(false);
  const [items, setItems] = useState<{ id: string; title: string }[]>([]);
  // Catálogo do checkout pago (vem do /api/payment/verify); null enquanto carrega.
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  // A entrega só aparece com tudo pronto (entregáveis, catálogo e link do grupo): sem isto
  // o ecrã mudava de texto e de botões à frente do cliente.
  const [detailsLoaded, setDetailsLoaded] = useState(false);
  // Link do grupo VIP: o servidor só o devolve a quem comprou o bump (ou comprou antes de ele existir).
  const [vipLink, setVipLink] = useState<string | null>(null);
  // Pagou sem o grupo VIP: preço da oferta avulsa e a reference a que se junta (o servidor valida tudo).
  const [vipOffer, setVipOffer] = useState<{ price: number; reference: string } | null>(null);

  useEffect(() => {
    setMounted(true);
    const params = new URLSearchParams(window.location.search);
    setUrlRef(params.get("ref"));
  }, []);

  // Show upsell modal when page loads (if payment was confirmed)
  useEffect(() => {
    if (!mounted) return;
    
    // Check if we've already shown upsell this session
    const hasSeenUpsell = sessionStorage.getItem("ro_upsell_shown");
    
    if (ebookPaid && detailsLoaded && !hasSeenUpsell && !upsellDeclined) {
      // Small delay for better UX
      const timer = setTimeout(() => {
        setShowUpsell(true);
        sessionStorage.setItem("ro_upsell_shown", "true");
        trackEvent("UpsellShown", { page: "acesso" });
      }, 1000);
      
      return () => clearTimeout(timer);
    }
  }, [mounted, ebookPaid, detailsLoaded, upsellDeclined]);

  // Verifica uma referência vinda no URL (?ref=) — permite aceder a partir do
  // link do WhatsApp em QUALQUER dispositivo, sem depender do estado do browser.
  useEffect(() => {
    if (!mounted || !urlRef) return;
    if (ebookPaid && paymentReference) return;
    if (verifiedRef || verifyFailed) return;
    setVerifying(true);
    fetch(`/api/payment/verify/${encodeURIComponent(urlRef)}`)
      .then(r => (r.ok ? r.json() : null))
      .then(d => {
        if (d?.paid && Array.isArray(d.items) && d.items.length > 0) {
          setVerifiedRef(urlRef);
          setItems(d.items);
          if (d.catalog === "v1" || d.catalog === "v2") setCatalog(d.catalog);
          setVipLink(typeof d.vipLink === "string" && d.vipLink ? d.vipLink : null);
          setVipOffer(typeof d.vipOffer?.price === "number" ? { price: d.vipOffer.price, reference: urlRef } : null);
        } else setVerifyFailed(true);
      })
      .catch(() => setVerifyFailed(true))
      .finally(() => setVerifying(false));
  }, [mounted, urlRef, ebookPaid, paymentReference, verifiedRef, verifyFailed]);

  // Carrega os entregáveis (guia 1M e/ou bónus) também no fluxo normal (sem ?ref),
  // onde o acesso vem do store. Garante que os botões de download corretos aparecem.
  useEffect(() => {
    if (!mounted) return;
    const ref = paymentReference || verifiedRef;
    const okPaid = (ebookPaid && !!paymentReference) || !!verifiedRef;
    if (!ref || !okPaid) return;
    if (items.length > 0) {
      setDetailsLoaded(true);
      return;
    }
    let cancelled = false;
    const timer = setTimeout(() => setDetailsLoaded(true), DETAILS_TIMEOUT_MS);
    fetch(`/api/payment/verify/${encodeURIComponent(ref)}`)
      .then(r => (r.ok ? r.json() : null))
      .then(d => {
        if (cancelled) return;
        if (Array.isArray(d?.items) && d.items.length > 0) setItems(d.items);
        if (d?.catalog === "v1" || d?.catalog === "v2") setCatalog(d.catalog);
        setVipLink(typeof d?.vipLink === "string" && d.vipLink ? d.vipLink : null);
        setVipOffer(typeof d?.vipOffer?.price === "number" ? { price: d.vipOffer.price, reference: ref } : null);
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setDetailsLoaded(true);
        clearTimeout(timer);
      });
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [mounted, paymentReference, verifiedRef, ebookPaid, items.length]);

  // Sem acesso válido (nem store nem ?ref pago): mostra "Recupera o teu acesso" em vez de
  // mandar para a oferta. Quem pagou noutro aparelho ou perdeu a mensagem recebe o link outra vez.
  const noAccess =
    mounted && !(ebookPaid && paymentReference) && !verifiedRef && (!urlRef || verifyFailed);

  const handleUpsellAccept = () => {
    setUpsellAccepted(true);
    setShowUpsell(false);
    trackEvent("UpsellAccepted", { product: "consultoria" });

    // Notifica a equipa para fechar a consultoria por WhatsApp (alto-ticket fecha
    // melhor 1-a-1). Substitui o antigo "sucesso" falso que não cobrava nada.
    const store = useFunnelStore.getState();
    void fetch("/api/upsell-interest", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: store.name, phone: store.whatsapp, reference: paymentReference || verifiedRef })
    }).catch(() => {});
  };

  const handleUpsellDecline = () => {
    setUpsellDeclined(true);
    setShowUpsell(false);
    trackEvent("UpsellDeclined", { product: "consultoria" });
  };

  // Acesso efetivo: do store (fluxo normal) OU de um ?ref verificado (link WhatsApp)
  const effectiveRef = paymentReference || verifiedRef;
  const effectivePaid = (ebookPaid && !!paymentReference) || !!verifiedRef;

  // Enquanto monta/verifica, ou se ainda não há acesso válido, mostra loader
  // (o efeito de redirect trata dos casos sem acesso possível).
  if (noAccess) {
    return (
      <RecoverAccess
        onFound={reference => {
          // Mesmo caminho que o link pessoal (?ref=): verifica e mostra a entrega.
          window.history.replaceState(null, "", `/acesso?ref=${encodeURIComponent(reference)}`);
          setVerifyFailed(false);
          setVerifiedRef(null);
          setUrlRef(reference);
        }}
      />
    );
  }

  if (!mounted || verifying || !effectivePaid || !effectiveRef || !detailsLoaded) {
    return <AccessLoader />;
  }

  // Um botão por entregável. Enquanto a lista carrega, um botão sem `item`: o servidor
  // serve o principal do catálogo do checkout (riqueza em v2, guia1m em v1).
  const deliverables: { id: string | null; title: string }[] =
    items.length > 0 ? items : [{ id: null, title: "o teu guia" }];
  // O estilo de bónus segue o catálogo do checkout, não um id fixo.
  const bumpId = catalog ? bumpDeliverableId(catalog) : null;
  const names = catalog ? productNames(catalog) : null;
  // Rótulos curtos, numa só linha a 360 px (o título completo fica no nome do ficheiro).
  const shortLabel = (id: string | null) =>
    id === "fichas" ? "Descarregar as Fichas" : id === "guia1m" ? "Descarregar o 1M" : id === "riqueza" ? "Descarregar o Método" : "Descarregar o teu guia";
  const downloadButtons = deliverables.map(it => (
    <a
      key={it.id ?? "main"}
      href={it.id ? `/api/download/${effectiveRef}?item=${it.id}` : `/api/download/${effectiveRef}`}
      className={
        it.id !== null && it.id === bumpId
          ? "group relative inline-flex min-h-[52px] w-full items-center justify-center overflow-hidden whitespace-nowrap rounded-xl border border-yellow-400/40 bg-yellow-400/[0.10] px-4 text-[15px] font-semibold text-yellow-300 transition-all duration-300 hover:scale-[1.02]"
          : "group relative inline-flex min-h-[52px] w-full items-center justify-center overflow-hidden whitespace-nowrap rounded-xl bg-gradient-to-br from-brandDark via-brand to-accent px-4 text-[15px] font-semibold text-[#04140c] transition-all duration-300 hover:scale-[1.02] hover:shadow-glow"
      }
    >
      <span className="pointer-events-none absolute inset-0 -translate-x-full transition-transform duration-[650ms] ease-in-out group-hover:translate-x-full bg-gradient-to-r from-transparent via-white/25 to-transparent" />
      <span className="relative flex items-center gap-2">
        <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
        </svg>
        {shortLabel(it.id)}
      </span>
    </a>
  ));

  // If upsell was accepted, show special confirmation
  if (upsellAccepted) {
    return (
      <FunnelShell>
        <GlassCard>
          <div className="space-y-6 text-center">
            <div className="mx-auto w-20 h-20 rounded-full bg-brand/10 flex items-center justify-center">
              <svg className="h-10 w-10 text-brand" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
              </svg>
            </div>

            <div className="space-y-2">
              <p className="text-[11px] font-medium uppercase tracking-[0.18em] text-brandBright">
                Pedido recebido!
              </p>
              <h1 className="text-2xl font-semibold leading-tight sm:text-3xl">
                Consultoria reservada
              </h1>
              <p className="text-sm leading-relaxed text-soft">
                Excelente decisão! A nossa equipa vai contactar-te no WhatsApp
                para combinar o horário e tratar do pagamento da tua sessão 1-a-1.
              </p>
            </div>

            <div className="rounded-xl border border-white/[0.08] bg-black/20 p-4 text-sm text-soft/80 space-y-2 text-left">
              <p className="font-semibold text-white">Próximos passos:</p>
              <p>1. Vais receber uma mensagem nossa no WhatsApp.</p>
              <p>2. Combinamos o melhor horário para ti.</p>
              <p>3. Fazes a tua sessão de consultoria 1-a-1.</p>
            </div>

            <div className="space-y-3">
              {downloadButtons}

              {vipLink && (
                <a
                  href={vipLink}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-[52px] w-full items-center justify-center whitespace-nowrap rounded-xl border border-brand/25 bg-brand/[0.08] px-4 text-[15px] font-semibold text-brandBright transition-all duration-300 hover:bg-brand/[0.14]"
                >
                  Entrar no Grupo VIP
                </a>
              )}
            </div>
          </div>
        </GlassCard>
      </FunnelShell>
    );
  }

  return (
    <>
      <FunnelShell>
        <GlassCard>
          <div className="space-y-5 text-center">
            <div className="inline-flex items-center gap-2 rounded-full border border-green-500/30 bg-green-500/[0.12] px-3 py-1">
              <svg className="h-3.5 w-3.5 text-green-500" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
              </svg>
              <span className="text-[10px] font-semibold uppercase tracking-wider text-green-400">
                Pagamento confirmado
              </span>
            </div>

            <h1 className="text-2xl font-semibold leading-tight sm:text-3xl">
              Acesso libertado com sucesso
            </h1>
            <p className="text-sm leading-relaxed text-soft">
              {names
                ? `Bem-vindo ao ${names.main}. O teu acesso está confirmado: descarrega o conteúdo e começa hoje.`
                : "O teu acesso está confirmado. A próxima etapa é receber o conteúdo e iniciar a execução do plano."}
            </p>

            <div className="rounded-xl border border-white/[0.08] bg-black/20 p-4 text-sm text-soft/80 space-y-2 text-left">
              <p className="flex items-center gap-2">
                <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-brand/20 text-brand text-xs font-bold">1</span>
                {names
                  ? items.some(it => it.id === "fichas")
                    ? catalog === "v2"
                      ? `Descarrega o ${names.main} e as Fichas do Método em formato PDF.`
                      : `Descarrega o ${names.main}, o Riqueza Oculta: O Método e as Fichas do Método em formato PDF.`
                    : `Descarrega o ${names.main} em formato PDF.`
                  : "Descarrega o teu guia em formato PDF."}
              </p>
              <p className="flex items-center gap-2">
                <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-brand/20 text-brand text-xs font-bold">2</span>
                {catalog === "v2"
                  ? "Começa pela Parte 1: descobrir para onde o dinheiro foge."
                  : "Inicia pelo módulo 1 do ebook no mesmo dia."}
              </p>
              <p className="flex items-center gap-2">
                <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-brand/20 text-brand text-xs font-bold">3</span>
                {catalog === "v2"
                  ? "Segue o método durante 30 dias, com o salário que tens hoje."
                  : "Executa a checklist de 7 dias sem interrupção."}
              </p>
            </div>

            <div className="space-y-3">
              {downloadButtons}

              {vipLink && (
                <a
                  href={vipLink}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-[52px] w-full items-center justify-center whitespace-nowrap rounded-xl border border-[#25D366]/30 bg-[#25D366]/10 px-4 text-[15px] font-semibold text-[#25D366] transition-all duration-300 hover:bg-[#25D366]/20"
                >
                  <svg className="h-5 w-5 mr-2" fill="currentColor" viewBox="0 0 24 24">
                    <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z"/>
                  </svg>
                  Entrar no Grupo VIP
                </a>
              )}

              {!vipLink && vipOffer && (
                <VipAddonOffer
                  reference={vipOffer.reference}
                  price={vipOffer.price}
                  onGranted={link => {
                    setVipLink(link);
                    setVipOffer(null);
                  }}
                />
              )}
            </div>

            {/* Trust indicators */}
            <div className="pt-4 flex items-center justify-center gap-4 text-[11px] text-muted">
              <span className="flex items-center gap-1">
                <svg className="h-3.5 w-3.5 text-brand" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z" />
                </svg>
                Garantia 7 dias
              </span>
              <span className="flex items-center gap-1">
                <svg className="h-3.5 w-3.5 text-brand" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
                </svg>
                Download seguro
              </span>
            </div>
          </div>
        </GlassCard>
      </FunnelShell>

      {/* Upsell Modal */}
      <UpsellModal
        isOpen={showUpsell}
        onClose={handleUpsellDecline}
        userName={name}
        onAccept={handleUpsellAccept}
        onDecline={handleUpsellDecline}
      />
    </>
  );
}
