"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { FunnelShell } from "@/components/funnel/funnel-shell";
import { PrimaryButton } from "@/components/funnel/primary-button";

const inputClass =
  "h-12 w-full rounded-xl border border-white/12 bg-black/30 px-4 text-base font-light text-ink outline-none transition placeholder:text-soft/80 focus-visible:ring-2 focus-visible:ring-brandBright";

async function post(url: string, body: unknown): Promise<{ ok: boolean; data: Record<string, unknown> | null }> {
  const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  return { ok: res.ok, data: (await res.json().catch(() => null)) as Record<string, unknown> | null };
}

/**
 * "Já compraste? Recupera o teu acesso", em dois passos: o número da compra recebe um código
 * de 6 dígitos (WhatsApp, ou SMS) e, com o código certo, a entrega abre aqui (onFound).
 */
export function RecoverAccess({ onFound }: { onFound: (reference: string) => void }) {
  const [step, setStep] = useState<"phone" | "code">("phone");
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const fullPhone = () => {
    const digits = phone.replace(/\D/g, "");
    return digits.length === 9 ? `244${digits}` : digits;
  };

  async function askCode(e?: FormEvent) {
    e?.preventDefault();
    if (phone.replace(/\D/g, "").length < 9) {
      setError("Escreve o número com que pagaste, com 9 dígitos.");
      return;
    }
    setError("");
    setNotice("");
    setLoading(true);
    try {
      const r = await post("/api/acesso/codigo", { phone: fullPhone() });
      if (!r.ok) {
        setError(String(r.data?.error ?? "Não foi possível enviar agora. Tenta outra vez."));
        return;
      }
      if (step === "code") setNotice("Enviámos um código novo.");
      setCode("");
      setStep("code");
    } catch {
      setError("Sem ligação. Verifica a internet e tenta outra vez.");
    } finally {
      setLoading(false);
    }
  }

  async function checkCode(e: FormEvent) {
    e.preventDefault();
    if (code.replace(/\D/g, "").length !== 6) {
      setError("Escreve o código de 6 dígitos.");
      return;
    }
    setError("");
    setNotice("");
    setLoading(true);
    try {
      const r = await post("/api/acesso/codigo/verificar", { phone: fullPhone(), code });
      if (r.ok && typeof r.data?.reference === "string") {
        onFound(r.data.reference);
        return;
      }
      setError(String(r.data?.error ?? "Não foi possível verificar agora. Tenta outra vez."));
    } catch {
      setError("Sem ligação. Verifica a internet e tenta outra vez.");
    } finally {
      setLoading(false);
    }
  }

  const shownPhone = phone.replace(/\D/g, "").replace(/^244/, "").replace(/(\d{3})(?=\d)/g, "$1 ");

  return (
    <FunnelShell>
      <section className="mx-auto w-full max-w-md space-y-6">
        <div className="space-y-2 text-center">
          <p className="text-xs font-medium uppercase tracking-[0.18em] text-brandBright">Já compraste?</p>
          <h1 className="text-balance text-2xl font-semibold leading-tight sm:text-3xl">Recupera o teu acesso</h1>
          <p className="text-pretty text-sm leading-relaxed text-soft">
            {step === "phone"
              ? "Escreve o número de WhatsApp com que pagaste. Enviamos-te um código para abrires o teu acesso aqui."
              : `Se o número +244 ${shownPhone} tiver uma compra, o código chega ao WhatsApp em instantes. Se não chegar, vem por SMS.`}
          </p>
        </div>

        {step === "phone" ? (
          <form onSubmit={askCode} className="space-y-4" noValidate>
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
              Enviar código
            </PrimaryButton>
          </form>
        ) : (
          <form onSubmit={checkCode} className="space-y-4" noValidate>
            <div className="space-y-1.5">
              <label htmlFor="recuperar-codigo" className="text-xs font-semibold uppercase tracking-[0.16em] text-soft">
                Código
              </label>
              <input
                id="recuperar-codigo"
                value={code}
                onChange={e => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                placeholder="000000"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                autoFocus
                className={`${inputClass} text-center font-mono text-2xl tracking-[0.5em] placeholder:tracking-[0.5em]`}
              />
            </div>

            {notice ? (
              <p role="status" className="text-sm text-brandBright">
                {notice}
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

            <div className="flex items-center justify-between text-sm">
              <button
                type="button"
                onClick={() => {
                  setStep("phone");
                  setError("");
                  setNotice("");
                }}
                className="min-h-[44px] text-soft underline-offset-4 hover:underline"
              >
                Mudar o número
              </button>
              <button
                type="button"
                onClick={() => void askCode()}
                disabled={loading}
                className="min-h-[44px] font-semibold text-brandBright underline-offset-4 hover:underline disabled:opacity-50"
              >
                Enviar código novo
              </button>
            </div>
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
