import { NextRequest, NextResponse } from "next/server";
import { isAdmin } from "@/lib/admin-auth";
import { findCheckout } from "@/lib/storage";
import { sendRecoverySms } from "@/lib/communication-service";
import { catalogOf, productNames } from "@/lib/catalog";
import { z } from "zod";

const schema = z.object({
  reference: z.string().min(1).max(64)
});

export async function POST(req: NextRequest) {
  if (!(await isAdmin())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await req.json();
  const parsed = schema.safeParse(body);

  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid reference" }, { status: 400 });
  }

  const checkout = await findCheckout(parsed.data.reference);

  if (!checkout) {
    return NextResponse.json({ error: "Checkout not found" }, { status: 404 });
  }

  if (checkout.status !== "pending") {
    return NextResponse.json({ error: "Only pending checkouts can be recovered" }, { status: 400 });
  }

  // Link para o checkout: a /resultado manda um browser sem diagnóstico para a /.
  const offerUrl = "riquezaoculta.vercel.app/checkout/pagamento?product=ebook";
  const ok = await sendRecoverySms(checkout.phone, checkout.name, offerUrl, {
    reference: checkout.reference,
    trigger: "manual",
    productName: productNames(catalogOf(checkout.providerPayload)).main
  });

  if (!ok) {
    return NextResponse.json({ error: "Failed to send message" }, { status: 500 });
  }

  return NextResponse.json({ success: true });
}
