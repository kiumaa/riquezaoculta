import { NextResponse } from "next/server";
import { isAdmin } from "@/lib/admin-auth";
import { getPaymentFunnelStats } from "@/lib/storage";
import { logError } from "@/lib/logger";

export const dynamic = "force-dynamic";

// Métricas semanais tentou→pagou (semanas de Luanda, segunda a domingo).
export async function GET() {
  if (!(await isAdmin())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  try {
    return NextResponse.json({ weeks: await getPaymentFunnelStats(4) });
  } catch (error) {
    // Antes da migração 0003 (funnel_events) a consulta falha: o cartão fica vazio em vez de rebentar.
    logError("PaymentFunnel", "Falha ao calcular métricas tentou→pagou (devolve [])", error instanceof Error ? error.message : "erro");
    return NextResponse.json({ weeks: [] });
  }
}
