"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { ChatWidget } from "@/components/funnel/chat-widget";
import { FunnelShell } from "@/components/funnel/funnel-shell";
import { GlassCard } from "@/components/funnel/glass-card";
import { PrimaryButton } from "@/components/funnel/primary-button";
import { ProvasLeitores } from "@/components/funnel/provas-leitores";
import { SocialProofBar } from "@/components/funnel/social-proof-bar";
import { getFuga } from "@/lib/diagnostico/engine";
import { FUGAS } from "@/lib/diagnostico/fugas";
import { formatPriceKz } from "@/lib/format";
import { trackFunnel } from "@/lib/funnel-tracking";
import { useFunnelStore } from "@/lib/store/funnel-store";

type ResultadoContent = {
  eyebrow: string;
  offer_headline: string;
  offer_subheading: string;
  bullets: string[];
  guarantee_text: string;
  cta_text: string;
  closing_text: string;
};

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

  // Ordem decrescente; o sort é estável, por isso o empate mantém a ordem do ficheiro de dados.
  const bars = useMemo(() => {
    if (!diagnostico) return [];
    return FUGAS.map(f => ({ fuga: f, pct: diagnostico.percentagens[f.id] ?? 0 })).sort((a, b) => b.pct - a.pct);
  }, [diagnostico]);

  if (!ready || !diagnostico) return null;

  const principal = getFuga(diagnostico.principal);
  if (!principal) return null;
  const firstName = name.trim().split(/\s+/)[0];

  function onCta() {
    trackFunnel("offer_click");
    router.push("/checkout/pagamento?product=ebook");
  }

  return (
    <FunnelShell>
      <ChatWidget />
      <div className="mx-auto w-full max-w-md space-y-6">
        <header className="space-y-2 text-center">
          <p className="text-xs font-medium uppercase tracking-[0.18em] text-brandBright">
            {firstName ? `${firstName}, ${content.eyebrow}` : content.eyebrow}
          </p>
          <h1 className="text-balance text-4xl font-semibold leading-tight text-ink sm:text-5xl">{principal.nome}</h1>
          <p className="text-base leading-relaxed text-soft">{principal.resumo}</p>
        </header>

        <GlassCard>
          <ul className="space-y-4" aria-label="As tuas fugas de dinheiro, da maior para a menor">
            {bars.map(({ fuga, pct }) => {
              const isMain = fuga.id === principal.id;
              return (
                <li key={fuga.id} className={isMain ? "rounded-xl bg-brand/[0.08] p-3 ring-1 ring-brand/40" : "px-3"}>
                  <div className="mb-1.5 flex items-center justify-between gap-3 text-sm">
                    <span className={isMain ? "font-semibold text-ink" : "text-soft"}>
                      <span aria-hidden="true">{fuga.icone} </span>
                      {fuga.nome}
                      {isMain ? <span className="ml-2 text-xs font-medium text-brandBright">principal</span> : null}
                    </span>
                    <span className={isMain ? "font-semibold text-brandBright" : "text-soft"}>{pct}%</span>
                  </div>
                  <div className="h-2.5 w-full overflow-hidden rounded-full bg-white/10">
                    <div
                      className={`h-full rounded-full bg-gradient-to-r from-brandDark to-brand transition-[width] duration-700 motion-reduce:transition-none ${isMain ? "" : "opacity-60"}`}
                      style={{ width: `${Math.max(0, Math.min(100, pct))}%` }}
                    />
                  </div>
                </li>
              );
            })}
          </ul>
        </GlassCard>

        <GlassCard>
          <p className="text-sm leading-relaxed text-ink/90">{principal.descricao}</p>
          <p className="mt-4 inline-flex rounded-full border border-brand/30 bg-brand/[0.08] px-3 py-1.5 text-xs font-medium text-brandBright">
            {principal.parteMetodoTexto}
          </p>
        </GlassCard>

        <GlassCard>
          <section className="space-y-5" aria-labelledby="oferta-titulo">
            <div className="space-y-2 text-center">
              <h2 id="oferta-titulo" className="text-balance text-xl font-semibold leading-snug text-ink">
                {content.offer_headline}
              </h2>
              <p className="text-sm leading-relaxed text-soft">{content.offer_subheading}</p>
            </div>

            <ul className="space-y-2.5">
              {content.bullets.map((b, i) => (
                <li key={i} className="flex items-start gap-2.5 text-sm leading-snug text-ink/90">
                  <span aria-hidden="true" className="mt-0.5 text-brand">
                    ✓
                  </span>
                  <span>{b}</span>
                </li>
              ))}
            </ul>

            <div className="text-center">
              <p className="text-sm text-soft">
                <span className="sr-only">Preço original </span>
                <span className="line-through">{formatPriceKz(prices.priceOriginal)}</span>
              </p>
              <p className="text-4xl font-semibold leading-none text-brand">
                <span className="sr-only">Preço de hoje </span>
                {formatPriceKz(prices.pricePromo)}
              </p>
            </div>

            <p className="rounded-xl border border-white/10 bg-black/20 px-4 py-3 text-center text-sm text-soft">
              {content.guarantee_text}
            </p>

            <SocialProofBar />

            <PrimaryButton type="button" onClick={onCta} className="min-h-[56px] text-base focus-visible:ring-2 focus-visible:ring-brandBright focus-visible:ring-offset-2 focus-visible:ring-offset-bg">
              {content.cta_text}
            </PrimaryButton>

            <p className="text-center text-sm text-soft">{content.closing_text}</p>
          </section>
        </GlassCard>

        <GlassCard>
          <ProvasLeitores />
        </GlassCard>
      </div>
    </FunnelShell>
  );
}
