import { NextResponse } from "next/server";
import { getSettings, getWhatsAppGroupLink } from "@/lib/storage";

export const dynamic = "force-dynamic";

export async function GET() {
  const [settings, whatsappLink] = await Promise.all([
    getSettings(),
    getWhatsAppGroupLink()
  ]);
  
  return NextResponse.json({
    ...settings,
    whatsappLink
  });
}
