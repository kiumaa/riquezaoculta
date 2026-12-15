"use client";

import { forwardRef, useEffect, useRef, useState } from "react";
import Image from "next/image";
import { AMOSTRA_H, AMOSTRA_W, type Amostra, type CustoExemplo } from "@/lib/metodo-amostras";
import { trackFunnel } from "@/lib/funnel-tracking";

type Props = {
  amostras: Amostra[];
  /** Nome da fuga sem artigo ("Generoso"), para o título do custo. */
  fugaNome: string;
  custo: CustoExemplo;
  /** CTA discreto: rola até à oferta (não abre o checkout). */
  onVerOferta: () => void;
};

const ARROW_CLASS =
  "flex h-11 w-11 items-center justify-center rounded-full border border-white/15 bg-white/[0.04] text-ink transition hover:bg-white/[0.1] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brandBright disabled:opacity-30";

function Arrow({ dir }: { dir: "prev" | "next" }) {
  return (
    <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5} aria-hidden="true">
      <path strokeLinecap="round" strokeLinejoin="round" d={dir === "prev" ? "M15 19l-7-7 7-7" : "M9 5l7 7-7 7"} />
    </svg>
  );
}

/**
 * Secção "Por dentro do método": páginas reais do livro e das fichas, escolhidas pela fuga da pessoa.
 * Tocar numa página abre-a em ecrã inteiro (<dialog> nativo) para se ler no telemóvel.
 */
export const AmostraMetodo = forwardRef<HTMLElement, Props>(function AmostraMetodo({ amostras, fugaNome, custo, onVerOferta }, ref) {
  const trackRef = useRef<HTMLDivElement>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [active, setActive] = useState(0);
  const [aberta, setAberta] = useState<number | null>(null);
  const total = amostras.length;

  function slideWidth() {
    const track = trackRef.current;
    const first = track?.firstElementChild as HTMLElement | null;
    if (!track || !first) return 0;
    const gap = parseFloat(getComputedStyle(track).columnGap) || 0;
    return first.offsetWidth + gap;
  }

  function goTo(i: number) {
    const track = trackRef.current;
    const w = slideWidth();
    if (!track || !w) return;
    track.scrollTo({ left: Math.max(0, Math.min(total - 1, i)) * w, behavior: "smooth" });
  }

  function onScroll() {
    const track = trackRef.current;
    const w = slideWidth();
    if (!track || !w) return;
    setActive(Math.max(0, Math.min(total - 1, Math.round(track.scrollLeft / w))));
  }

  function abrir(i: number) {
    setAberta(i);
    trackFunnel("preview_open");
  }

  // Abre/fecha o <dialog> conforme o estado (showModal dá o foco e o Esc de graça).
  useEffect(() => {
    const d = dialogRef.current;
    if (!d) return;
    if (aberta !== null && !d.open) d.showModal();
    if (aberta === null && d.open) d.close();
  }, [aberta]);

  // Sem scroll da página por trás da página aberta.
  useEffect(() => {
    if (aberta === null) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
    };
  }, [aberta]);

  const atual = aberta !== null ? amostras[aberta] : null;

  return (
    <section ref={ref} id="amostra" aria-labelledby="amostra-titulo" className="scroll-mt-6 space-y-4" aria-roledescription="carrossel">
      <div className="space-y-2 text-center">
        <p className="whitespace-nowrap text-xs font-semibold uppercase tracking-[0.16em] text-brandBright">Por dentro do método</p>
        <h2 id="amostra-titulo" className="text-balance text-xl font-semibold leading-snug text-ink">
          O que a tua fuga te custa, e como o método a fecha
        </h2>
        <p className="text-balance text-sm leading-relaxed text-soft">Páginas reais do manual e das fichas, escolhidas para o teu resultado.</p>
      </div>

      {/* O custo, à esquerda (lista de factos, não herói). Vermelho = o que se perde. */}
      <div className="space-y-2 rounded-xl border border-red-400/20 bg-red-400/[0.05] p-4 text-center">
        <p className="whitespace-nowrap text-xs font-semibold uppercase tracking-[0.16em] text-red-300">Quanto custa ser {fugaNome}</p>
        <p className="text-balance text-sm leading-relaxed text-ink/90">{custo.frase}</p>
        <p className="text-balance text-base font-semibold leading-snug text-red-300">{custo.destaque}</p>
      </div>

      <div
        ref={trackRef}
        onScroll={onScroll}
        className="-mx-4 flex snap-x snap-mandatory gap-3 overflow-x-auto scroll-smooth px-4 pb-1 [scrollbar-width:none] sm:-mx-6 sm:px-6 [&::-webkit-scrollbar]:hidden"
      >
        {amostras.map((a, i) => (
          <figure key={a.id} className="w-[78%] shrink-0 snap-center sm:w-[70%]" aria-roledescription="diapositivo" aria-label={`${i + 1} de ${total}`}>
            <button
              type="button"
              onClick={() => abrir(i)}
              aria-label={`Abrir em grande: ${a.legenda}`}
              className="block w-full overflow-hidden rounded-2xl border border-white/[0.08] shadow-panel transition hover:border-brand/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brandBright"
            >
              <Image
                src={a.src}
                alt={a.alt}
                width={AMOSTRA_W}
                height={AMOSTRA_H}
                sizes="(max-width: 448px) 78vw, 300px"
                loading="lazy"
                className="h-auto w-full"
              />
            </button>
            <figcaption className="mt-2 text-balance text-center text-xs leading-snug text-soft">{a.legenda}</figcaption>
          </figure>
        ))}
      </div>

      <p className="text-center text-xs text-soft">Toca numa página para a leres em grande.</p>

      <div className="flex items-center justify-center gap-3">
        <button type="button" onClick={() => goTo(active - 1)} disabled={active === 0} aria-label="Página anterior" className={ARROW_CLASS}>
          <Arrow dir="prev" />
        </button>
        <div className="flex gap-1.5">
          {amostras.map((a, i) => (
            <span
              key={a.id}
              aria-hidden="true"
              className={`h-1.5 rounded-full transition-all duration-300 ${i === active ? "w-5 bg-brand" : "w-1.5 bg-white/25"}`}
            />
          ))}
        </div>
        <button type="button" onClick={() => goTo(active + 1)} disabled={active === total - 1} aria-label="Página seguinte" className={ARROW_CLASS}>
          <Arrow dir="next" />
        </button>
      </div>

      <button
        type="button"
        onClick={onVerOferta}
        className="flex min-h-[44px] w-full items-center justify-center text-sm font-semibold text-brandBright underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brandBright"
      >
        Quero o método completo ↓
      </button>

      <dialog
        ref={dialogRef}
        aria-label={atual ? atual.legenda : "Página do manual"}
        onClose={() => setAberta(null)}
        onClick={e => {
          // Toque fora da página fecha.
          if (e.target === e.currentTarget) setAberta(null);
        }}
        className="fixed inset-0 !m-0 h-[100dvh] max-h-none w-full max-w-none bg-transparent p-0 backdrop:bg-black/90"
      >
        {atual && aberta !== null ? (
          <div className="mx-auto flex h-full w-full max-w-md flex-col px-4 pb-4 pt-4" onClick={e => e.target === e.currentTarget && setAberta(null)}>
            <div className="flex shrink-0 items-center justify-between gap-4 pb-3">
              <p className="min-w-0 truncate text-sm font-semibold text-ink">{atual.legenda}</p>
              <button
                type="button"
                onClick={() => setAberta(null)}
                aria-label="Fechar"
                autoFocus
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-white/10 text-2xl leading-none text-ink hover:bg-white/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brandBright"
              >
                <span aria-hidden="true">×</span>
              </button>
            </div>
            <div className="flex min-h-0 flex-1 items-center justify-center">
              <Image
                src={atual.src}
                alt={atual.alt}
                width={AMOSTRA_W}
                height={AMOSTRA_H}
                sizes="(max-width: 448px) 100vw, 448px"
                className="h-auto max-h-full w-auto max-w-full rounded-xl border border-white/10 object-contain"
              />
            </div>
            <div className="flex shrink-0 items-center justify-center gap-4 pt-3">
              <button type="button" onClick={() => setAberta(aberta - 1)} disabled={aberta === 0} aria-label="Página anterior" className={ARROW_CLASS}>
                <Arrow dir="prev" />
              </button>
              <span className="text-xs tabular-nums text-soft">
                {aberta + 1} de {total}
              </span>
              <button type="button" onClick={() => setAberta(aberta + 1)} disabled={aberta === total - 1} aria-label="Página seguinte" className={ARROW_CLASS}>
                <Arrow dir="next" />
              </button>
            </div>
          </div>
        ) : null}
      </dialog>
    </section>
  );
});
