import { SignJWT } from "jose";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { signResumeToken, verifyResumeToken } from "@/lib/recovery/resume-token";

beforeEach(() => {
  vi.stubEnv("JWT_SECRET", "test-secret");
});
afterEach(() => {
  vi.unstubAllEnvs();
});

describe("resume-token", () => {
  it("assina e verifica devolvendo o ref", async () => {
    const token = await signResumeToken("ROV2-ABC");
    expect(await verifyResumeToken(token)).toBe("ROV2-ABC");
  });

  it("token adulterado devolve null", async () => {
    const token = await signResumeToken("ROV2-ABC");
    expect(await verifyResumeToken(token.slice(0, -3) + "xxx")).toBeNull();
    expect(await verifyResumeToken("lixo")).toBeNull();
  });

  it("token com outra audience (ex.: sessão admin) devolve null", async () => {
    const other = await new SignJWT({ ref: "ROV2-ABC" })
      .setProtectedHeader({ alg: "HS256" })
      .setAudience("outra")
      .setExpirationTime("7d")
      .sign(new TextEncoder().encode("test-secret"));
    expect(await verifyResumeToken(other)).toBeNull();

    const noAud = await new SignJWT({ role: "admin", ref: "X" })
      .setProtectedHeader({ alg: "HS256" })
      .setExpirationTime("24h")
      .sign(new TextEncoder().encode("test-secret"));
    expect(await verifyResumeToken(noAud)).toBeNull();
  });

  it("token expirado devolve null", async () => {
    const expired = await new SignJWT({ ref: "ROV2-ABC" })
      .setProtectedHeader({ alg: "HS256" })
      .setAudience("ro-resume")
      .setExpirationTime(Math.floor(Date.now() / 1000) - 10)
      .sign(new TextEncoder().encode("test-secret"));
    expect(await verifyResumeToken(expired)).toBeNull();
  });

  it("em produção sem JWT_SECRET: sign lança e verify devolve null", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("JWT_SECRET", "");
    await expect(signResumeToken("R")).rejects.toThrow();
    expect(await verifyResumeToken("qualquer")).toBeNull();
  });
});
