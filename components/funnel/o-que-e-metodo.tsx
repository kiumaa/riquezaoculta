import Image from "next/image";
import { forwardRef } from "react";
import capaMetodo from "@/public/images/capa-metodo.webp";

type Props = {
  /** Nome da fuga principal, sem o artigo (ex.: "Generoso"). */
  fugaNome: string;
};

/** Resumo do produto antes das amostras: o que é, para quem, e o que faz com a fuga desta pessoa. Centrado, como o resto da página. */
export const OQueEMetodo = forwardRef<HTMLElement, Props>(function OQueEMetodo({ fugaNome }, ref) {
  return (
    <section ref={ref} aria-labelledby="o-que-e-titulo" className="scroll-mt-6 space-y-4 text-center">
      {/* A capa tem margem transparente em baixo: o -mb-2 aproxima o rótulo do livro visível. */}
      <Image src={capaMetodo} alt="Capa do manual Riqueza Oculta: O Método" className="mx-auto -mb-2 h-auto w-[120px]" sizes="120px" />
      <div className="space-y-2">
        <p className="whitespace-nowrap text-xs font-semibold uppercase tracking-[0.16em] text-brandBright">O que é o método</p>
        <h2 id="o-que-e-titulo" className="text-balance text-xl font-semibold leading-snug text-ink">
          O plano para o teu salário deixar de desaparecer
        </h2>
      </div>
      <p className="text-balance text-sm leading-relaxed text-soft">
        Passo a passo, descobres para onde vai cada kwanza, fechas a fuga que o teu diagnóstico encontrou e começas a guardar
        todos os meses, com o salário que já tens.
      </p>
      <p className="-mt-2 text-balance text-sm font-semibold leading-relaxed text-ink">
        No teu caso, começas por fechar a fuga do {fugaNome}.
      </p>
    </section>
  );
});
