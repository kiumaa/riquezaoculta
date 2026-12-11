import type { ComponentPropsWithRef, ReactNode } from "react";
import { CTA_PULSE_DARK } from "@/lib/cta-pulse";

// React 19: `ref` chega como prop normal e segue para o <button> com o resto.
type PrimaryButtonProps = ComponentPropsWithRef<"button"> & {
  loading?: boolean;
  loadingText?: ReactNode;
  /** Pulso de atenção (por defeito ligado). Desliga-se sozinho a carregar. */
  pulse?: boolean;
};

export function PrimaryButton({ loading, loadingText, pulse = true, children, className = "", ...props }: PrimaryButtonProps) {
  return (
    <button
      className={`group relative inline-flex w-full items-center justify-center overflow-hidden rounded-xl bg-gradient-to-br from-brandDark via-brand to-accent px-5 py-3.5 text-sm font-semibold text-[#04140c] shadow-hero transition-all duration-300 hover:scale-[1.02] hover:shadow-glow active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-60 sm:text-base ${pulse && !loading ? CTA_PULSE_DARK : ""} ${className}`}
      {...props}
    >
      {/* Shimmer sweep no hover */}
      <span className="pointer-events-none absolute inset-0 -translate-x-full transition-transform duration-[650ms] ease-in-out group-hover:translate-x-full bg-gradient-to-r from-transparent via-white/25 to-transparent" />
      <span className="relative">
        {loading ? (
          loadingText || "A processar..."
        ) : children}
      </span>
    </button>
  );
}
