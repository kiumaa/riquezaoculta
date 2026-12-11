import { SignJWT } from "jose";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readOwnedRefs, signOwnedRefs } from "@/lib/payment/checkout-ownership";
import { signResumeToken } from "@/lib/recovery/resume-token";

beforeEach(() => vi.stubEnv("JWT_SECRET", "test-secret"));
afterEach(() => vi.unstubAllEnvs());

describe("checkout-ownership", () => {
  it("round-trip e mantém as últimas 5", async () => {
    expect(await readOwnedRefs(await signOwnedRefs(["A", "B"]))).toEqual(["A", "B"]);
    const many = await signOwnedRefs(["1", "2", "3", "4", "5", "6", "7"]);
    expect(await readOwnedRefs(many)).toEqual(["3", "4", "5", "6", "7"]);
  });
  it("adulterado, vazio ou audience errada → []", async () => {
    const t = await signOwnedRefs(["A"]);
    expect(await readOwnedRefs(t.slice(0, -3) + "xxx")).toEqual([]);
    expect(await readOwnedRefs(undefined)).toEqual([]);
    expect(await readOwnedRefs(await signResumeToken("A"))).toEqual([]);
    const wrong = await new SignJWT({ refs: ["A"] }).setProtectedHeader({ alg: "HS256" }).setAudience("x")
      .setExpirationTime("2h").sign(new TextEncoder().encode("test-secret"));
    expect(await readOwnedRefs(wrong)).toEqual([]);
  });
  it("produção sem JWT_SECRET: sign lança, read devolve []", async () => {
    const t = await signOwnedRefs(["A"]);
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("JWT_SECRET", "");
    await expect(signOwnedRefs(["A"])).rejects.toThrow();
    expect(await readOwnedRefs(t)).toEqual([]);
  });
});
