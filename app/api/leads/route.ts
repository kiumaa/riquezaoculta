import { NextRequest, NextResponse } from "next/server";
import { consumeRateLimit } from "@/lib/rate-limit";
import { insertLead } from "@/lib/storage";
import { normalizePhone } from "@/lib/phone";
import { sendFBConversionLead } from "@/lib/capi";
import { runInBackground } from "@/lib/run-in-background";
import { metaIdSchema } from "@/lib/meta-ids";
import { z } from "zod";

const schema = z.object({
  name: z.string().min(2).max(80),
  phone: z.string().min(7).max(24),
  source: z.string().min(2).max(50),
  journey: z.array(z.object({
    page: z.string(),
    url: z.string(),
    timestamp: z.string(),
    duration: z.number().optional()
  })).optional(),
  eventId: z.string().max(64).optional(),
  fbp: metaIdSchema,
  fbc: metaIdSchema
});

export async function POST(req: NextRequest) {
  const ip = req.headers.get("x-forwarded-for") ?? "local";
  const rate = consumeRateLimit(`lead:${ip}`, 20, 60_000);

  if (!rate.allowed) {
    return NextResponse.json({ error: "Too many requests" }, { status: 429 });
  }

  const body = await req.json();
  const parsed = schema.safeParse(body);

  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  }

  const normalized = normalizePhone(parsed.data.phone);

  await insertLead({
    name: parsed.data.name.trim(),
    phone: normalized,
    source: parsed.data.source,
    journey: parsed.data.journey
  });

  // Lead para a Conversions API, depois da resposta: sem `after` a função congelava a meio do envio.
  // O eventId vem do client e é partilhado com o pixel para o Meta deduplicar.
  const referer = req.headers.get("referer") ?? undefined;
  const { eventId, fbp, fbc } = parsed.data;
  const match = {
    fbp,
    fbc,
    clientIpAddress: (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || undefined,
    clientUserAgent: req.headers.get("user-agent") ?? undefined
  };
  runInBackground("Leads", () => sendFBConversionLead(parsed.data.name.trim(), normalized, referer, eventId, match));

  return NextResponse.json({ success: true });
}
