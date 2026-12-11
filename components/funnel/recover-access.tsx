"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { FunnelShell } from "@/components/funnel/funnel-shell";
import { PrimaryButton } from "@/components/funnel/primary-button";

const inputClass =
  "h-12 w-full rounded-xl border border-white/12 bg-black/30 px-4 text-base font-light text-ink outline-none transition placeholder:text-soft/80 focus-visible:ring-2 focus-visible:ring-brandBright";

/**
 * "Já compraste? Recupera o teu acesso". Pede o número e o servidor reenvia o link pessoal
 * para esse número (WhatsApp, ou SMS). O link nunca aparece aqui.
 */
export function RecoverAccess() {
  const [phone, setPhone] = useState("");
  const [loading, setLoading] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState("");

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    const digits = phone.replace(/\D/g, "");
    if (digits.length < 9) {
      setError("Escreve o número com que pagaste, com 9 dígitos.");
      return;
    }
    setError("");
    setLoading(true);
    try {
      const res = await fetch("/api/acesso/recuperar", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone: digits.length === 9 ? `244${digits}` : digits })
      });
      if (res.ok) setSent(true);
      else {
        const d = (await res.json().catch(() => null)) as { error?: string } | null;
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
            Escreve o número de WhatsApp com que pagaste. Enviamos-te outra vez o teu link pessoal.
          </p>
        </div>

        {sent ? (
          <div role="status" className="space-y-2 rounded-2xl border border-brand/25 bg-brand/[0.08] p-5 text-center">
            <p className="font-semibold text-ink">Pedido enviado</p>
            <p className="text-pretty text-sm leading-relaxed text-soft">
              Se este número tiver uma compra, o link chega ao teu WhatsApp dentro de instantes. Se não chegar, vem por SMS.
            </p>
          </div>
        ) : (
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

            {error ? (
              <p role="alert" className="text-sm text-red-300">
                {error}
              </p>
            ) : null}

            <PrimaryButton type="submit" loading={loading} disabled={loading} className="min-h-[52px]">
              Enviar o meu link
            </PrimaryButton>
          </form>
        )}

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
