"use client";

import { useRef, useState } from "react";
import Image, { type StaticImageData } from "next/image";
import prova1 from "@/public/provas-sociais/prova-1.jpeg";
import prova2 from "@/public/provas-sociais/prova-2.jpeg";
import prova3 from "@/public/provas-sociais/prova-3.jpeg";
import prova4 from "@/public/provas-sociais/prova-4.jpeg";
import prova5 from "@/public/provas-sociais/prova-5.jpeg";

// Conversas reais de WhatsApp de leitores do "1M em Uma Semana" (o bump do checkout).
// As legendas dizem só o que está escrito em cada conversa.
const SLIDES: { src: StaticImageData; caption: string }[] = [
  { src: prova1, caption: "Fechou o primeiro cliente de 50.000 Kz" },
  { src: prova2, caption: "Comprou à noite; no dia seguinte já tinha 2 vendas fechadas" },
  { src: prova3, caption: "Ia pedir a devolução e acabou a refazer a copy do negócio" },
  { src: prova4, caption: "Ganhou confiança para começar a apresentar os seus serviços" },
  { src: prova5, caption: "Comprou desconfiado; achou tudo direto e fácil de aplicar" }
];

export function ProvasLeitores() {
  const trackRef = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(0);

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
    const target = Math.max(0, Math.min(SLIDES.length - 1, i));
    track.scrollTo({ left: target * w, behavior: "smooth" });
  }

  function onScroll() {
    const track = trackRef.current;
    const w = slideWidth();
    if (!track || !w) return;
    setActive(Math.max(0, Math.min(SLIDES.length - 1, Math.round(track.scrollLeft / w))));
  }

  return (
    <section className="space-y-4" aria-labelledby="provas-titulo" aria-roledescription="carrossel">
      <div className="space-y-1.5 text-center">
        <h2 id="provas-titulo" className="text-balance text-lg font-semibold leading-snug text-ink">
          Algumas conversas com quem já aplicou o nosso Método
        </h2>
        <p className="text-xs text-soft">Partilhadas com autorização.</p>
      </div>

      <div
        ref={trackRef}
        onScroll={onScroll}
        className="-mx-4 flex snap-x snap-mandatory gap-3 overflow-x-auto scroll-smooth px-4 pb-1 [scrollbar-width:none] sm:-mx-6 sm:px-6 [&::-webkit-scrollbar]:hidden"
      >
        {SLIDES.map((s, i) => (
          <figure
            key={i}
            className="w-[78%] shrink-0 snap-center sm:w-[70%]"
            aria-roledescription="diapositivo"
            aria-label={`${i + 1} de ${SLIDES.length}`}
          >
            <Image
              src={s.src}
              alt={`Conversa de WhatsApp com um leitor do 1M em Uma Semana: ${s.caption.toLowerCase()}.`}
              sizes="(max-width: 448px) 78vw, 300px"
              loading="lazy"
              placeholder="blur"
              className="h-auto w-full rounded-2xl border border-white/[0.08] shadow-panel"
            />
            <figcaption className="mt-2 text-balance text-center text-xs leading-snug text-soft">{s.caption}</figcaption>
          </figure>
        ))}
      </div>

      <div className="flex items-center justify-center gap-3">
        <button
          type="button"
          onClick={() => goTo(active - 1)}
          disabled={active === 0}
          aria-label="Conversa anterior"
          className="flex h-9 w-9 items-center justify-center rounded-full border border-white/15 bg-white/[0.04] text-ink transition hover:bg-white/[0.1] disabled:opacity-30"
        >
          <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5} aria-hidden="true">
            <path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" />
          </svg>
        </button>
        <div className="flex gap-1.5">
          {SLIDES.map((_, i) => (
            <button
              key={i}
              type="button"
              onClick={() => goTo(i)}
              aria-label={`Ver conversa ${i + 1}`}
              aria-current={i === active ? "true" : undefined}
              className={`h-1.5 rounded-full transition-all duration-300 ${i === active ? "w-5 bg-brand" : "w-1.5 bg-white/25"}`}
            />
          ))}
        </div>
        <button
          type="button"
          onClick={() => goTo(active + 1)}
          disabled={active === SLIDES.length - 1}
          aria-label="Conversa seguinte"
          className="flex h-9 w-9 items-center justify-center rounded-full border border-white/15 bg-white/[0.04] text-ink transition hover:bg-white/[0.1] disabled:opacity-30"
        >
          <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5} aria-hidden="true">
            <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
          </svg>
        </button>
      </div>

      <p className="text-balance text-center text-xs text-soft">
        O 1M em Uma Semana aparece no checkout como oferta extra, opcional.
      </p>
    </section>
  );
}
