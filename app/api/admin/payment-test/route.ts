import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { isAdmin } from "@/lib/admin-auth";
import { isProd } from "@/lib/env";
import { PAY_FLOW_COOKIE, PAY_FLOW_COOKIE_MAX_AGE } from "@/lib/payment/flow";

export const dynamic = "force-dynamic";

const schema = z.object({ flow: z.enum(["modal", "legacy", "off"]) });

export async function POST(req: NextRequest) {
  if (!(await isAdmin())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await req.json().catch(() => null);
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  }

  const { flow } = parsed.data;
  const res = NextResponse.json({ ok: true, flow });
  if (flow === "off") {
    res.cookies.delete(PAY_FLOW_COOKIE);
  } else {
    res.cookies.set(PAY_FLOW_COOKIE, flow, {
      httpOnly: true,
      sameSite: "lax",
      secure: isProd,
      path: "/",
      maxAge: PAY_FLOW_COOKIE_MAX_AGE,
    });
  }
  return res;
}
