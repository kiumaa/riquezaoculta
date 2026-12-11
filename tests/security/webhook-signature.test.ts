import crypto from "crypto";
import { describe, expect, it } from "vitest";
import { verifyWebhookSignature, verifyWithAnySecret } from "@/lib/security/webhook-signature";

const SECRET = "whsec_test";
const RAW = JSON.stringify({ event: "payment.paid", id: "abc123" });
const sign = (body: string, secret = SECRET) =>
  crypto.createHmac("sha256", secret).update(body).digest("hex");

describe("verifyWebhookSignature", () => {
  it("aceita hex puro", () => {
    expect(verifyWebhookSignature(RAW, SECRET, sign(RAW))).toBe(true);
  });
  it("aceita prefixo sha256=", () => {
    expect(verifyWebhookSignature(RAW, SECRET, "sha256=" + sign(RAW))).toBe(true);
  });
  it("aceita hex em maiúsculas", () => {
    expect(verifyWebhookSignature(RAW, SECRET, sign(RAW).toUpperCase())).toBe(true);
  });
  it("rejeita assinatura de outro corpo", () => {
    expect(verifyWebhookSignature(RAW, SECRET, sign("outro corpo"))).toBe(false);
  });
  it("rejeita null", () => {
    expect(verifyWebhookSignature(RAW, SECRET, null)).toBe(false);
  });
});

describe("verifyWithAnySecret", () => {
  it("aceita se algum secret corresponder", () => {
    expect(verifyWithAnySecret(RAW, [undefined, "outro", SECRET], sign(RAW))).toBe(true);
  });
  it("rejeita se não houver secrets válidos", () => {
    expect(verifyWithAnySecret(RAW, [undefined], sign(RAW))).toBe(false);
  });
});
