import { NextRequest, NextResponse } from "next/server";
import { isAdmin } from "@/lib/admin-auth";
import { getFunnelStepCounts } from "@/lib/storage";

export const dynamic = "force-dynamic";

// Visitantes únicos por etapa do funil novo (7 ou 30 dias).
export async function GET(req: NextRequest) {
  if (!(await isAdmin())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const raw = req.nextUrl.searchParams.get("days");
  if (raw !== "7" && raw !== "30") {
    return NextResponse.json({ error: "days deve ser 7 ou 30." }, { status: 400 });
  }
  return NextResponse.json({ steps: await getFunnelStepCounts(raw === "7" ? 7 : 30) });
}
