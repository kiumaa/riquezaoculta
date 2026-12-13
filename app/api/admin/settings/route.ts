import { NextRequest, NextResponse } from "next/server";
import { isAdmin } from "@/lib/admin-auth";
import { getPaymentFlowSettings, getSettings, getWhatsAppGroupLink, updateSettings, upsertSetting } from "@/lib/storage";
import { z } from "zod";
import { revalidateFunnel } from "@/lib/revalidate-funnel";

export const dynamic = "force-dynamic";

export async function GET() {
  if (!(await isAdmin())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const [s, whatsappGroupLink, paymentFlowSettings] = await Promise.all([
    getSettings(), getWhatsAppGroupLink(), getPaymentFlowSettings()
  ]);
  return NextResponse.json({ ...s, whatsappGroupLink, ...paymentFlowSettings });
}

const schema = z.object({
  priceOriginal:      z.number().int().positive().optional(),
  pricePromo:         z.number().int().positive().optional(),
  priceQuiz:          z.number().int().positive().optional(),
  priceOrderBump:     z.number().int().positive().optional(),
  priceVipBump:       z.number().int().positive().optional(),
  whatsappGroupLink:  z.string().url().optional(),
  paymentFlow:        z.enum(["modal", "legacy"]).optional(),
  humanCloseEnabled:  z.boolean().optional(),
});

export async function PATCH(req: NextRequest) {
  if (!(await isAdmin())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await req.json();
  const parsed = schema.safeParse(body);

  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  }

  const { whatsappGroupLink, paymentFlow, humanCloseEnabled, ...priceData } = parsed.data;

  await Promise.all([
    Object.keys(priceData).length > 0 ? updateSettings(priceData) : Promise.resolve(),
    whatsappGroupLink !== undefined ? upsertSetting("whatsapp_group_link", whatsappGroupLink) : Promise.resolve(),
    paymentFlow !== undefined ? upsertSetting("payment_flow", paymentFlow) : Promise.resolve(),
    humanCloseEnabled !== undefined ? upsertSetting("human_close_enabled", String(humanCloseEnabled)) : Promise.resolve(),
  ]);
  revalidateFunnel();

  const [s, waLink, pf] = await Promise.all([getSettings(), getWhatsAppGroupLink(), getPaymentFlowSettings()]);
  return NextResponse.json({ ...s, whatsappGroupLink: waLink, ...pf });
}
