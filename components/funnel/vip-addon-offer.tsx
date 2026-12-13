"use client";

import { useCallback } from "react";
import { ModalPay } from "@/components/checkout/modal-pay";
import { MessageIcon } from "@/components/ui/icons";
import { VIP_BUMP_COPY } from "@/lib/catalog";
import { formatPriceKz } from "@/lib/format";

const GRANT_RETRIES = 6;
const GRANT_RETRY_MS = 1000;

type Props = {
  /** Checkout principal (já pago) ao qual se junta o grupo. */
  reference: string;
  price: number;
  /** Chamado com o link do grupo quando o servidor já o devolve. */
  onGranted: (vipLink: string) => void;
};

/**
 * Oferta do grupo VIP para quem pagou sem ele. Cobrança avulsa: depois de paga, o servidor dá o direito
 * ao checkout principal e o link passa a vir do /api/payment/verify desse checkout.
 */
export function VipAddonOffer({ reference, price, onGranted }: Props) {
  const handlePaid = useCallback(() => {
    // O servidor atribui o direito antes de responder "paid"; as repetições só cobrem uma réplica atrasada.
    void (async () => {
      for (let i = 0; i < GRANT_RETRIES; i++) {
        try {
          const res = await fetch(`/api/payment/verify/${encodeURIComponent(reference)}`, { cache: "no-store" });
          const data = res.ok ? ((await res.json()) as { vipLink?: unknown }) : null;
          if (typeof data?.vipLink === "string" && data.vipLink) {
            onGranted(data.vipLink);
            return;
          }
        } catch {
          /* tenta outra vez */
        }
        await new Promise(r => setTimeout(r, GRANT_RETRY_MS));
      }
    })();
  }, [reference, onGranted]);

  return (
    <div className="space-y-3 rounded-xl border border-[#25D366]/25 bg-[#25D366]/[0.06] p-4 text-left">
      <div className="flex items-start gap-3">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#25D366]/15 text-[#25D366]" aria-hidden="true">
          <MessageIcon className="h-5 w-5" />
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[#25D366]">
            {VIP_BUMP_COPY.label} · {formatPriceKz(price)}
          </p>
          <p className="mt-0.5 text-[15px] font-semibold leading-snug text-white">{VIP_BUMP_COPY.title}</p>
          <p className="mt-0.5 text-[13px] leading-snug text-soft">{VIP_BUMP_COPY.subtitle}</p>
        </div>
      </div>
      <ModalPay product="ebook" name="" phone="" orderBump={false} vipFor={reference} amount={price} contentName="Grupo VIP" onPaid={handlePaid} />
    </div>
  );
}
