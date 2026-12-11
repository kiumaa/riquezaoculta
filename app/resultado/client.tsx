"use client";

import { type CSSProperties, type SVGProps, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import Image from "next/image";
import { useRouter } from "next/navigation";
import type { LottieRefCurrentProps } from "lottie-react";
import animationData from "@/assets/Future tech Ui.json";
import riquezaCover from "@/assets/ebook_cover_3d.webp";
import { ChatWidget } from "@/components/funnel/chat-widget";
import { FunnelShell } from "@/components/funnel/funnel-shell";
import { GlassCard } from "@/components/funnel/glass-card";
import { PrimaryButton } from "@/components/funnel/primary-button";
import { ProvasLeitores } from "@/components/funnel/provas-leitores";
import { SocialProofBar } from "@/components/funnel/social-proof-bar";
import { CURRENT_CATALOG, productNames } from "@/lib/catalog";
import { getFuga } from "@/lib/diagnostico/engine";
import { FUGAS } from "@/lib/diagnostico/fugas";
import { formatPriceKz } from "@/lib/format";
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

/** Cor do cartão pela posição da fuga: a maior é o alerta, a segunda o aviso, as outras ficam calmas. */
function rankColor(rank: number) {
  if (rank === 0)
    return {
      text: "text-red-400",
      bar: "from-red-700 to-red-400",
      glow: "[box-shadow:0_0_12px_rgba(248,113,113,0.5)]",
      card: "border-red-400/25 bg-red-400/[0.06]"
    };
  if (rank === 1)
    return {
      text: "text-yellow-400",
      bar: "from-yellow-600 to-yellow-400",
      glow: "[box-shadow:0_0_12px_rgba(234,179,8,0.45)]",
      card: "border-yellow-400/[0.15] bg-yellow-400/[0.04]"
    };
  return {
    text: "text-brand",
    bar: "from-brandDark to-brand",
    glow: "",
    card: "border-white/[0.07] bg-white/[0.02]"
  };
}

function CheckIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" viewBox="0 0 24 24" {...props}>
      <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14" />
      <path d="M22 4L12 14.01l-3-3" />
    </svg>
  );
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
  const heroCtaRef = useRef<HTMLButtonElement | null>(null);
  const [inView, setInView] = useState<{ offer?: boolean; heroCta?: boolean }>({});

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

  // CTA fixo: observa a oferta e o botão do topo; só aparece quando nenhum está à vista.
  useEffect(() => {
    if (!ready) return;
    const offer = offerRef.current;
    const hero = heroCtaRef.current;
    if (!offer || !hero || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(entries => {
      setInView(prev => {
        const next = { ...prev };
        for (const e of entries) {
          if (e.target === offer) next.offer = e.isIntersecting;
          if (e.target === hero) next.heroCta = e.isIntersecting;
        }
        return next;
      });
    });
    io.observe(offer);
    io.observe(hero);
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
  const showSticky = shouldShowStickyCta(inView);

  function onCta() {
    trackFunnel("offer_click");
    router.push("/checkout/pagamento?product=ebook");
  }

  function scrollToOffer() {
    offerRef.current?.scrollIntoView({ behavior: reducedMotion ? "auto" : "smooth", block: "start" });
  }

  return (
    <FunnelShell>
      <ChatWidget />
      <Particles />
      <div className="relative z-10 mx-auto w-full max-w-md space-y-6 pb-24">
        {/* ── Revelação ── */}
        <GlassCard>
          <div className="space-y-6 text-center">
            <div className="space-y-4">
              <p className="text-[11px] font-medium uppercase tracking-[0.2em] text-brandBright">
                <span aria-hidden="true" className="mr-2 inline-block animate-glow-pulse motion-reduce:animate-none">
                  ◆
                </span>
                Análise concluída
              </p>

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

              <h1 className="text-balance text-2xl font-semibold leading-tight text-ink sm:text-3xl">
                {firstName ? `${firstName}, o teu resultado revela…` : "O teu resultado revela…"}
                <span className="mt-3 block text-[11px] font-medium uppercase tracking-[0.18em] text-soft">{content.eyebrow}</span>
                <span className="mt-1 block bg-gradient-to-r from-brand via-accent to-brandBright bg-clip-text text-4xl font-bold text-transparent sm:text-5xl">
                  {principal.nome}
                </span>
              </h1>
              <p className="text-base leading-relaxed text-soft">{principal.resumo}</p>
            </div>

            {/* Cartões das fugas, da maior para a menor */}
            <ul className="grid grid-cols-2 gap-3" aria-label="As tuas fugas de dinheiro, da maior para a menor">
              {bars.map(({ fuga, pct }, rank) => {
                const color = rankColor(rank);
                const width = Math.max(0, Math.min(100, pct));
                const isMain = fuga.id === principal.id;
                return (
                  <li
                    key={fuga.id}
                    className={`relative overflow-hidden rounded-xl border p-3.5 text-left shadow-[inset_0_1px_0_rgba(255,255,255,0.02)] ${color.card}`}
                  >
                    <div className="mb-2 flex items-start justify-between gap-2">
                      <span aria-hidden="true" className="text-xl leading-none">
                        {fuga.icone}
                      </span>
                      <span className={`text-xl font-bold tabular-nums leading-none ${color.text}`}>{pct}%</span>
                    </div>
                    <p className="text-[13px] font-semibold leading-tight text-ink">{fuga.nome}</p>
                    <p className="mb-2.5 mt-0.5 h-4 text-[10px] font-semibold uppercase tracking-[0.16em] text-muted">
                      {isMain ? <span className="text-red-300">principal</span> : null}
                    </p>
                    <div className="h-[3px] overflow-hidden rounded-full bg-white/[0.06]">
                      <div
                        className={`h-full rounded-full bg-gradient-to-r ${color.bar} ${color.glow} transition-[width] duration-1000 ease-out [width:var(--pct)] motion-reduce:transition-none`}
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
              onClick={scrollToOffer}
              className="min-h-[56px] text-base focus-visible:ring-2 focus-visible:ring-brandBright focus-visible:ring-offset-2 focus-visible:ring-offset-bg"
            >
              Ver como fechar esta fuga ↓
            </PrimaryButton>

            {/* Resultado completo (colapsável, fechado por defeito) */}
            <div className="space-y-4 border-t border-white/5 pt-5 text-left">
              <button
                type="button"
                aria-expanded={expanded}
                aria-controls="resultado-completo"
                onClick={() => setExpanded(v => !v)}
                className="flex w-full items-center justify-between gap-3 rounded-xl border border-brand/25 bg-brand/[0.07] px-4 py-3 transition-colors duration-300 hover:border-brand/40 hover:bg-brand/[0.12] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brandBright"
              >
                <span className="flex min-w-0 items-center gap-2.5">
                  <span aria-hidden="true" className="h-2 w-2 shrink-0 animate-pulse rounded-full bg-brand motion-reduce:animate-none" />
                  <span className="min-w-0">
                    <span className="block text-[10px] font-bold uppercase tracking-widest text-brandBright">
                      {expanded ? "Fechar" : "Ler mais"}
                    </span>
                    <span className="block text-sm font-semibold text-ink">
                      {expanded ? "Esconder o resultado completo" : "Ver o meu resultado completo"}
                    </span>
                  </span>
                </span>
                <svg
                  aria-hidden="true"
                  className={`h-5 w-5 shrink-0 text-brandBright transition-transform duration-300 motion-reduce:transition-none ${expanded ? "rotate-180" : ""}`}
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                >
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M19 9l-7 7-7-7" />
                </svg>
              </button>

              {expanded && (
                <div id="resultado-completo" className="animate-fade-up space-y-5">
                  <div className="space-y-3">
                    <h2 className="text-sm font-semibold uppercase tracking-[0.14em] text-brandBright">Todas as tuas fugas</h2>
                    <ul className="space-y-3">
                      {bars.map(({ fuga, pct }) => {
                        const isMain = fuga.id === principal.id;
                        return (
                          <li key={fuga.id}>
                            <div className="mb-1.5 flex items-center justify-between gap-3 text-sm">
                              <span className={isMain ? "font-semibold text-ink" : "text-soft"}>
                                <span aria-hidden="true">{fuga.icone} </span>
                                {fuga.nome}
                              </span>
                              <span className={`tabular-nums ${isMain ? "font-semibold text-brandBright" : "text-soft"}`}>{pct}%</span>
                            </div>
                            <div className="h-2 w-full overflow-hidden rounded-full bg-white/10">
                              <div
                                className={`h-full rounded-full bg-gradient-to-r from-brandDark to-brand ${isMain ? "" : "opacity-60"}`}
                                style={{ width: `${Math.max(0, Math.min(100, pct))}%` }}
                              />
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  </div>

                  <div className="space-y-3 rounded-xl border border-white/[0.07] bg-black/30 p-4">
                    <h2 className="text-base font-semibold text-ink">
                      <span aria-hidden="true">{principal.icone} </span>
                      {principal.nome}
                    </h2>
                    <p className="text-sm leading-relaxed text-ink/90">{principal.descricao}</p>
                    <p className="inline-flex rounded-full border border-brand/30 bg-brand/[0.08] px-3 py-1.5 text-xs font-medium text-brandBright">
                      O método resolve isto na {principal.parteMetodoTexto}
                    </p>
                  </div>

                  {segunda ? (
                    <p className="text-sm leading-relaxed text-soft">
                      <span className="font-semibold text-ink">
                        A tua 2.ª fuga: <span aria-hidden="true">{segunda.fuga.icone} </span>
                        {segunda.fuga.nome} ({segunda.pct}%).
                      </span>{" "}
                      {segunda.fuga.resumo} Trabalhada na {segunda.fuga.parteMetodoTexto}.
                    </p>
                  ) : null}
                </div>
              )}
            </div>
          </div>
        </GlassCard>

        {/* ── Oferta ── */}
        <section
          id="oferta"
          ref={offerRef}
          aria-labelledby="oferta-titulo"
          className="relative scroll-mt-6 overflow-hidden rounded-2xl border border-brand/20 bg-brand/[0.08] p-5 sm:p-6"
        >
          <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-brand/30 to-transparent" />

          <div className="space-y-5">
            <p className="text-center text-[11px] font-medium uppercase tracking-[0.2em] text-brandBright">
              <span aria-hidden="true" className="mr-2 inline-block animate-glow-pulse motion-reduce:animate-none">
                ◆
              </span>
              O próximo passo
            </p>

            <div className="mx-auto w-full max-w-[280px] drop-shadow-[0_20px_40px_rgba(32,230,126,0.15)]">
              <Image src={riquezaCover} alt={productName} className="w-full rounded-xl object-contain" sizes="280px" />
            </div>

            <div className="space-y-2 text-center">
              <h2 id="oferta-titulo" className="text-2xl font-bold text-ink">
                {productName}
              </h2>
              <p className="text-balance text-base font-medium leading-snug text-ink/90">{content.offer_headline}</p>
              <p className="text-sm leading-relaxed text-soft">{content.offer_subheading}</p>
            </div>

            <div className="flex items-end justify-center gap-3 font-semibold">
              <span className="text-lg text-soft/50 line-through">
                <span className="sr-only">Preço original </span>
                {formatPriceKz(prices.priceOriginal)}
              </span>
              <span className="text-4xl leading-none tracking-tight text-brand">
                <span className="sr-only">Preço de hoje </span>
                {formatPriceKz(prices.pricePromo)}
              </span>
            </div>

            <ul className="space-y-2.5">
              {content.bullets.map((b, i) => (
                <li key={i} className="flex items-start gap-3 text-sm leading-snug text-ink/90">
                  <CheckIcon aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-brand" />
                  <span>{b}</span>
                </li>
              ))}
            </ul>

            <p className="rounded-xl border border-white/10 bg-black/20 px-4 py-3 text-center text-sm text-soft">
              {content.guarantee_text}
            </p>

            <SocialProofBar />

            <PrimaryButton
              type="button"
              onClick={onCta}
              className="min-h-[56px] text-base focus-visible:ring-2 focus-visible:ring-brandBright focus-visible:ring-offset-2 focus-visible:ring-offset-bg"
            >
              {content.cta_text}
            </PrimaryButton>

            <p className="text-center text-sm text-soft">{content.closing_text}</p>
          </div>
        </section>

        {/* ── Conversas reais ── */}
        <GlassCard>
          <ProvasLeitores />
        </GlassCard>
      </div>

      {/* ── CTA fixo: só quando nem a oferta nem o botão do topo estão à vista.
             À direita fica espaço para a bolha da Sofia (16px + 40px + folga). ── */}
      {showSticky && (
        <div
          className="fixed z-40 animate-fade-up"
          style={{ left: "16px", right: "72px", bottom: "max(16px, env(safe-area-inset-bottom, 16px))" }}
        >
          <PrimaryButton
            type="button"
            onClick={onCta}
            className="min-h-[48px] text-[15px] focus-visible:ring-2 focus-visible:ring-brandBright focus-visible:ring-offset-2 focus-visible:ring-offset-bg"
          >
            {content.cta_text}
          </PrimaryButton>
        </div>
      )}
    </FunnelShell>
  );
}
