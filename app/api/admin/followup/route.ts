import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { isAdmin } from "@/lib/admin-auth";
import { FOLLOWUP_MAX_AGE_DAYS, FOLLOWUP_TEXT_MAX, FOLLOWUP_TEXT_MIN } from "@/lib/messaging/followup";
import { previewFollowup, sendFollowup } from "@/lib/messaging/followup-service";
import { consumeRateLimit } from "@/lib/rate-limit";
import { findCheckout, findLatestOpenCheckoutByPhone } from "@/lib/storage";

export const dynamic = "force-dynamic";

// GET /api/admin/followup?reference=ROV2-… | ?phone=2449…
// Mensagem proposta e se pode ser enviada. Pelo telefone, usa a compra por pagar mais recente (7 dias).
export async function GET(req: NextRequest) {
  if (!(await isAdmin())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { searchParams } = new URL(req.url);
  const reference = searchParams.get("reference");
  const phone = searchParams.get("phone");
  if ((!reference && !phone) || (reference && reference.length > 64) || (phone && phone.length > 24)) {
    return NextResponse.json({ error: "reference ou phone em falta" }, { status: 400 });
  }

  const checkout = reference
    ? await findCheckout(reference)
    : await findLatestOpenCheckoutByPhone(phone!, new Date(Date.now() - FOLLOWUP_MAX_AGE_DAYS * 24 * 60 * 60 * 1000));
  if (!checkout) return NextResponse.json({ preview: null });

  return NextResponse.json({ preview: await previewFollowup(checkout) });
}

const schema = z.object({
  reference: z.string().min(1).max(64),
  text: z.string().trim().min(FOLLOWUP_TEXT_MIN).max(FOLLOWUP_TEXT_MAX)
});

// POST /api/admin/followup { reference, text } — envia pela Central e regista na cronologia do lead.
export async function POST(req: NextRequest) {
  if (!(await isAdmin())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: `A mensagem tem de ter entre ${FOLLOWUP_TEXT_MIN} e ${FOLLOWUP_TEXT_MAX} caracteres.` }, { status: 400 });
  }
  const { reference, text } = parsed.data;

  // Contra cliques repetidos. A Central também ignora o mesmo id repetido.
  if (!consumeRateLimit(`followup:${reference}`, 2, 60_000).allowed) {
    return NextResponse.json({ error: "Já enviado há momentos. Aguarda um minuto." }, { status: 429 });
  }

  const checkout = await findCheckout(reference);
  if (!checkout) return NextResponse.json({ error: "Compra não encontrada." }, { status: 404 });

  const r = await sendFollowup(checkout, text);
  if (r.sent) return NextResponse.json({ state: r.state, message: r.message });
  return NextResponse.json({ state: r.state, error: r.message }, { status: r.state === "bloqueado" ? 409 : 502 });
}
