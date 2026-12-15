import Image from "next/image";
import { forwardRef } from "react";
import capaMetodo from "@/public/images/capa-metodo.webp";

type Props = {
  /** Nome da fuga principal, sem o artigo (ex.: "Generoso"). */
  fugaNome: string;
};

/** Resumo do produto antes das amostras: o que é, para quem, e o que faz com a fuga desta pessoa. Um eixo, à esquerda. */
export const OQueEMetodo = forwardRef<HTMLElement, Props>(function OQueEMetodo({ fugaNome }, ref) {
  return (
    <section ref={ref} aria-labelledby="o-que-e-titulo" className="scroll-mt-6 space-y-4">
      {/* Livro à esquerda, rótulo e título à direita: a capa tem margem transparente, por isso encosta à margem do card. */}
      <div className="flex items-center gap-1">
        <Image
          src={capaMetodo}
          alt="Livro Riqueza Oculta: O Método"
          className="-my-2 -ml-[17px] h-auto w-[104px] shrink-0"
          sizes="104px"
        />
        <div className="min-w-0 space-y-2">
          <p className="whitespace-nowrap text-xs font-semibold uppercase tracking-[0.16em] text-brandBright">O que é o método</p>
          <h2 id="o-que-e-titulo" className="text-balance text-xl font-semibold leading-snug text-ink">
            Um guia de 30 dias para o teu salário deixar de fugir
          </h2>
        </div>
      </div>
      <p className="text-pretty text-sm leading-relaxed text-soft">
        O Riqueza Oculta: O Método é um programa prático, passo a passo, feito para quem ganha em kwanzas. Não é uma fórmula
        para enriquecer depressa. Ensina‑te a ver para onde vai cada kwanza, a fechar a fuga que o teu diagnóstico encontrou e a
        começar a guardar, com o salário que tens hoje.
      </p>
      <p className="-mt-2 text-balance text-sm font-semibold leading-relaxed text-ink">
        No teu caso, o método começa por fechar a fuga do {fugaNome}.
      </p>
    </section>
  );
});
