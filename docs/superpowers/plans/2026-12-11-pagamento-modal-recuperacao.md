# Pagamento com modal PayKB + recuperação — Plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Substituir o pagamento feito por nós pelo modal oficial PayKB (v1), com preço calculado só no servidor, ecrã de resgate, recuperação por WhatsApp (Baileys, com fallback OpenWA), medição do funil e um interruptor para voltar ao fluxo antigo.

**Architecture:** Uma rota nova `POST /api/payment/charge` cria a cobrança v1 `checkout_type: "modal"` e devolve `modalUrl`. O checkout abre-a num iframe e consulta `GET /api/payment/status/[reference]`, que passa a despachar por fluxo (`providerPayload.flow === "modal"` → PayKB v1; caso contrário → Ultra). Os efeitos de "pago" (afiliado, CAPI, confirmação, evento) ficam concentrados numa única função `finalizePaidCheckout`, usada pelo webhook, pela rota de estado e pelo cron. O cron passa a fazer reconciliação e uma sequência de recuperação (10 min, 2 h) através de uma interface de canal que se pode trocar.

**Tech Stack:** Next.js 15 App Router, TypeScript, Drizzle + Neon, zod, jose, Vitest (novo).

**Spec:** `docs/superpowers/specs/2026-12-11-pagamento-modal-recuperacao-design.md`

## Global Constraints

- Nenhum valor de preço vindo do browser é aceite. O valor = `pricePromo` ou `priceQuiz` + `priceOrderBump` se `orderBump === true`, tudo lido de `getSettings()`.
- Env vars novas: `PAYKB_SECRET_KEY` (`sk_live_…`), `PAYKB_WEBHOOK_SECRET` (`whsec_…`), `BAILEYS_API_URL`, `BAILEYS_API_KEY`. `KB_AGENCY_API_KEY` e `KB_AGENCY_WEBHOOK_SECRET` (Ultra) ficam intactas.
- **Nunca** escrever valores de segredos em ficheiros versionados, testes, logs ou commits. Os testes usam valores falsos como `"whsec_test"`.
- As rotas que chamam a PayKB mantêm `export const preferredRegion = "cpt1"`.
- `vercel.json` limita `app/api/**` a 30 s: nenhuma rota pode esperar pelo ritmo de envio do WhatsApp.
- `settings.paymentFlow`: `"modal"` | `"legacy"`, por defeito `"legacy"`. `settings.humanCloseEnabled`: `"true"` | `"false"`, por defeito `"false"`.
- O fluxo legado (`/api/payment/session`, `/api/payment/express`, UI actual) não é removido nem alterado, excepto pela reconciliação partilhada.
- Hora de Luanda = UTC+1, sem horário de verão. Horas de silêncio: das 23h00 às 07h00.
- Texto ao cliente: português de Angola, sem promessas de ganhos (Meta-safe).
- Telefones são sempre comparados depois de `normalizePhone()` (`lib/phone.ts`).
- Migrações em produção (Neon) **só depois de o Kiúma confirmar no chat**. Nada de `git push` sem confirmação, porque um push para `main` faz deploy em produção.

## Review Focus

1. **Duplo clique ou dois separadores em "Pagar"**: o esperado é uma só cobrança. A rota de cobrança devolve o checkout `pending` do mesmo telefone, produto e bump criado há menos de 30 min. → teste na Task 7.
2. **`amount` do webhook ou do estado como string decimal (`"3498.00"`)**: o esperado é ser tratado como igual a `3498`, e não como `amount_mismatch`. → teste na Task 5.
3. **O mesmo número escrito de formas diferentes** (`923…`, `244923…`, `+244 923…`): o esperado é contar para os mesmos limites e o mesmo bloqueio. → testes nas Tasks 3 e 9.
4. **O cliente paga entre a decisão do cron e o envio**, ou já pagou noutro checkout: não pode receber mensagem de recuperação. → teste na Task 9.
5. **O cliente fecha o separador e paga depois a referência** (sem webhook a chegar): o cron reconcilia pela PayKB v1, marca pago e envia a confirmação uma vez. → teste na Task 9.

---

### Task 1: Vitest + cálculo de preço no servidor

**Files:**
- Create: `vitest.config.ts`, `lib/payment/pricing.ts`, `tests/payment/pricing.test.ts`
- Modify: `package.json` (script `"test": "vitest run"`, devDependency `vitest`)

**Interfaces:**
- Produces: `computeCharge(input: { product: "ebook" | "quiz" | "ebook_upsell"; orderBump: boolean; settings: { pricePromo: number; priceQuiz: number; priceOrderBump: number } }): { amount: number; description: string }`

- [ ] **Step 1:** `npm i -D vitest`. Criar `vitest.config.ts` com `resolve.alias: { "@": <raiz do repo> }`, `test.environment: "node"`, `test.include: ["tests/**/*.test.ts"]`. Adicionar o script `test`.
- [ ] **Step 2: Escrever o teste a falhar** `tests/payment/pricing.test.ts`:
  - `ebook sem bump` → `{ amount: 2499, description: "Guia 1M Em Uma Semana" }` com settings `{ pricePromo: 2499, priceQuiz: 1000, priceOrderBump: 999 }`
  - `ebook com bump` → `amount: 3498`, a description termina em `" + Guia Riqueza Oculta"`
  - `quiz` → `amount: 1000`, description `"Análise Completa do Quiz - 1M Em Uma Semana"`
  - `ebook_upsell` → `amount: 2499`, description `"Guia 1M Em Uma Semana (Upsell Especial)"`
- [ ] **Step 3:** `npm test` → FAIL (módulo inexistente).
- [ ] **Step 4:** Implementar `computeCharge` com as mesmas descrições que `app/api/payment/session/route.ts` usa hoje.
- [ ] **Step 5:** `npm test` → PASS.
- [ ] **Step 6: Commit** `feat(pay): vitest + cálculo de preço no servidor`

### Task 2: Verificação de assinatura com vários secrets e prefixo

**Files:**
- Modify: `lib/security/webhook-signature.ts`
- Test: `tests/security/webhook-signature.test.ts`

**Interfaces:**
- Produces: `verifyWebhookSignature(rawBody: string, secret: string, receivedSignature: string | null): boolean` (mesma assinatura, agora aceita o prefixo `sha256=` e hex em maiúsculas) e `verifyWithAnySecret(rawBody: string, secrets: (string | undefined)[], receivedSignature: string | null): boolean`

- [ ] **Step 1: Testes a falhar:** HMAC-SHA256 hex calculado no teste com `"whsec_test"`:
  - aceita hex puro;
  - aceita `"sha256=" + hex`;
  - aceita hex em maiúsculas;
  - rejeita uma assinatura de outro corpo;
  - rejeita `null`;
  - `verifyWithAnySecret(raw, [undefined, "outro", "whsec_test"], sig) === true`;
  - `verifyWithAnySecret(raw, [undefined], sig) === false`.
- [ ] **Step 2:** `npm test` → FAIL nos casos do prefixo, das maiúsculas e de `verifyWithAnySecret`.
- [ ] **Step 3:** Implementar: retirar `sha256=`, passar a minúsculas e comparar com `timingSafeEqual`. `verifyWithAnySecret` ignora secrets vazios.
- [ ] **Step 4:** `npm test` → PASS.
- [ ] **Step 5: Commit** `feat(webhook): assinatura com prefixo e múltiplos secrets`

### Task 3: Tabelas `funnel_events` e `messaging_optouts` + funções de storage

**Files:**
- Modify: `db/schema.ts`, `lib/types.ts`, `lib/storage.ts`
- Create: `db/migrations/0003_funnel_events_optouts.sql`, `scripts/apply-sql.mjs`
- Test: `tests/storage/optouts.test.ts`

**Interfaces:**
- Produces (schema):
  - `funnelEvents` = `funnel_events (id identity pk, reference varchar(64) null, phone varchar(20) null, event varchar(40) not null, meta jsonb null, created_at timestamptz default now())`, com índices em `(event, created_at)` e `(reference)`;
  - `messagingOptouts` = `messaging_optouts (phone varchar(20) primary key, reason varchar(120) null, created_at timestamptz default now())`.
- Produces (types): `CommunicationType` passa a incluir `"recovery_10m" | "recovery_2h"`; `CommunicationLog["status"]` passa a incluir `"queued"`; `FunnelEventName` = `"checkout_view" | "pay_click" | "modal_open" | "modal_close_unpaid" | "rescue_retry_click" | "paid" | "recovery_sent_m10" | "recovery_sent_h2" | "recovery_link_open" | "recovery_paid" | "human_alert_sent" | "channel_down_alert"`.
- Produces (storage), todas fail-safe como `insertCommunicationLog`:
  - `insertFunnelEvent(e: { event: FunnelEventName; reference?: string | null; phone?: string | null; meta?: unknown }): Promise<void>`
  - `hasFunnelEvent(q: { event: FunnelEventName; reference?: string; sinceMs?: number }): Promise<boolean>`
  - `isPhoneOptedOut(phone: string): Promise<boolean>`, `addOptOut(phone: string, reason?: string): Promise<void>`, `removeOptOut(phone: string): Promise<void>`, `listOptOuts(): Promise<{ phone: string; reason: string | null; createdAt: string }[]>`
  - `countRecoveryMessagesSince(phone: string, since: Date): Promise<number>`: conta os logs `type in (recovery_10m, recovery_2h)` com `status in (queued, sent)`
  - `hasPaidCheckoutSince(phone: string, since: Date): Promise<boolean>`
  - Todas normalizam `phone` com `normalizePhone`.

- [ ] **Step 1: Teste a falhar** (`vi.mock("@/lib/db", () => ({ db: null }))`, que usa o fallback JSON num ficheiro temporário; apontar `process.cwd()` para um tmp dir com `vi.spyOn(process, "cwd")`):
  - depois de `addOptOut("923000111")`, tanto `isPhoneOptedOut("+244 923 000 111")` como `isPhoneOptedOut("244923000111")` devolvem `true`;
  - depois de `removeOptOut("244923000111")`, devolve `false`.
- [ ] **Step 2:** `npm test` → FAIL.
- [ ] **Step 3:** Acrescentar as tabelas ao `db/schema.ts`. Escrever `0003_funnel_events_optouts.sql` à mão com `CREATE TABLE IF NOT EXISTS` / `CREATE INDEX IF NOT EXISTS` (o journal do drizzle não está sincronizado com produção, por isso **não** usar `drizzle-kit migrate`). Implementar as funções com caminho `db` e caminho de fallback JSON (`RuntimeData.optOuts`, `RuntimeData.funnelEvents`).
- [ ] **Step 4:** `npm test` → PASS. `npx tsc --noEmit` → sem erros (o `LABELS` em `communication-service.ts` precisa das novas chaves: `recovery_10m: "Recuperação — 10 min"`, `recovery_2h: "Recuperação — 2 h"`).
- [ ] **Step 5:** Criar `scripts/apply-sql.mjs <ficheiro.sql>`: lê `DATABASE_URL` do ambiente e executa o SQL com `@neondatabase/serverless`, statement a statement, imprimindo cada um.
- [ ] **Step 6: Commit** `feat(db): funnel_events + messaging_optouts`
- [ ] **Step 7: PARAR e pedir confirmação ao Kiúma** para aplicar em produção. Só com um "sim" explícito: `set -a && . ./.env.local && set +a && node scripts/apply-sql.mjs db/migrations/0003_funnel_events_optouts.sql`. Esperado: as duas tabelas e os índices criados, sem erros. Verificar com `select count(*) from funnel_events` → 0.

### Task 4: Cliente PayKB v1

**Files:**
- Create: `lib/providers/payment/paykb.ts`
- Modify: `lib/env.ts` (`PAYKB_SECRET_KEY`, `PAYKB_WEBHOOK_SECRET`, `BAILEYS_API_URL` (url), `BAILEYS_API_KEY`, todas `optional()`)
- Test: `tests/providers/paykb.test.ts`

**Interfaces:**
- Produces:
  - `type PaykbStatus = "paid" | "failed" | "pending"`
  - `normalizePaykbStatus(raw: unknown): { status: PaykbStatus; amount: number | null }`: lê `status`, `paid`, `is_paid` e `amount`, também dentro de `data`.
  - `createModalCharge(input: { amount: number; reference: string; description: string }): Promise<{ mode: "live" | "simulated"; modalUrl: string; raw: unknown }>`
  - `getPaykbStatus(reference: string): Promise<{ mode: "live" | "simulated"; status: PaykbStatus; amount: number | null; raw: unknown }>`
- O body do charge é `{ amount, currency: "AOA", reference, checkout_type: "modal", description, return_url: <APP_URL>/checkout/pagamento?ref=<reference>, webhook_url: <APP_URL>/api/webhooks/kbagency }` para `https://pay.kbagency.me/api/v1/charge`, com Bearer `PAYKB_SECRET_KEY` e header `Idempotency-Key: <reference>`. O `modalUrl` vem de `modal_url ?? iframe_url ?? checkout_url`. Sem nenhum desses, lançar um erro.
- O status vem de `GET https://pay.kbagency.me/api/v1/status/{reference}`. Em caso de erro de rede devolve `pending` (como `getChargeStatus`).
- Sem `PAYKB_SECRET_KEY`: em produção, `createModalCharge` lança um erro. Fora de produção devolve `{ mode: "simulated", modalUrl: "/checkout/simulado?ref=<reference>" }`, e `getPaykbStatus` devolve `pending`.

- [ ] **Step 1: Testes a falhar** para `normalizePaykbStatus`:
  - `{status:"paid"}` → paid;
  - `{paid:true}` → paid;
  - `{status:"completed"}` → paid;
  - `{status:"expired"}` → failed;
  - `{status:"failed"}` → failed;
  - `{status:"weird"}` → pending;
  - `{data:{status:"paid", amount:"3498.00"}}` → `{status:"paid", amount:3498}`.

  Para `createModalCharge`, com `vi.stubGlobal("fetch", …)` e `PAYKB_SECRET_KEY="sk_test"` no env:
  - envia `checkout_type:"modal"` e o `Idempotency-Key`;
  - devolve o `modal_url` da resposta.
- [ ] **Step 2:** `npm test` → FAIL.
- [ ] **Step 3:** Implementar. Timeout de 12 s com `AbortController`. **Não** registar o header Authorization nos logs.
- [ ] **Step 4:** `npm test` → PASS.
- [ ] **Step 5:** Criar `app/checkout/simulado/page.tsx`: só fora de produção mostra "Modal simulado — o pagamento será confirmado em 20 s"; em produção, `notFound()`.
- [ ] **Step 6: Commit** `feat(pay): cliente PayKB v1 (modal)`

### Task 5: `finalizePaidCheckout` + webhook e estado partilhados

**Files:**
- Create: `lib/payment/finalize.ts`
- Modify: `app/api/webhooks/kbagency/route.ts`, `app/api/payment/status/[reference]/route.ts`
- Test: `tests/payment/finalize.test.ts`, `tests/api/webhook.test.ts`

**Interfaces:**
- Consumes: `markCheckoutPaid`, `updateCheckoutStatus`, `recordAffiliateSale`, `insertFunnelEvent` (Task 3), `sendFBConversionPurchase`, `extractMetaMatch`, `sendOrderConfirmation`, `getPaykbStatus` (Task 4), `verifyWithAnySecret` (Task 2).
- Produces:
  - `amountsMatch(expected: number, received: unknown): boolean`: `received` nulo ou indefinido → `true` (sem informação); caso contrário, `Math.round(Number(received)) === expected`.
  - `finalizePaidCheckout(checkout: CheckoutRecord, raw: unknown, sourceUrl?: string): Promise<"paid" | "already" | "amount_mismatch">`: verifica `amountsMatch(checkout.amount, <amount do raw>)`. Se não bater: `updateCheckoutStatus(ref, "failed", { reason: "amount_mismatch", raw })` → `"amount_mismatch"`. Senão chama `markCheckoutPaid`: se a transição aconteceu, dispara os efeitos uma vez (afiliado, CAPI, confirmação, `insertFunnelEvent("paid")`, e `insertFunnelEvent("recovery_paid")` se `providerPayload.recoveredFrom` existir) e devolve `"paid"`; senão devolve `"already"`.
  - `isModalFlow(checkout: CheckoutRecord): boolean` (`providerPayload.flow === "modal"`).

- [ ] **Step 1: Testes a falhar** (`vi.mock` de storage, capi e communication-service):
  - `amountsMatch(3498, "3498.00") === true`, `amountsMatch(3498, 2499) === false`, `amountsMatch(3498, undefined) === true`;
  - duas chamadas `finalizePaidCheckout` em paralelo com `markCheckoutPaid` a devolver `true` e depois `false` → `sendOrderConfirmation` chamado 1 vez;
  - raw `{data:{amount:1}}` para um checkout de 3498 → `"amount_mismatch"`, e `markCheckoutPaid` nunca chamado.

  Webhook (`tests/api/webhook.test.ts`, que importa `POST` da rota e constrói um `NextRequest`):
  - corpo `{event:"payment.success", data:{reference:"R1", amount:3498}}` assinado com `PAYKB_WEBHOOK_SECRET` (`"whsec_test"`) no header `X-PayKB-Signature` → 200 e `finalizePaidCheckout` chamado;
  - assinatura inválida num checkout modal → chama `getPaykbStatus` e só finaliza se devolver `paid`.
- [ ] **Step 2:** `npm test` → FAIL.
- [ ] **Step 3:** Implementar `finalize.ts`.
  - Webhook: aceitar os headers `x-kb-signature` e `x-paykb-signature` (e os existentes), validar com `verifyWithAnySecret(raw, [env.PAYKB_WEBHOOK_SECRET, env.KB_AGENCY_WEBHOOK_SECRET], sig)`, e voltar a verificar com `getPaykbStatus` (modal) ou `getChargeStatus` (legado). Substituir os efeitos inline por `finalizePaidCheckout`. Responder `{ status: "ok" }` com 200.
  - Rota de estado: se `isModalFlow`, usar `getPaykbStatus` (sem a lógica de 24 h de referência nem a graça do Express), finalizar em `paid` e marcar `failed` em `failed`. O caminho legado fica igual, mas passa a chamar `finalizePaidCheckout`. Em modo simulado fora de produção, mantém o auto-pago aos 20 s.
- [ ] **Step 4:** `npm test` → PASS. `npx tsc --noEmit` → sem erros.
- [ ] **Step 5: Commit** `refactor(pay): finalizePaidCheckout único + webhook/estado PayKB v1`

### Task 6: Settings de fluxo, override de admin e alerta humano

**Files:**
- Create: `lib/payment/flow.ts`, `app/api/admin/payment-test/route.ts`
- Modify: `lib/storage.ts` (getters), `app/api/admin/settings/route.ts`, `app/admin/(dashboard)/definicoes/page.tsx`
- Test: `tests/payment/flow.test.ts`

**Interfaces:**
- Produces:
  - `getPaymentFlowSettings(): Promise<{ paymentFlow: "modal" | "legacy"; humanCloseEnabled: boolean }>` em storage (chaves `payment_flow` e `human_close_enabled`; os defaults vêm das Global Constraints).
  - `resolvePaymentFlow(setting: "modal" | "legacy", overrideCookie: string | undefined): "modal" | "legacy"`: o cookie `ro_pay_flow` com valor `"modal"` ou `"legacy"` ganha; qualquer outro valor é ignorado.
  - `POST /api/admin/payment-test` com `{ flow: "modal" | "legacy" | "off" }`: só com `isAdmin()`, senão 401. Define o cookie `ro_pay_flow` (httpOnly, `sameSite: "lax"`, `secure` em produção, `maxAge` de 2 h); com `"off"` apaga-o.
  - Settings PATCH aceita `paymentFlow` e `humanCloseEnabled`.
- [ ] **Step 1: Testes a falhar** de `resolvePaymentFlow`:
  - `("legacy","modal") → "modal"`;
  - `("modal",undefined) → "modal"`;
  - `("legacy","hack") → "legacy"`.
- [ ] **Step 2:** `npm test` → FAIL.
- [ ] **Step 3:** Implementar. Em Definições, acrescentar a secção "Pagamento":
  - seletor Modal/Legado;
  - interruptor "Alerta humano (Pushcut)";
  - botão "Testar pagamento novo neste browser", que chama `payment-test` com `modal`;
  - botão "Sair do teste", que chama `payment-test` com `off`.
- [ ] **Step 4:** `npm test` → PASS. `npx tsc --noEmit` OK.
- [ ] **Step 5: Commit** `feat(admin): interruptor de fluxo de pagamento + override de teste`

### Task 7: Rota de cobrança `POST /api/payment/charge` + eventos do funil

**Files:**
- Create: `app/api/payment/charge/route.ts`, `app/api/funnel-event/route.ts`, `lib/payment/charge-service.ts`, `lib/recovery/resume-token.ts`
- Test: `tests/payment/charge-service.test.ts`, `tests/recovery/resume-token.test.ts`

**Interfaces:**
- Consumes: `computeCharge` (T1), `createModalCharge` (T4), `getSettings`, `insertCheckout`, `findCheckout`, `insertFunnelEvent` (T3), `normalizePhone`.
- Produces:
  - `resume-token.ts`: `signResumeToken(ref: string): Promise<string>` (JWT HS256 com `JWT_SECRET`, `{ ref }`, `exp` 7 dias) e `verifyResumeToken(token: string): Promise<string | null>`. Um `resumeToken` válido grava `recoveredFrom: <ref>` no novo checkout.
  - O body (zod) aceita `{ name: string(2..80); phone: string(7..24); product: enum ebook|quiz|ebook_upsell = ebook; orderBump: boolean = false; affiliateToken?: string(<=32); ab?: record<string>; fbp?: string(<=255); fbc?: string(<=255); retryReference?: string(<=64); resumeToken?: string(<=512) }` com `.strict()`. Campos desconhecidos (ex.: `amount`) → 400.
  - `createOrReuseModalCharge(input: ParsedBody, meta: { ip?: string; userAgent?: string }): Promise<{ reference: string; modalUrl: string; reused: boolean }>`
    - **Reutiliza** se `retryReference` apontar para um checkout `pending` do mesmo telefone normalizado com `modalUrl` guardado, **ou** se houver um checkout modal `pending` do mesmo telefone, produto e bump criado há menos de 30 min. Devolve o `modalUrl` guardado.
    - Caso contrário: `reference = "ROV2-" + base36(Date.now()) + "-" + 5 caracteres aleatórios`. Chama `insertCheckout({ entity: "modal", paymentReference: reference, status: "pending", providerPayload: { flow: "modal", product, orderBump, ab, fbp, fbc, clientIpAddress, clientUserAgent, recoveredFrom? } })` **antes** de chamar a PayKB. Depois grava `{ modalUrl, charge: raw }` com `updateCheckoutStatus(ref, "pending", …)`. Se a PayKB falhar: `failed` com `reason: "charge_error"` e o erro sobe.
    - `insertFunnelEvent("pay_click", reference, phone)`.
  - Resposta da rota: `200 { reference, modalUrl }`; erro → `502 { error: "Não foi possível iniciar o pagamento. Tenta outra vez." }`. Rate limit existente `payment-charge:<ip>`, 10/min.
  - `POST /api/funnel-event` com `{ event: "checkout_view" | "modal_open" | "modal_close_unpaid" | "rescue_retry_click"; reference?: string }` → 204. Em `modal_close_unpaid`, se `humanCloseEnabled` estiver ligado e não existir `human_alert_sent` para essa reference, envia um Pushcut (`PUSHCUT_URL`) com o título `"🛒 Pagamento por fechar"` e o texto `"<nome> · <telefone> · <produto> · <valor> Kz"`, e grava `human_alert_sent`.
- [ ] **Step 1: Testes a falhar** (storage e paykb mockados):
  - `resume-token.test.ts`: assinar e verificar devolve o ref; um token adulterado devolve `null`;
  - `orderBump: true` com `priceOrderBump: 999` → `insertCheckout` recebe `amount: 3498`;
  - um body com `amount: 1` → o zod rejeita;
  - segunda chamada com o mesmo telefone em formato diferente, mesmo produto e bump, com o checkout `pending` mockado criado há 5 min → `reused: true`, `createModalCharge` chamado 1 vez;
  - `createModalCharge` a lançar um erro → o checkout fica `failed` com `reason: "charge_error"`.
- [ ] **Step 2:** `npm test` → FAIL.
- [ ] **Step 3:** Implementar o serviço e as rotas (`preferredRegion = "cpt1"` na rota de cobrança).
- [ ] **Step 4:** `npm test` → PASS.
- [ ] **Step 5: Commit** `feat(pay): rota de cobrança modal com preço no servidor`

### Task 8: UI do checkout modal + ecrã de resgate

**Files:**
- Create: `components/checkout/modal-pay.tsx`
- Modify: `app/checkout/pagamento/page.tsx` (resolve o fluxo pelo cookie e pelo setting; lê `?r=` para preencher), `app/checkout/pagamento/client.tsx` (com `flow === "modal"`, mostra `<ModalPay>` no lugar do seletor de método, do campo Express e do ecrã de referência; tudo o resto fica igual)

**Interfaces:**
- Consumes: `POST /api/payment/charge`, `GET /api/payment/status/[reference]`, `POST /api/funnel-event` (T7), `resolvePaymentFlow` + `getPaymentFlowSettings` (T6).
- Produces: `<ModalPay product name phone orderBump affiliateToken resumeToken? onPaid={() => void} />`

- [ ] **Step 1:** Implementar `ModalPay`, com o design system existente (Dark Premium, mobile-first):
  - **Botão** "Pagar com Multicaixa" (estados: a carregar / erro com a mensagem da rota).
  - **Overlay** `<dialog>` em ecrã inteiro no telemóvel, com `<iframe src={modalUrl} allow="payment" sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox allow-top-navigation-by-user-activation">`, botão fechar (×) e Esc.
  - **Polling** a cada 2,5 s enquanto está aberto. Continua 10 min depois de fechar. Com `paid`: fecha, `onPaid()` → `router.push("/acesso?ref=<reference>")`, com o `trackEvent("Purchase")` que o fluxo actual já faz.
  - **Ecrã de resgate** ao fechar sem `paid`: o texto da §5.3 do spec, botão "Tentar outra vez" (`rescue_retry_click`, que chama a cobrança com `retryReference`) e "Falar com a Sofia" (abre o chat existente).
  - **Eventos:** `checkout_view` ao montar, `modal_open`, `modal_close_unpaid`. Mantém `trackEvent("InitiateCheckout")` no clique.
- [ ] **Step 2:** Em `page.tsx`, ler `cookies().get("ro_pay_flow")` e calcular o `flow`. Se houver `?r=<token>` válido (`verifyResumeToken`, T7), passar `prefill { name, phone, product, orderBump }` ao cliente, que preenche o store e o bump.
- [ ] **Step 3: Verificar no browser** (`npm run dev`, sem `PAYKB_SECRET_KEY` no ambiente local para cair no modo simulado). **Atenção:** `.env.local` aponta para a BD de produção, por isso correr com `DATABASE_URL=` vazio para usar o fallback JSON. Activar o override com cookie manual `ro_pay_flow=modal`. Esperado:
  - o botão abre o overlay com `/checkout/simulado`;
  - fechar mostra o resgate;
  - "Tentar outra vez" reabre o mesmo modal;
  - aos ~20 s o polling vê `paid` e navega para `/acesso`.

  Verificar também em 375 px de largura.
- [ ] **Step 4:** `npm run lint` e `npx tsc --noEmit` → sem erros.
- [ ] **Step 5: Commit** `feat(checkout): pagamento por modal PayKB + ecrã de resgate`

### Task 9: Recuperação por WhatsApp (canal, regras, link de retoma, cron)

**Files:**
- Create: `lib/messaging/recovery-channel.ts`, `lib/recovery/schedule.ts`, `lib/recovery/messages.ts`, `lib/recovery/run.ts`, `app/checkout/retomar/[token]/route.ts`
- Modify: `app/api/cron/recover-pending/route.ts`, `lib/communication-service.ts` (a confirmação passa pelo canal)
- Test: `tests/recovery/schedule.test.ts`, `tests/recovery/run.test.ts`
- Consumes: `signResumeToken`/`verifyResumeToken` (T7), `finalizePaidCheckout` (T5), funções de storage (T3).

**Interfaces:**
- `recovery-channel.ts`:
  - `sendMessage(m: { phone: string; text: string; dedupeKey: string }): Promise<{ ok: boolean; channel: "baileys" | "openwa"; queued: boolean; error?: string }>`. Com `BAILEYS_API_URL` configurado: `POST {url}/send` com body `{ to, text, dedupeKey }`, Bearer `BAILEYS_API_KEY` e timeout de 5 s; 202 ou 200 → `queued: true`. Sem Baileys: usa `sendWhatsAppMessage(phone, text)` (OpenWA) de `lib/whatsapp.ts`, com `queued: false`.
  - `channelHealth(): Promise<{ connected: boolean | null }>`: `GET {url}/health`; sem Baileys devolve `null`.
- `schedule.ts`:
  - `isQuietHours(now: Date): boolean`
  - `pickRecoveryStep(c: { createdAt: Date; now: Date; sentM10At?: Date; sentH2At?: Date }): "m10" | "h2" | null`:
    - `m10` quando passaram ≥ 10 min e < 12 h e ainda não foi enviado;
    - `h2` quando passaram ≥ 120 min e < 24 h, a `m10` foi enviada há ≥ 90 min e a `h2` ainda não foi enviada;
    - nas horas de silêncio devolve sempre `null`. Assim, uma mensagem devida durante a noite sai na primeira execução depois das 07h00.
- `messages.ts`: `recoveryText(step: "m10" | "h2", name: string, link: string, variant: number): string`. Duas variantes por passo, escolhidas por `variant % 2`. Primeiro nome apenas. Sem nome de produto (o produto muda no projecto 2). Todas terminam com `"\n\nSe não quiseres mais mensagens, responde SAIR."`. Texto:
  - m10 v0: `"Olá {nome}! Vi que o teu pagamento ficou a meio. Se deu algum problema, é só tocar aqui para continuar de onde paraste: {link}\nPodes pagar por Multicaixa Express ou referência (no ATM ou na app do banco)."`
  - m10 v1: `"{nome}, a tua encomenda ainda está guardada. Para terminar o pagamento em 1 minuto: {link}\nAlguma dúvida? Responde a esta mensagem."`
  - h2 v0: `"Olá {nome}, ainda queres o teu acesso ao guia? O link continua activo: {link}\nTens garantia de 7 dias: se não gostares, devolvemos o valor."`
  - h2 v1: `"{nome}, só para lembrar: o teu pedido continua à espera. Terminas aqui: {link}\nGarantia de 7 dias, sem risco."`
- `run.ts`: `runRecovery(now: Date): Promise<{ queued: number; skipped: Record<string, number> }>`
  - candidatos: checkouts `pending` ou `failed` das últimas 24 h; o mais recente por telefone normalizado; ignorar `status === "paid"`;
  - para cada candidato, por esta ordem: `pickRecoveryStep` → `isPhoneOptedOut` → `hasPaidCheckoutSince(phone, createdAt)` → `countRecoveryMessagesSince(phone, now - 7d) < 2` → **reler o checkout** e confirmar que não está `paid` → `sendMessage({ dedupeKey: "<ref>:<step>" })`;
  - em sucesso: `insertCommunicationLog({ type: "recovery_10m" | "recovery_2h", status: queued ? "queued" : "sent", channel: "whatsapp" })`, marcar `providerPayload.recovery.m10` ou `.h2` (ISO) com `updateCheckoutStatus(ref, <status actual>, …)` e `insertFunnelEvent("recovery_sent_m10" | "recovery_sent_h2")`;
  - em falha: log `failed`;
  - no máximo `MAX_RECOVERY_PER_RUN = 10` envios por execução, em paralelo (`Promise.allSettled`);
  - o link é `<APP_URL>/checkout/retomar/<token>`.
- `GET /checkout/retomar/[token]`: token válido e checkout encontrado → `insertFunnelEvent("recovery_link_open")` e redirect 302 para `/checkout/pagamento?product=<p>&r=<token>`. Token inválido → redirect para `/checkout/pagamento`.
- Cron (`recover-pending`):
  - exporta `GET` e `POST` (o cron-job.org usa POST);
  - reconciliação: checkouts modal → `getPaykbStatus`, os outros → `getChargeStatus`; `paid` → `finalizePaidCheckout`; `failed` → `updateCheckoutStatus(…, "failed")`;
  - **remover** os lembretes 1 h/6 h e o `sendAbandonedCart`;
  - depois chamar `runRecovery(new Date())`;
  - checkouts modal `pending` há ≥ 3 min com `humanCloseEnabled` e sem `human_alert_sent` → Pushcut + evento;
  - `channelHealth().connected === false` e sem `channel_down_alert` na última hora → Pushcut `"⚠️ WhatsApp (Baileys) desligado"` + evento;
  - a passagem de reenvio de confirmações (`getPaidCheckoutsNeedingConfirmation`) mantém-se.
- `sendOrderConfirmation`: extrair de `sendOrderConfirmationWhatsApp` a função pura `orderConfirmationText(name: string, accessUrl: string, vipLink?: string): string` (em `lib/whatsapp.ts`) e usar `sendMessage({ dedupeKey: "<ref>:confirmation", text: orderConfirmationText(...) })` e mantém o fallback por SMS só para a confirmação. Não envia nada se o número estiver bloqueado.

- [ ] **Step 1: Testes a falhar**
  - `schedule.test.ts`:
    - created 09:00 Luanda, now 09:12 → `"m10"`;
    - now 09:08 → `null`;
    - created 22:50, now 23:01 → `null` (silêncio);
    - mesmo checkout, now 07:01 do dia seguinte → `"m10"`;
    - m10 enviada às 07:01, now 07:30 → `null`, now 08:35 → `"h2"`;
    - created há 25 h → `null`.
  - `run.test.ts` (storage, canal e tempo mockados):
    - telefone bloqueado em formato `+244 …` → 0 envios;
    - telefone com outro checkout `paid` → 0 envios;
    - checkout que passa a `paid` na releitura → 0 envios;
    - 2 mensagens nos últimos 7 dias → 0 envios;
    - 15 candidatos elegíveis → exactamente 10 envios;
    - envio OK pelo Baileys → log `status: "queued"` e `dedupeKey "<ref>:m10"`.
  - Teste do cron: checkout modal `pending` em que `getPaykbStatus` devolve `paid` → `finalizePaidCheckout` chamado 1 vez.
- [ ] **Step 2:** `npm test` → FAIL.
- [ ] **Step 3:** Implementar os módulos, o cron e o redirect.
- [ ] **Step 4:** `npm test` → PASS. `npx tsc --noEmit` OK.
- [ ] **Step 5: Commit** `feat(recovery): WhatsApp 10min/2h via canal trocável + link de retoma`

### Task 10: Admin — bloquear números e métricas do pagamento

**Files:**
- Create: `app/api/admin/optouts/route.ts`
- Modify: `lib/storage.ts` (`getPaymentFunnelStats`), `app/admin/(dashboard)/leads/page.tsx` (botão "Bloquear número" / "Desbloquear"), `app/admin/(dashboard)/pagamentos/page.tsx` (cartão de métricas)
- Test: `tests/storage/payment-stats.test.ts`

**Interfaces:**
- `GET /api/admin/optouts` → a lista. `POST { phone, reason? }` → adicionar. `DELETE { phone }` → remover. Tudo atrás de `isAdmin()`.
- `getPaymentFunnelStats(weeks: number): Promise<{ weekStart: string; tried: number; paid: number; rate: number; recoveredPaid: number }[]>`:
  - `tried` = telefones distintos com checkout na semana (segunda-feira, Luanda);
  - `paid` = telefones distintos com checkout `paid` na semana;
  - `rate = paid / tried` (0 se `tried` for 0);
  - `recoveredPaid` = eventos `recovery_paid` na semana.
- [ ] **Step 1: Teste a falhar** com o fallback JSON: 3 telefones tentam (um deles 2 vezes), 1 paga → `{ tried: 3, paid: 1, rate: 1/3 }`.
- [ ] **Step 2:** `npm test` → FAIL.
- [ ] **Step 3:** Implementar a função, a rota e a UI. No cartão de pagamentos, mostrar as últimas 4 semanas: "Tentaram / Pagaram / Taxa / Vendas vindas da recuperação".
- [ ] **Step 4:** `npm test` → PASS. Lint e tsc OK.
- [ ] **Step 5: Commit** `feat(admin): bloqueio de números + métricas tentou→pagou`

### Task 11: Documentação operacional e verificação final

**Files:**
- Modify: `CRON-SETUP.md` (de 5 em 5 min, POST ou GET; o que o cron faz agora), `DIAGNOSTICO-PAGAMENTOS.md` (variáveis PayKB v1, como validar com o override)
- Create: `docs/baileys-contract.md` (contrato da §5.4: `/send` 202 com `dedupeKey` e ritmo de 20–60 s do lado do serviço, `/health`, número dedicado)

- [ ] **Step 1:** Escrever os documentos sem nenhum valor de segredo (só nomes de variáveis).
- [ ] **Step 2:** `npm test && npm run lint && npx tsc --noEmit && npm run build` → tudo passa.
- [ ] **Step 3:** Confirmar que `git grep -nE "sk_live_[A-Za-z0-9]{8,}|whsec_[A-Za-z0-9]{8,}"` não devolve nada.
- [ ] **Step 4: Commit** `docs: operação do pagamento modal e recuperação`
- [ ] **Step 5: PARAR.** Entregar ao Kiúma a lista de passos de lançamento, que ele confirma um a um:
  1. pôr `PAYKB_SECRET_KEY` e `PAYKB_WEBHOOK_SECRET` (rodadas) em Production na Vercel;
  2. registar o webhook no painel PayKB;
  3. push para `main` (deploy com `paymentFlow = legacy`);
  4. admin → "Testar pagamento novo" → pagamento real mínimo por Express e por Referência;
  5. confirmar webhook, `/acesso`, confirmação e Purchase uma só vez;
  6. passar `paymentFlow` a `modal`;
  7. mudar o cron-job.org para de 5 em 5 min;
  8. configurar o Baileys quando estiver pronto.
