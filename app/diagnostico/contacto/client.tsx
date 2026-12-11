"use client";

import { FormEvent, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { Route } from "next";
import { FunnelShell } from "@/components/funnel/funnel-shell";
import { PrimaryButton } from "@/components/funnel/primary-button";
import { CURRENT_CATALOG, productNames } from "@/lib/catalog";
import { COUNTRIES } from "@/lib/countries";
import { trackFunnel } from "@/lib/funnel-tracking";
import { isValidPhone, normalizePhone } from "@/lib/phone";
import { trackEvent } from "@/lib/pixel";
import { useFunnelStore } from "@/lib/store/funnel-store";

type ContactoContent = {
  step_label: string;
  headline: string;
  subtitle: string;
  cta_text: string;
  privacy_text: string;
};

const inputClass =
  "h-12 w-full rounded-xl border border-white/12 bg-black/30 px-4 text-base font-light text-ink outline-none transition placeholder:text-soft/80 focus-visible:ring-2 focus-visible:ring-brandBright";

const REQUEST_TIMEOUT_MS = 5000;

// Falhas de rede e pedidos lentos nunca bloqueiam o funil.
async function postJson(url: string, body: unknown) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: controller.signal
    });
  } finally {
    clearTimeout(timer);
  }
}

export default function ContactoClient({ content }: { content: ContactoContent }) {
  const router = useRouter();
  const diagnostico = useFunnelStore(s => s.diagnostico);
  const setStoreName = useFunnelStore(s => s.setName);
  const setWhatsapp = useFunnelStore(s => s.setWhatsapp);

  const [name, setName] = useState("");
  const [countryCode, setCountryCode] = useState("+244");
  const [localPhone, setLocalPhone] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const submitting = useRef(false);
  // O store persiste em localStorage: só decidimos depois de montar e hidratar,
  // lendo o estado actual do store (não o valor do render de hidratação).
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const decide = () => {
      if (!useFunnelStore.getState().diagnostico) router.replace("/");
      else setReady(true);
    };
    if (useFunnelStore.persist.hasHydrated()) {
      decide();
      return;
    }
    return useFunnelStore.persist.onFinishHydration(decide);
  }, [router]);

  if (!ready || !diagnostico) return null;

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting.current || !diagnostico) return;
    setError("");

    const cleanName = name.trim();
    if (cleanName.length < 2) {
      setError("Insere o teu nome");
      return;
    }
    const fullPhone = `${countryCode}${localPhone.trim()}`;
    if (!isValidPhone(fullPhone)) {
      setError("Número de WhatsApp inválido");
      return;
    }

    const normalized = normalizePhone(fullPhone);
    setStoreName(cleanName);
    setWhatsapp(normalized);
    submitting.current = true;
    setLoading(true);

    const { journey, diagAnswers } = useFunnelStore.getState();
    // eventId partilhado entre o CAPI (servidor) e o pixel (browser) para o Meta deduplicar o Lead
    const eventId = `lead_${crypto.randomUUID()}`;

    // Pixel primeiro: o mesmo eventId segue para o CAPI via /api/leads.
    trackEvent("Lead", { content_name: productNames(CURRENT_CATALOG).main }, { eventID: eventId });
    trackFunnel("lead_submit");

    await Promise.allSettled([
      postJson("/api/leads", { name: cleanName, phone: normalized, source: "diagnostico", journey, eventId }),
      postJson("/api/quiz-submissions", {
        phone: normalized,
        answers: diagAnswers,
        scores: diagnostico.percentagens,
        profile: diagnostico.principal
      })
    ]);

    router.push("/resultado" as Route);
  }

  return (
    <FunnelShell>
      <section className="mx-auto w-full max-w-md space-y-6">
        <div className="space-y-2 text-center">
          <p className="text-xs font-medium uppercase tracking-[0.18em] text-brandBright">{content.step_label}</p>
          <h1 className="text-balance text-2xl font-semibold leading-tight sm:text-3xl">{content.headline}</h1>
          <p className="text-sm leading-relaxed text-soft">{content.subtitle}</p>
        </div>

        <form onSubmit={onSubmit} className="space-y-4" noValidate>
          <div className="space-y-1.5">
            <label htmlFor="diag-nome" className="text-xs font-semibold uppercase tracking-[0.16em] text-soft">
              O teu nome
            </label>
            <input
              id="diag-nome"
              value={name}
              onChange={e => setName(e.target.value)}
              placeholder="Como te chamas?"
              autoComplete="given-name"
              maxLength={80}
              className={inputClass}
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="diag-whatsapp" className="text-xs font-semibold uppercase tracking-[0.16em] text-soft">
              WhatsApp
            </label>
            <div className="flex gap-2">
              <select
                value={countryCode}
                onChange={e => setCountryCode(e.target.value)}
                aria-label="Indicativo do país"
                className="h-12 shrink-0 cursor-pointer appearance-none rounded-xl border border-white/12 bg-black/30 px-3 text-sm text-ink outline-none transition focus-visible:ring-2 focus-visible:ring-brandBright"
              >
                {COUNTRIES.map(c => (
                  <option key={c.code} value={c.code}>
                    {c.flag} {c.code}
                  </option>
                ))}
              </select>
              <input
                id="diag-whatsapp"
                value={localPhone}
                onChange={e => setLocalPhone(e.target.value)}
                placeholder="9XX XXX XXX"
                inputMode="tel"
                autoComplete="tel-national"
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
            {content.cta_text}
          </PrimaryButton>

          <p className="text-center text-xs text-soft">{content.privacy_text}</p>
        </form>
      </section>
    </FunnelShell>
  );
}
