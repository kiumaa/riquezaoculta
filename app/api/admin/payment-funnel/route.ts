import { NextResponse } from "next/server";
import { isAdmin } from "@/lib/admin-auth";
import { getPaymentFunnelStats } from "@/lib/storage";

export const dynamic = "force-dynamic";

// Métricas semanais tentou→pagou (semanas de Luanda, segunda a domingo).
export async function GET() {
  if (!(await isAdmin())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  return NextResponse.json({ weeks: await getPaymentFunnelStats(4) });
}
