"use client";

import { useEffect } from "react";
import Link from "next/link";
import { FunnelShell } from "@/components/funnel/funnel-shell";
import { trackFunnel } from "@/lib/funnel-tracking";
import { CTA_PULSE_DARK } from "@/lib/cta-pulse";
import { splitHeadline } from "@/lib/headline";
import { stripEmoji } from "@/lib/no-emoji";
import { CheckIcon, PlayIcon } from "@/components/ui/icons";

type GanchoContent = {
  badge_text: string;
  headline: string;
  subtitle: string;
  cta_text: string;
  cta_hint: string;
  trust_badge_1: string;
  trust_badge_2: string;
};

export default function LandingClient({ content }: { content: GanchoContent }) {
  useEffect(() => {
    trackFunnel("hook_view");
  }, []);

  return (
    <FunnelShell>
      <section className="relative space-y-9 py-4 text-center sm:space-y-11 sm:py-8">
        {/* Brilho verde suave atrás do título (só CSS) */}
        <div
          aria-hidden
          className="pointer-events-none absolute left-1/2 top-[18%] -z-0 h-[340px] w-[340px] -translate-x-1/2 rounded-full bg-[radial-gradient(circle,rgba(32,230,126,0.22)_0%,rgba(32,230,126,0.08)_45%,transparent_70%)] blur-2xl sm:h-[460px] sm:w-[460px]"
        />

        {/* Selo com ponto a pulsar */}
        <div className="animate-fade-up relative mx-auto inline-flex items-center gap-2.5 rounded-full border border-brand/25 bg-brand/[0.08] px-4 py-2">
          <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-brand animate-glow-pulse motion-reduce:animate-none" />
          <span className="text-[11px] font-semibold uppercase tracking-[0.18em] text-brandBright">
            {stripEmoji(content.badge_text)}
          </span>
        </div>

        {/* Título */}
        {/* Destaque: o texto entre *asteriscos* no admin, ou a última frase (ver lib/headline.ts). */}
        <h1 className="animate-fade-up relative text-balance text-[2.6rem] font-bold leading-[1.04] tracking-tight [animation-delay:0.1s] sm:text-5xl md:text-6xl">
          {splitHeadline(content.headline).map((part, i) =>
            part.highlight ? (
              <span
                key={i}
                className="bg-gradient-to-r from-brand via-accent to-brandBright bg-clip-text text-transparent [-webkit-box-decoration-break:clone] [box-decoration-break:clone]"
              >
                {part.text}
              </span>
            ) : (
              <span key={i}>{part.text}</span>
            )
          )}
        </h1>

        {/* Subtítulo */}
        <p className="animate-fade-up relative mx-auto max-w-xl text-pretty text-base leading-relaxed text-soft [animation-delay:0.2s] sm:text-lg">
          {content.subtitle}
        </p>

        {/* CTA */}
        <div className="animate-fade-up relative mx-auto max-w-sm space-y-3 [animation-delay:0.3s]">
          <Link
            href="/mensagem"
            className={`group relative inline-flex min-h-[56px] w-full items-center justify-center overflow-hidden rounded-xl bg-gradient-to-br from-brandDark via-brand to-accent px-6 py-4 text-base font-semibold text-[#04140c] shadow-hero transition-all duration-300 hover:scale-[1.02] hover:shadow-glow focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brandBright focus-visible:ring-offset-2 focus-visible:ring-offset-bg motion-reduce:transition-none motion-reduce:hover:scale-100 sm:text-lg ${CTA_PULSE_DARK}`}
          >
            <span className="pointer-events-none absolute inset-0 -translate-x-full bg-gradient-to-r from-transparent via-white/25 to-transparent transition-transform duration-[650ms] ease-in-out group-hover:translate-x-full motion-reduce:hidden" />
            <span className="relative inline-flex items-center gap-2.5">
              <PlayIcon className="h-4 w-4" />
              {stripEmoji(content.cta_text)}
            </span>
          </Link>
          <p className="text-sm text-soft">{content.cta_hint}</p>
        </div>

        {/* Selos de confiança */}
        <div className="animate-fade-up relative mx-auto flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-xs text-soft [animation-delay:0.4s]">
          {[content.trust_badge_1, content.trust_badge_2].map((t, i) => (
            <span key={i} className="inline-flex items-center gap-1.5">
              <CheckIcon className="h-3.5 w-3.5 text-brand" />
              {stripEmoji(t)}
            </span>
          ))}
        </div>
      </section>
    </FunnelShell>
  );
}
