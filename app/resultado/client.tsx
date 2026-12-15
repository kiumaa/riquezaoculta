"use client";

import { type CSSProperties, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import Image from "next/image";
import { useRouter } from "next/navigation";
import type { LottieRefCurrentProps } from "lottie-react";
import animationData from "@/assets/Future tech Ui.json";
import capaMetodo from "@/public/images/capa-metodo.webp";
import { AmostraMetodo } from "@/components/funnel/amostra-metodo";
import { ChatWidget } from "@/components/funnel/chat-widget";
import { ComoFunciona } from "@/components/funnel/como-funciona";
import { OQueEMetodo } from "@/components/funnel/o-que-e-metodo";
import { FugaIcon } from "@/components/funnel/fuga-icon";
import { CheckIcon, ChevronDownIcon, ShieldCheckIcon } from "@/components/ui/icons";
import { FunnelShell } from "@/components/funnel/funnel-shell";
import { GlassCard } from "@/components/funnel/glass-card";
import { PrimaryButton } from "@/components/funnel/primary-button";
import { ProvasLeitores } from "@/components/funnel/provas-leitores";
import { SocialProofBar } from "@/components/funnel/social-proof-bar";
import { CURRENT_CATALOG, productNames } from "@/lib/catalog";
import { getFuga } from "@/lib/diagnostico/engine";
import { FUGAS } from "@/lib/diagnostico/fugas";
import { formatPriceKz } from "@/lib/format";
import { GUARANTEE_HOW } from "@/lib/guarantee";
import { amostrasPara, custoPara } from "@/lib/metodo-amostras";
import { trackFunnel } from "@/lib/funnel-tracking";
import { shouldShowStickyCta } from "@/lib/sticky-cta";
import { useFunnelStore } from "@/lib/store/funnel-store";
import { useReducedMotion } from "@/lib/use-reduced-motion";
import { useSound } from "@/lib/useSound";

const Lottie = dynamic(() => import("lottie-react"), { ssr: false });

type ResultadoContent = {
  eyebrow: string;
  offer_headline: string;
  offer_subheading: string;
  bullets: string[];
  guarantee_text: string;
  cta_text: string;
  closing_text: string;
};

/**
 * Cor do cartão pela posição da fuga. Sinalização fixa (docs/design/regras-visuais.md):
 * só a fuga principal leva o vermelho de alerta; as outras ficam neutras.
 */
function rankColor(rank: number) {
  if (rank === 0)
    return {
      text: "text-red-400",
      bar: "bg-red-400",
      card: "border-red-400/25 bg-red-400/[0.06]"
    };
  return {
    text: "text-ink",
    bar: "bg-soft/60",
    card: "border-white/[0.07] bg-white/[0.02]"
  };
}

/** Partículas extra só no topo, por cima do fundo do FunnelShell. Some em movimento reduzido. */
function Particles() {
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-0 overflow-hidden mix-blend-screen motion-reduce:hidden">
      <div className="absolute left-[15%] top-[20%] h-1.5 w-1.5 animate-float-1 rounded-full bg-brandBright/60 blur-[1px]" />
      <div className="absolute right-[25%] top-[15%] h-2 w-2 animate-float-2 rounded-full bg-brand/50 blur-[1px]" />
      <div className="absolute bottom-[25%] left-[35%] h-1 w-1 animate-float-3 rounded-full bg-accent/70 blur-[0.5px]" />
      <div className="absolute bottom-[15%] right-[15%] h-2.5 w-2.5 animate-float-1 rounded-full bg-brandDark/40 blur-[2px] [animation-delay:1.5s]" />
      <div className="absolute left-[55%] top-[55%] h-2 w-2 animate-float-2 rounded-full bg-brandBright/50 blur-[1px] [animation-delay:0.8s]" />
      <div className="absolute left-[75%] top-[40%] h-1.5 w-1.5 animate-float-3 rounded-full bg-brand/60 blur-[0.5px] [animation-delay:2s]" />
    </div>
  );
}

export default function ResultadoClient({
  prices,
  content
}: {
  prices: { priceOriginal: number; pricePromo: number };
  content: ResultadoContent;
}) {
  const router = useRouter();
  const diagnostico = useFunnelStore(s => s.diagnostico);
  const name = useFunnelStore(s => s.name);
  // O store persiste em localStorage: só decidimos depois de montar e hidratar,
  // lendo o estado actual do store (não o valor do render de hidratação).
  const [ready, setReady] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const reducedMotion = useReducedMotion();
  const { playReveal } = useSound();
  const lottieRef = useRef<LottieRefCurrentProps | null>(null);
  const offerRef = useRef<HTMLElement | null>(null);
  const previewRef = useRef<HTMLElement | null>(null);
  const resumoRef = useRef<HTMLElement | null>(null);
  const heroCtaRef = useRef<HTMLButtonElement | null>(null);
  const [inView, setInView] = useState<{ offer?: boolean; heroCta?: boolean; previewSeen?: boolean }>({});

  useEffect(() => {
    const decide = () => {
      const { diagnostico: d, resetDiagnostico } = useFunnelStore.getState();
      if (!d) router.replace("/");
      else if (!getFuga(d.principal)) {
        // Diagnóstico antigo ou desconhecido: limpa e deixa o visitante refazê-lo.
        resetDiagnostico();
        router.replace("/diagnostico");
      } else setReady(true);
    };
    if (useFunnelStore.persist.hasHydrated()) {
      decide();
      return;
    }
    return useFunnelStore.persist.onFinishHydration(decide);
  }, [router]);

  useEffect(() => {
    if (ready) trackFunnel("result_view");
  }, [ready]);

  // Som + vibração da revelação, com um pequeno atraso para dar drama.
  useEffect(() => {
    if (!ready) return;
    const t = setTimeout(() => {
      try {
        playReveal();
      } catch {
        // Sem áudio ou vibração: a página segue igual.
      }
    }, 400);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready]);

  // Observa a amostra, a oferta e o botão do topo: mede quem chega a cada uma (preview_view, offer_view)
  // e decide o botão fixo, que só aparece depois de passada a amostra e enquanto a oferta não está à vista.
  useEffect(() => {
    if (!ready) return;
    const offer = offerRef.current;
    const hero = heroCtaRef.current;
    const preview = previewRef.current;
    if (!offer || !hero || !preview || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(entries => {
      for (const e of entries) {
        if (!e.isIntersecting) continue;
        if (e.target === preview) trackFunnel("preview_view");
        if (e.target === offer) trackFunnel("offer_view");
      }
      setInView(prev => {
        const next = { ...prev };
        for (const e of entries) {
          if (e.target === offer) next.offer = e.isIntersecting;
          if (e.target === hero) next.heroCta = e.isIntersecting;
          // Só conta como "passou pela amostra" quando ela sai por cima do ecrã.
          if (e.target === preview && !e.isIntersecting && e.boundingClientRect.top < 0) next.previewSeen = true;
        }
        return next;
      });
    });
    io.observe(offer);
    io.observe(hero);
    io.observe(preview);
    return () => io.disconnect();
  }, [ready]);

  // Ordem decrescente; o sort é estável, por isso o empate mantém a ordem do ficheiro de dados.
  const bars = useMemo(() => {
    if (!diagnostico) return [];
    return FUGAS.map(f => ({ fuga: f, pct: diagnostico.percentagens[f.id] ?? 0 })).sort((a, b) => b.pct - a.pct);
  }, [diagnostico]);

  if (!ready || !diagnostico) return null;

  const principal = getFuga(diagnostico.principal);
  if (!principal) return null;
  const firstName = name.trim().split(/\s+/)[0];
  const segunda = bars.find(b => b.fuga.id !== principal.id);
  const productName = productNames(CURRENT_CATALOG).main;
  const amostras = amostrasPara(principal.id);
  const showSticky = shouldShowStickyCta(inView);
  // A garantia já tem a sua faixa: um bullet que a repita (por exemplo vindo do admin) não aparece duas vezes.
  const bullets = content.bullets.filter(b => b.trim() && !/garantia/i.test(b));

  function onCta() {
    trackFunnel("offer_click");
    router.push("/checkout/pagamento?product=ebook");
  }

  function scrollTo(el: HTMLElement | null) {
    el?.scrollIntoView({ behavior: reducedMotion ? "auto" : "smooth", block: "start" });
  }

  const scrollToOffer = () => scrollTo(offerRef.current);

  return (
    <FunnelShell>
      <ChatWidget />
      <Particles />
      <div className="relative z-10 mx-auto w-full max-w-md space-y-6 pb-24">
        {/* ── Revelação ── */}
        <GlassCard>
          <div className="space-y-6">
            {/* Cabeçalho do herói: o único bloco centrado da página. */}
            <div className="space-y-4 text-center">
              <p className="whitespace-nowrap text-xs font-medium uppercase tracking-[0.2em] text-brandBright">Análise concluída</p>

              <div aria-hidden="true" className="mx-auto h-36 w-36 sm:h-44 sm:w-44">
                <Lottie
                  lottieRef={lottieRef}
                  animationData={animationData}
                  loop={!reducedMotion}
                  autoplay={!reducedMotion}
                  // Movimento reduzido: fica parada num fotograma do meio (o primeiro é vazio).
                  onDOMLoaded={() => {
                    if (reducedMotion) lottieRef.current?.goToAndStop(96, true);
                  }}
                />
              </div>

              <h1 className="text-balance text-2xl font-medium leading-tight tracking-[-0.015em] text-ink sm:text-[32px]">
                {firstName ? `${firstName}, o teu resultado revela…` : "O teu resultado revela…"}
                <span className="mt-4 block whitespace-nowrap text-xs font-medium uppercase tracking-[0.18em] text-soft">{content.eyebrow}</span>
                <span className="mt-1 block text-[40px] font-semibold leading-tight tracking-[-0.025em] text-brand">{principal.nome}</span>
              </h1>
              <p className="text-balance text-base leading-relaxed text-soft">{principal.resumo}</p>
            </div>

            {/* Cartões das fugas, da maior para a menor */}
            <ul className="grid grid-cols-2 gap-3" aria-label="As tuas fugas de dinheiro, da maior para a menor">
              {bars.map(({ fuga, pct }, rank) => {
                const color = rankColor(rank);
                const width = Math.max(0, Math.min(100, pct));
                const isMain = fuga.id === principal.id;
                return (
                  <li key={fuga.id} className={`rounded-xl border p-4 ${color.card}`}>
                    <div className="flex items-center justify-between gap-2">
                      <span className={`flex h-8 w-8 items-center justify-center rounded-lg bg-white/[0.05] ${color.text}`}>
                        <FugaIcon icon={fuga.icone} className="h-4 w-4" />
                      </span>
                      <span className={`text-xl font-semibold tabular-nums leading-none ${color.text}`}>{pct}%</span>
                    </div>
                    <p className="mt-3 text-sm font-semibold leading-tight text-ink">{fuga.nome}</p>
                    <p className="mt-1 h-4 whitespace-nowrap text-xs font-semibold uppercase leading-4 tracking-[0.12em] text-red-300">
                      {isMain ? "principal" : null}
                    </p>
                    <div className="mt-3 h-1 overflow-hidden rounded-full bg-white/[0.06]">
                      <div
                        className={`h-full rounded-full ${color.bar} transition-[width] duration-1000 ease-out [width:var(--pct)] motion-reduce:transition-none`}
                        style={{ "--pct": `${width}%` } as CSSProperties}
                      />
                    </div>
                  </li>
                );
              })}
            </ul>

            <PrimaryButton
              ref={heroCtaRef}
              type="button"
              // Só rola até ao resumo do método: o pulso fica para o CTA de compra (lib/cta-pulse.ts).
              pulse={false}
              onClick={() => scrollTo(resumoRef.current ?? previewRef.current)}
              className="min-h-[56px] text-base focus-visible:ring-2 focus-visible:ring-brandBright focus-visible:ring-offset-2 focus-visible:ring-offset-bg"
            >
              Ver como fechar esta fuga ↓
            </PrimaryButton>

            {/* Resultado completo (colapsável, fechado por defeito) */}
            <div className="space-y-4 border-t border-white/5 pt-6">
              <button
                type="button"
                aria-expanded={expanded}
                aria-controls="resultado-completo"
                onClick={() => setExpanded(v => !v)}
                className="flex min-h-[48px] w-full items-center justify-between gap-4 rounded-xl border border-white/10 bg-white/[0.03] px-4 text-left text-sm font-semibold text-ink transition-colors duration-300 hover:border-brand/40 hover:bg-brand/[0.06] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brandBright"
              >
                <span className="truncate">{expanded ? "Esconder o resultado completo" : "Ver o meu resultado completo"}</span>
                <ChevronDownIcon
                  className={`h-5 w-5 shrink-0 text-brandBright transition-transform duration-300 motion-reduce:transition-none ${expanded ? "rotate-180" : ""}`}
                />
              </button>

              {expanded && (
                <div id="resultado-completo" className="animate-fade-up space-y-6">
                  <div className="space-y-4">
                    <h2 className="whitespace-nowrap text-xs font-semibold uppercase tracking-[0.16em] text-brandBright">Todas as tuas fugas</h2>
                    <ul className="space-y-4">
                      {bars.map(({ fuga, pct }) => {
                        const isMain = fuga.id === principal.id;
                        return (
                          <li key={fuga.id}>
                            <div className="mb-2 flex items-center justify-between gap-4 text-sm">
                              <span className={`inline-flex items-center gap-2 ${isMain ? "font-semibold text-ink" : "text-soft"}`}>
                                <FugaIcon icon={fuga.icone} className={`h-4 w-4 shrink-0 ${isMain ? "text-red-400" : "text-soft"}`} />
                                {fuga.nome}
                              </span>
                              <span className={`tabular-nums ${isMain ? "font-semibold text-red-400" : "text-soft"}`}>{pct}%</span>
                            </div>
                            <div className="h-2 w-full overflow-hidden rounded-full bg-white/10">
                              <div
                                className={`h-full rounded-full ${isMain ? "bg-red-400" : "bg-soft/60"}`}
                                style={{ width: `${Math.max(0, Math.min(100, pct))}%` }}
                              />
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  </div>

                  <div className="space-y-2 rounded-xl border border-white/[0.07] bg-black/30 p-4 text-center">
                    <h2 className="flex items-center justify-center gap-2 text-base font-semibold text-ink">
                      <FugaIcon icon={principal.icone} className="h-4 w-4 shrink-0 text-red-400" />
                      {principal.nome}
                    </h2>
                    <p className="text-balance text-sm leading-relaxed text-ink/90">{principal.descricao}</p>
                    <p className="text-sm font-semibold text-brandBright">O método resolve isto na {principal.parteMetodoTexto}.</p>
                  </div>

                  {segunda ? (
                    <p className="text-balance text-center text-sm leading-relaxed text-soft">
                      <span className="font-semibold text-ink">
                        A tua 2.ª fuga: {segunda.fuga.nome} ({segunda.pct}%).
                      </span>{" "}
                      {segunda.fuga.resumo} Trabalhada na {segunda.fuga.parteMetodoTexto}.
                    </p>
                  ) : null}
                </div>
              )}
            </div>
          </div>
        </GlassCard>

        {/* ── O que é o método: resumo antes das páginas do livro ── */}
        <GlassCard>
          <OQueEMetodo ref={resumoRef} fugaNome={principal.nome.replace(/^O\s+/, "")} />
        </GlassCard>

        {/* ── Por dentro do método: páginas reais do livro e das fichas ── */}
        <GlassCard>
          <AmostraMetodo
            ref={previewRef}
            amostras={amostras}
            fugaNome={principal.nome.replace(/^O\s+/, "")}
            custo={custoPara(principal.id)}
            onVerOferta={scrollToOffer}
          />
        </GlassCard>

        {/* ── Como funciona ── */}
        <GlassCard>
          <ComoFunciona parteDaFuga={principal.parteMetodo} onVerOferta={scrollToOffer} />
        </GlassCard>

        {/* ── Conversas reais ── */}
        <GlassCard>
          <ProvasLeitores />
        </GlassCard>

        {/* ── Oferta ──
             Capa → nome → promessa → recibo do que recebes com o preço → garantia (e como se pede) → CTA. */}
        <section
          id="oferta"
          ref={offerRef}
          aria-labelledby="oferta-titulo"
          className="relative scroll-mt-6 overflow-hidden rounded-2xl border border-brand/20 bg-panel/80 p-4 shadow-panel sm:p-6"
        >
          <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-brand/40 to-transparent" />

          <div className="space-y-6">
            {/* Palco da capa: ocupa a largura toda; a luz verde respira e roda atrás do livro. */}
            <div className="relative isolate flex justify-center overflow-hidden rounded-xl border border-white/[0.06] bg-[#030806] px-4 pb-2 pt-6">
              <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 flex items-center justify-center">
                <div className="h-[340px] w-[340px] animate-halo-breathe rounded-full bg-[radial-gradient(closest-side,rgba(32,230,126,0.32),rgba(32,230,126,0.08)_55%,transparent)] will-change-transform" />
                <div className="absolute h-[420px] w-[420px] animate-halo-spin rounded-full bg-[conic-gradient(from_0deg,transparent_0deg,rgba(155,255,203,0.16)_40deg,transparent_90deg,transparent_180deg,rgba(32,230,126,0.14)_230deg,transparent_280deg)] [mask-image:radial-gradient(closest-side,#000_35%,transparent)] will-change-transform" />
              </div>
              <Image
                src={capaMetodo}
                alt={`Capa do livro ${productName}`}
                className="h-auto w-[220px] sm:w-[240px]"
                sizes="240px"
                priority={false}
              />
            </div>

            <div className="space-y-2 text-center">
              <p className="whitespace-nowrap text-xs font-semibold uppercase tracking-[0.16em] text-brandBright">Começa hoje</p>
              <h2 id="oferta-titulo" className="text-2xl font-semibold leading-tight tracking-[-0.015em] text-ink">
                {productName}
              </h2>
              <p className="text-balance text-base font-light leading-relaxed text-ink/80">{content.offer_headline}</p>
            </div>

            {/* O que recebes, como um recibo: cada parte numa linha e o total no fim (valor normal riscado → hoje). */}
            <div className="overflow-hidden rounded-xl border border-white/10 bg-white/[0.03]">
              <h3 className="border-b border-white/[0.06] px-4 py-3 text-center text-xs font-semibold uppercase tracking-[0.16em] text-soft">O que recebes</h3>
              <ul className="divide-y divide-white/[0.06]">
                {bullets.map((b, i) => (
                  <li key={i} className="flex items-start gap-3 px-4 py-3 text-sm leading-5 text-ink/90">
                    <CheckIcon className="h-5 w-4 shrink-0 text-brand" />
                    <span>{b}</span>
                  </li>
                ))}
              </ul>
              <div className="space-y-2 border-t border-white/10 bg-white/[0.02] px-4 py-4">
                {prices.priceOriginal > prices.pricePromo ? (
                  <div className="flex items-baseline justify-between gap-3 text-sm text-soft">
                    <span>Valor normal</span>
                    <span className="line-through">
                      <span className="sr-only">Preço original </span>
                      {formatPriceKz(prices.priceOriginal)}
                    </span>
                  </div>
                ) : null}
                <div className="flex items-baseline justify-between gap-3">
                  <span className="text-base font-semibold text-ink">Hoje</span>
                  <span className="whitespace-nowrap text-[40px] font-semibold leading-none tracking-tight text-brand">
                    <span className="sr-only">Preço de hoje </span>
                    {formatPriceKz(prices.pricePromo)}
                  </span>
                </div>
                <p className="text-center text-sm text-soft">
                  {prices.priceOriginal > prices.pricePromo ? `Poupas ${formatPriceKz(prices.priceOriginal - prices.pricePromo)}. ` : ""}
                  Pagamento único, sem mensalidades.
                </p>
              </div>
            </div>

            {/* Garantia: dita uma vez, em âmbar (confiança). */}
            <p className="flex flex-col items-center gap-1 rounded-lg border border-amber-400/30 bg-amber-400/[0.08] px-3 py-2 text-center text-xs leading-4 text-amber-200">
              <ShieldCheckIcon className="h-4 w-4 shrink-0 text-amber-400" />
              <span>
                <strong className="font-semibold text-amber-300">Garantia de 7 dias.</strong> {content.guarantee_text} {GUARANTEE_HOW}
              </span>
            </p>

            <div className="space-y-4">
              {content.closing_text ? (
                <p className="text-balance text-center text-base font-semibold leading-snug text-ink">{content.closing_text}</p>
              ) : null}
              <PrimaryButton
                type="button"
                onClick={onCta}
                className="min-h-[56px] whitespace-nowrap text-base focus-visible:ring-2 focus-visible:ring-brandBright focus-visible:ring-offset-2 focus-visible:ring-offset-bg"
              >
                {content.cta_text}
              </PrimaryButton>
              <SocialProofBar />
            </div>
          </div>
        </section>

      </div>

      {/* ── Botão fixo de compra: depois da amostra, enquanto nem a oferta nem o botão do topo estão à vista.
             Vai direto ao checkout (conta como offer_click). Fica na coluna da página (max-w-md);
             no telemóvel deixa à direita espaço para a bolha da Sofia (16px + 40px + folga). ── */}
      {showSticky && (
        <div
          className="fixed inset-x-0 z-40 animate-fade-up"
          style={{ bottom: "max(16px, env(safe-area-inset-bottom, 16px))" }}
        >
          <div className="mx-auto w-full max-w-md pl-4 pr-[72px] sm:px-4">
            <PrimaryButton
              type="button"
              onClick={onCta}
              className="min-h-[48px] whitespace-nowrap text-base tracking-[0.04em] focus-visible:ring-2 focus-visible:ring-brandBright focus-visible:ring-offset-2 focus-visible:ring-offset-bg"
            >
              EU QUERO
            </PrimaryButton>
          </div>
        </div>
      )}
    </FunnelShell>
  );
}
