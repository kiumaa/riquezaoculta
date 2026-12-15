import { z } from "zod";

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  NEXT_PUBLIC_APP_URL: z.string().url().default("http://localhost:3000"),
  DATABASE_URL: z.string().optional(),
  KB_AGENCY_API_KEY: z.string().optional(),
  KB_API_EXPRESS_KEY: z.string().optional(),
  KB_AGENCY_WEBHOOK_SECRET: z.string().optional(),
  PAYKB_SECRET_KEY: z.string().optional(),
  PAYKB_WEBHOOK_SECRET: z.string().optional(),
  BAILEYS_API_URL: z.string().url().optional(),
  BAILEYS_API_KEY: z.string().optional(),
  // Central de WhatsApp do Kiúma (suporte.srv1579312.hstgr.cloud). Só a chave (`cen_…`) é obrigatória.
  WHATSAPP_CENTRAL_KEY: z.string().optional(),
  WHATSAPP_CENTRAL_URL: z.string().url().optional(),
  BULKGATE_APP_ID: z.string().optional(),
  BULKGATE_APP_TOKEN: z.string().optional(),
  JWT_SECRET: z.string().optional(),
  ADMIN_PASSWORD: z.string().optional(),
  PUSHCUT_URL: z.string().url().optional(),
  FACEBOOK_PIXEL_ID: z.string().optional(),
  FACEBOOK_ACCESS_TOKEN: z.string().optional(),
  DEEPSEEK_API_KEY: z.string().optional(),
  CRON_SECRET: z.string().optional(),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  throw new Error(`Invalid environment: ${parsed.error.message}`);
}

export const env = parsed.data;

export const isProd = env.NODE_ENV === "production";
