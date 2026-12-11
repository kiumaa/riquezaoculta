import { FunnelShell } from "@/components/funnel/funnel-shell";

/**
 * Ecrã de passagem entre o pagamento e a entrega. O checkout e o /acesso mostram exatamente
 * este, para que o cliente veja um só ecrã até a entrega final estar pronta.
 */
export function AccessLoader() {
  return (
    <FunnelShell>
      <div role="status" className="flex min-h-[400px] flex-col items-center justify-center gap-4">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-brand border-t-transparent" />
        <p className="text-sm text-soft">A abrir o teu acesso…</p>
      </div>
    </FunnelShell>
  );
}
