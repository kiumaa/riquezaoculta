"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { FunnelShell } from "@/components/funnel/funnel-shell";
import { PrimaryButton } from "@/components/funnel/primary-button";

const inputClass =
  "h-12 w-full rounded-xl border border-white/12 bg-black/30 px-4 text-base font-light text-ink outline-none transition placeholder:text-soft/80 focus-visible:ring-2 focus-visible:ring-brandBright";

/**
 * "Já compraste? Recupera o teu acesso". Com o número da compra paga, a entrega abre logo
 * aqui (onFound recebe a referência da compra).
 */
export function RecoverAccess({ onFound }: { onFound: (reference: string) => void }) {
  const [phone, setPhone] = useState("");
  const [loading, setLoading] = useState(false);
  const [notFound, setNotFound] = useState(false);
  const [error, setError] = useState("");

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    const digits = phone.replace(/\D/g, "");
    if (digits.length < 9) {
      setError("Escreve o número com que pagaste, com 9 dígitos.");
      return;
    }
    setError("");
    setNotFound(false);
    setLoading(true);
    try {
      const res = await fetch("/api/acesso/recuperar", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone: digits.length === 9 ? `244${digits}` : digits })
      });
      const d = (await res.json().catch(() => null)) as { found?: boolean; reference?: string; error?: string } | null;
      if (res.ok && d?.found && d.reference) {
        onFound(d.reference);
        return;
      }
      if (res.ok) setNotFound(true);
      else {
        setError(d?.error ?? "Não foi possível enviar agora. Tenta outra vez.");
      }
    } catch {
      setError("Sem ligação. Verifica a internet e tenta outra vez.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <FunnelShell>
      <section className="mx-auto w-full max-w-md space-y-6">
        <div className="space-y-2 text-center">
          <p className="text-xs font-medium uppercase tracking-[0.18em] text-brandBright">Já compraste?</p>
          <h1 className="text-balance text-2xl font-semibold leading-tight sm:text-3xl">Recupera o teu acesso</h1>
          <p className="text-pretty text-sm leading-relaxed text-soft">
            Escreve o número de WhatsApp com que pagaste. Se a compra estiver paga, o teu acesso abre já aqui.
          </p>
        </div>

        <form onSubmit={onSubmit} className="space-y-4" noValidate>
          <div className="space-y-1.5">
            <label htmlFor="recuperar-whatsapp" className="text-xs font-semibold uppercase tracking-[0.16em] text-soft">
              WhatsApp
            </label>
            <div className="flex gap-2">
              <span className="flex h-12 shrink-0 items-center rounded-xl border border-white/12 bg-black/30 px-3 text-sm text-soft">+244</span>
              <input
                id="recuperar-whatsapp"
                value={phone}
                onChange={e => setPhone(e.target.value)}
                placeholder="9XX XXX XXX"
                inputMode="tel"
                autoComplete="tel-national"
                maxLength={16}
                className={`${inputClass} min-w-0 flex-1`}
              />
            </div>
          </div>

          {notFound ? (
            <p role="alert" className="text-pretty text-sm leading-relaxed text-soft">
              Não encontrámos uma compra paga com este número. Confirma que é o número com que pagaste.
            </p>
          ) : null}

          {error ? (
            <p role="alert" className="text-sm text-red-300">
              {error}
            </p>
          ) : null}

          <PrimaryButton type="submit" loading={loading} disabled={loading} className="min-h-[52px]">
            Abrir o meu acesso
          </PrimaryButton>
        </form>

        <p className="text-center text-sm text-soft">
          Ainda não compraste?{" "}
          <Link href="/resultado" className="font-semibold text-brandBright underline-offset-4 hover:underline">
            Ver a oferta
          </Link>
        </p>
      </section>
    </FunnelShell>
  );
}
