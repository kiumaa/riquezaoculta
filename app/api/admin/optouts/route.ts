import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { isAdmin } from "@/lib/admin-auth";
import { isValidPhone, normalizePhone } from "@/lib/phone";
import { addOptOut, listOptOuts, removeOptOut } from "@/lib/storage";

export const dynamic = "force-dynamic";

const phoneField = z.string().trim().min(1).refine(isValidPhone, "Número inválido");
const addSchema = z.object({ phone: phoneField, reason: z.string().trim().max(120).optional() });
const removeSchema = z.object({ phone: phoneField });

const unauthorized = () => NextResponse.json({ error: "Unauthorized" }, { status: 401 });

export async function GET() {
  if (!(await isAdmin())) return unauthorized();
  return NextResponse.json({ optouts: await listOptOuts() });
}

export async function POST(req: NextRequest) {
  if (!(await isAdmin())) return unauthorized();
  const parsed = addSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });

  const ok = await addOptOut(parsed.data.phone, parsed.data.reason ?? "admin");
  if (!ok) return NextResponse.json({ error: "Falha ao gravar" }, { status: 500 });
  return NextResponse.json({ ok: true, phone: normalizePhone(parsed.data.phone) });
}

export async function DELETE(req: NextRequest) {
  if (!(await isAdmin())) return unauthorized();
  const parsed = removeSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });

  const ok = await removeOptOut(parsed.data.phone);
  if (!ok) return NextResponse.json({ error: "Falha ao remover" }, { status: 500 });
  return NextResponse.json({ ok: true, phone: normalizePhone(parsed.data.phone) });
}
