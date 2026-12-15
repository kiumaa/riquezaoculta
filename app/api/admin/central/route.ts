import { NextResponse } from "next/server";
import { isAdmin } from "@/lib/admin-auth";
import { luandaDay } from "@/lib/messaging/followup";
import { centralConfig, channelHealth } from "@/lib/messaging/recovery-channel";
import { normalizePhone } from "@/lib/phone";
import { listCommunicationLogsSince } from "@/lib/storage";

export const dynamic = "force-dynamic";

// GET /api/admin/central — a Central está ligada, e quanto o site lhe pediu hoje (dia de Luanda).
// A Central não diz quantos contactos novos restam: esse número só está no painel dela.
export async function GET() {
  if (!(await isAdmin())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const configured = centralConfig() !== null;
  const now = new Date();
  const [health, logs] = await Promise.all([
    configured ? channelHealth() : Promise.resolve({ connected: null }),
    listCommunicationLogsSince({ since: new Date(now.getTime() - 26 * 60 * 60 * 1000) })
  ]);

  const today = luandaDay(now);
  const todays = logs.filter(l => l.channel === "whatsapp" && l.status !== "failed" && luandaDay(new Date(l.createdAt)) === today);
  return NextResponse.json({
    configured,
    connected: health.connected,
    peopleToday: new Set(todays.map(l => normalizePhone(l.phone))).size,
    followupsToday: todays.filter(l => l.type === "followup").length,
    failedToday: logs.filter(l => l.channel === "whatsapp" && l.status === "failed" && luandaDay(new Date(l.createdAt)) === today).length
  });
}
