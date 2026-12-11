-- Eventos de funil + opt-outs de mensagens (pagamento modal e recuperação).
-- Escrita à mão, aditiva e idempotente (o journal do drizzle não está sincronizado com produção).
CREATE TABLE IF NOT EXISTS "funnel_events" (
  "id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY,
  "reference" varchar(64),
  "phone" varchar(20),
  "event" varchar(40) NOT NULL,
  "meta" jsonb,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE INDEX IF NOT EXISTS "funnel_events_event_created_idx" ON "funnel_events" ("event", "created_at");
CREATE INDEX IF NOT EXISTS "funnel_events_reference_idx" ON "funnel_events" ("reference");

CREATE TABLE IF NOT EXISTS "messaging_optouts" (
  "phone" varchar(20) PRIMARY KEY,
  "reason" varchar(120),
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
