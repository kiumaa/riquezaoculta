import { NextResponse } from "next/server";
import { z } from "zod";
import { getLeadIdByPhone, insertQuizSubmission, updateLeadQuizProfile } from "@/lib/storage";

const bodySchema = z.object({
  phone: z.string().min(1).max(30),
  answers: z.record(z.string()),
  scores: z.record(z.number()),
  profile: z.string().min(1).max(50),
  profileTitle: z.string().max(255).optional()
});

export async function POST(req: Request) {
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
  const { phone, answers, scores, profile, profileTitle } = parsed.data;

  try {
    const leadId = await getLeadIdByPhone(phone);
    await insertQuizSubmission({ leadId, phone, answers, scores, profile, profileTitle });
    if (leadId) await updateLeadQuizProfile(leadId, profile);

    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}
