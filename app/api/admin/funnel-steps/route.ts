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
  const steps = await getFunnelStepCounts(raw === "7" ? 7 : 30);
  // Uma resposta saudável tem sempre todas as etapas; [] significa erro na base de dados.
  if (steps.length === 0) {
    return NextResponse.json({ error: "Falha ao carregar as etapas do funil." }, { status: 500 });
  }
  return NextResponse.json({ steps });
}
