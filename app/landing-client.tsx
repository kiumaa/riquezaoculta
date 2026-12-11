"use client";

import { useEffect } from "react";
import Link from "next/link";
import { FunnelShell } from "@/components/funnel/funnel-shell";
import { trackFunnel } from "@/lib/funnel-tracking";
import { CTA_PULSE_DARK } from "@/lib/cta-pulse";
import { headlineWords } from "@/lib/headline";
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

  const words = headlineWords(content.headline);
  // Palavras a cada 70 ms; o subtítulo entra quando a última palavra está quase assente, e o CTA logo a seguir.
  const WORD_STEP = 70;
  const WORDS_START = 120;
  const subDelay = WORDS_START + words.length * WORD_STEP + 250;
  const ctaDelay = subDelay + 180;

  return (
    <FunnelShell>
      <section className="relative -mt-[4vh] space-y-6 text-center sm:space-y-8">
        {/* Brilho verde suave atrás do título (só CSS) */}
        <div
          aria-hidden
          className="pointer-events-none absolute left-1/2 top-[22%] -z-0 h-[340px] w-[340px] -translate-x-1/2 rounded-full bg-[radial-gradient(circle,rgba(32,230,126,0.22)_0%,rgba(32,230,126,0.08)_45%,transparent_70%)] blur-2xl sm:h-[460px] sm:w-[460px]"
        />

        {/* Selo com ponto a pulsar: sempre numa linha */}
        <div className="animate-fade-in relative mx-auto inline-flex max-w-full items-center gap-2 whitespace-nowrap rounded-full border border-brand/25 bg-brand/[0.08] px-3.5 py-1.5">
          <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-brand animate-glow-pulse motion-reduce:animate-none" />
          <span className="text-[11px] font-semibold uppercase tracking-[0.06em] text-brandBright">{stripEmoji(content.badge_text)}</span>
        </div>

        {/* Título: o ponto focal. Destaque = texto entre *asteriscos* no admin, ou a última frase (lib/headline.ts).
            Cada palavra sobe e aparece em cascata; em movimento reduzido aparece tudo de uma vez. */}
        {/* Título e subtítulo partilham a mesma largura: o bloco mede a linha mais larga do título
            e o subtítulo ocupa exactamente essa largura (max-w em do bloco). */}
        <div className="relative mx-auto max-w-[8.6em] space-y-5 sm:space-y-6 text-[clamp(2.125rem,9.2vw,2.5rem)] sm:text-5xl md:text-[3.5rem]">
        <h1 className="relative text-balance text-[0.86em] font-extrabold uppercase leading-[1.04] tracking-[-0.02em]">
          {words.map((w, i) => (
            <span key={i}>
              <span
                className={`animate-word-rise inline-block pb-[0.06em] ${
                  w.highlight ? "text-brand [text-shadow:0_0_28px_rgba(32,230,126,0.45)]" : ""
                }`}
                style={{ animationDelay: `${WORDS_START + i * WORD_STEP}ms` }}
              >
                {w.word}
              </span>
              {w.space ? " " : null}
            </span>
          ))}
        </h1>

        {/* Subtítulo */}
        <p
          className="animate-fade-in relative text-pretty text-[15px] font-normal leading-relaxed text-soft/90 sm:text-lg"
          style={{ animationDelay: `${subDelay}ms` }}
        >
          {content.subtitle}
        </p>
        </div>

        {/* CTA */}
        <div className="animate-fade-in relative mx-auto max-w-sm space-y-3 pt-2" style={{ animationDelay: `${ctaDelay}ms` }}>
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
        <div
          className="animate-fade-in relative mx-auto flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-xs text-soft"
          style={{ animationDelay: `${ctaDelay + 150}ms` }}
        >
          {[content.trust_badge_1, content.trust_badge_2].map((t, i) => (
            <span key={i} className="inline-flex items-center gap-1.5">
              <CheckIcon className="h-3.5 w-3.5 text-brand" />
              {stripEmoji(t)}
            </span>
          ))}
        </div>

        {/* Para quem já pagou e perdeu o link (outro telemóvel, mensagem apagada) */}
        <p
          className="animate-fade-in relative pt-4 text-[13px] text-soft/80"
          style={{ animationDelay: `${ctaDelay + 300}ms` }}
        >
          Já compraste?{" "}
          <Link href="/acesso" className="font-medium text-brandBright underline-offset-4 hover:underline">
            Recupera o teu acesso
          </Link>
        </p>
      </section>
    </FunnelShell>
  );
}
