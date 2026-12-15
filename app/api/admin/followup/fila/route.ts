import { NextResponse } from "next/server";
import { isAdmin } from "@/lib/admin-auth";
import { listFollowupQueue } from "@/lib/messaging/followup-service";

export const dynamic = "force-dynamic";

// GET /api/admin/followup/fila — quem tentou pagar nas últimas 48 h e não pagou, com o que se pode fazer.
export async function GET() {
  if (!(await isAdmin())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  return NextResponse.json({ rows: await listFollowupQueue() });
}
