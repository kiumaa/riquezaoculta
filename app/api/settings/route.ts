import { NextResponse } from "next/server";
import { getSettings } from "@/lib/storage";

export const dynamic = "force-dynamic";

// Só preços. O link do grupo VIP já não é público: quem o comprou recebe-o em /api/payment/verify/{ref}.
export async function GET() {
  return NextResponse.json(await getSettings());
}
