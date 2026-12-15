import { CheckIcon, ChevronDownIcon } from "@/components/ui/icons";
import { METODO_PARTES, METODO_PERGUNTAS, METODO_RESULTADOS } from "@/lib/metodo-amostras";

type Props = {
  /** Parte do método onde se fecha a fuga principal (destacada na linha do tempo). */
  parteDaFuga: 1 | 2 | 3;
  /** CTA discreto: rola até à oferta (não abre o checkout). */
  onVerOferta: () => void;
};

/** Secção "Como funciona": o que é o produto, as 3 partes, o que se tem ao fim e as dúvidas comuns. Um eixo, à esquerda. */
export function ComoFunciona({ parteDaFuga, onVerOferta }: Props) {
  return (
    <section aria-labelledby="como-funciona-titulo" className="space-y-6">
      <div className="space-y-2 text-center">
        <p className="whitespace-nowrap text-xs font-semibold uppercase tracking-[0.16em] text-brandBright">Como funciona</p>
        <h2 id="como-funciona-titulo" className="text-balance text-xl font-semibold leading-snug text-ink">
          30 dias. Uma tarefa por dia. Menos de 15 minutos.
        </h2>
        <p className="text-balance text-sm leading-relaxed text-soft">
          Não precisas de ganhar mais nem de perceber de finanças. Tens um manual de 73 páginas feito para ler no telemóvel e 8
          fichas para preencher. Cada dia diz-te o que fazer e porquê.
        </p>
      </div>

      <ol className="space-y-3" aria-label="As 3 partes do método">
        {METODO_PARTES.map(p => {
          const destaque = p.parte === parteDaFuga;
          return (
            <li
              key={p.parte}
              className={`flex gap-3 rounded-xl border p-4 ${destaque ? "border-brand/30 bg-brand/[0.06]" : "border-white/[0.07] bg-white/[0.02]"}`}
            >
              <span
                aria-hidden="true"
                className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-sm font-semibold ${
                  destaque ? "bg-brand text-[#04140c]" : "bg-white/[0.06] text-ink"
                }`}
              >
                {p.parte}
              </span>
              <div className="min-w-0 space-y-1">
                <p className="flex flex-wrap items-baseline gap-x-2 text-base font-semibold leading-snug text-ink">
                  <span>
                    Parte {p.parte}: {p.nome}
                  </span>
                  <span className="text-xs font-medium text-soft">{p.dias}</span>
                </p>
                <p className="text-sm leading-relaxed text-ink/80">{p.texto}</p>
                {destaque ? <p className="text-xs font-semibold text-brandBright">É aqui que fechas a tua fuga.</p> : null}
              </div>
            </li>
          );
        })}
      </ol>

      <div className="space-y-3">
        <h3 className="whitespace-nowrap text-center text-xs font-semibold uppercase tracking-[0.16em] text-soft">Ao fim dos 30 dias tens</h3>
        <ul className="mx-auto w-fit space-y-3">
          {METODO_RESULTADOS.map(r => (
            <li key={r} className="flex items-start gap-3 text-sm leading-5 text-ink/90">
              <CheckIcon className="h-5 w-4 shrink-0 text-brand" />
              <span>{r}</span>
            </li>
          ))}
        </ul>
        <p className="text-center text-sm text-soft">Tudo com o salário que tens hoje.</p>
      </div>

      <div className="space-y-3">
        <h3 className="whitespace-nowrap text-center text-xs font-semibold uppercase tracking-[0.16em] text-soft">Perguntas comuns</h3>
        <div className="space-y-2">
          {METODO_PERGUNTAS.map(q => (
            <details
              key={q.pergunta}
              className="group rounded-xl border border-white/[0.07] bg-white/[0.02] open:border-brand/25 [&_summary::-webkit-details-marker]:hidden"
            >
              <summary className="flex min-h-[48px] cursor-pointer list-none items-center justify-between gap-4 px-4 text-sm font-semibold text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brandBright">
                <span>{q.pergunta}</span>
                <ChevronDownIcon className="h-5 w-5 shrink-0 text-brandBright transition-transform duration-300 group-open:rotate-180 motion-reduce:transition-none" />
              </summary>
              <p className="px-4 pb-4 text-sm leading-relaxed text-ink/80">{q.resposta}</p>
            </details>
          ))}
        </div>
      </div>

      <button
        type="button"
        onClick={onVerOferta}
        className="flex min-h-[44px] w-full items-center justify-center text-sm font-semibold text-brandBright underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brandBright"
      >
        Ver o preço de hoje ↓
      </button>
    </section>
  );
}
