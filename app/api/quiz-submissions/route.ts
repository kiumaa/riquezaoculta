import { NextResponse } from "next/server";
import { z } from "zod";
import { isValidPhone, normalizePhone } from "@/lib/phone";
import { consumeRateLimit } from "@/lib/rate-limit";
import { getLeadIdByPhone, insertQuizSubmission, updateLeadQuizProfile } from "@/lib/storage";

const bodySchema = z.object({
  phone: z.string().min(7).max(24).refine(isValidPhone),
  answers: z.record(z.string().max(50), z.string().max(50)).refine(o => Object.keys(o).length <= 20),
  scores: z.record(z.string().max(50), z.number().finite().min(0).max(100)).refine(o => Object.keys(o).length <= 20),
  profile: z.string().min(1).max(50),
  profileTitle: z.string().max(255).optional()
});

export async function POST(req: Request) {
  const ip = req.headers.get("x-forwarded-for") ?? "local";
  if (!consumeRateLimit(`quiz:${ip}`, 20, 60_000).allowed) {
    return NextResponse.json({ error: "Too many requests" }, { status: 429 });
  }

  let json: unknown;
  try {
    json = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid body" }, { status: 400 });
  }

  const parsed = bodySchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid body" }, { status: 400 });
  }
  const { phone: rawPhone, answers, scores, profile, profileTitle } = parsed.data;

  const phone = normalizePhone(rawPhone);

  try {
    const leadId = await getLeadIdByPhone(phone);
    await insertQuizSubmission({ leadId, phone, answers, scores, profile, profileTitle });
    if (leadId) await updateLeadQuizProfile(leadId, profile);

    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}
