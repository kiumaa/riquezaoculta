import { NextRequest, NextResponse } from "next/server";
import { env, isProd } from "@/lib/env";
import { isMetaTestPhone } from "@/lib/capi";
import { getChargeStatus } from "@/lib/providers/payment/kbagency";
import { findCheckout, updateCheckoutStatus } from "@/lib/storage";
import { finalizePaidCheckout, isModalFlow } from "@/lib/payment/finalize";
import { isRecheckableFailedModal, reconcileModalCheckout } from "@/lib/payment/reconcile-modal";
import type { CheckoutRecord } from "@/lib/types";

// A KB Agency (API Ultra) faz whitelist por IP sul-africano. Esta rota consulta o
// status na KB, por isso é fixada à região cpt1 (Cape Town).
export const preferredRegion = "cpt1";
export const dynamic = "force-dynamic";

// Express payments get grace period (10 minutes backend) for user to confirm on app
// UX shows 5 minutes to create urgency, but backend allows 10 minutes
const EXPRESS_GRACE_PERIOD_MS = 10 * 60 * 1000; // 10 minutes backend

// Reference payments expire after 24 hours (gives time to go to ATM or use Internet Banking)
const REFERENCE_EXPIRY_MS = 24 * 60 * 60 * 1000; // 24 hours

const SIMULATED_AUTO_PAY_MS = 20_000;

// Em desenvolvimento sem chave do provider, simula o pagamento aos 20 s — mas passa pelo
// mesmo finalizePaidCheckout que produção.
async function simulateAutoPay(record: CheckoutRecord, elapsed: number) {
  if (elapsed >= SIMULATED_AUTO_PAY_MS) {
    await finalizePaidCheckout(record, { simulatedAutoPaid: true });
  }
}

// Modal: um `failed` da PayKB não é final (o cliente pode repetir na mesma cobrança) — ver reconcile-modal.
async function reconcileModal(record: CheckoutRecord) {
  const outcome = await reconcileModalCheckout(record);
  if (outcome === "paid:amount_mismatch") {
    console.warn(`[Status] Valor divergente em ${record.reference}`);
  } else if (outcome === "pending" && record.status === "pending" && !isProd && !env.PAYKB_SECRET_KEY) {
    await simulateAutoPay(record, Date.now() - new Date(record.createdAt).getTime());
  }
}

async function reconcileLegacy(record: CheckoutRecord) {
  const reference = record.reference;
  const method = record.entity === "express" ? "express" : "reference";
  const elapsed = Date.now() - new Date(record.createdAt).getTime();

  // Check if reference has expired (24 hours for reference payments)
  if (method === "reference" && elapsed > REFERENCE_EXPIRY_MS) {
    console.log(`[Status] Reference ${reference} expired after ${Math.round(elapsed / 1000)}s`);
    await updateCheckoutStatus(reference, "failed", { reason: "Reference expired", expiredAfter: elapsed });
    return;
  }

  // API Ultra indexa o status pela NOSSA reference (a enviada no charge), para ambos os métodos.
  const provider = await getChargeStatus(reference);

  if (provider.status === "paid") {
    await finalizePaidCheckout(record, provider.raw);
  } else if (provider.status === "failed") {
    // For Express: wait grace period before marking as failed
    if (method === "express" && elapsed < EXPRESS_GRACE_PERIOD_MS) {
      console.log(`[Status] Express payment ${reference} in grace period (${Math.round(elapsed / 1000)}s)`);
    } else {
      await updateCheckoutStatus(reference, "failed", provider.raw);
    }
  } else if (!isProd && !env.KB_AGENCY_API_KEY) {
    await simulateAutoPay(record, elapsed);
  }
}

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ reference: string }> }
) {
  const { reference } = await context.params;
  const record = await findCheckout(reference);

  if (!record) {
    return NextResponse.json({ error: "Reference not found" }, { status: 404 });
  }

  if (record.status === "pending") {
    if (isModalFlow(record)) {
      await reconcileModal(record);
    } else {
      await reconcileLegacy(record);
    }
  } else if (isRecheckableFailedModal(record, Date.now())) {
    // Modal `failed` (< 24 h, sem amount_mismatch): pode ainda ter sido pago fora do modal.
    await reconcileModal(record);
  }

  const refreshed = await findCheckout(reference);

  // A KB devolve "message" com o motivo da falha — surfaçamos ao cliente.
  const payload = refreshed?.providerPayload as Record<string, unknown> | undefined;
  const message = typeof payload?.message === "string" ? payload.message : undefined;

  return NextResponse.json({
    reference,
    status: refreshed?.status ?? "pending",
    ...(message && refreshed?.status === "failed" ? { message } : {}),
    // Compra de um telefone de teste (META_TEST_PHONES): o browser não envia o Purchase ao Pixel.
    ...(refreshed?.status === "paid" && isMetaTestPhone(refreshed.phone) ? { metaTest: true } : {})
  });
}
