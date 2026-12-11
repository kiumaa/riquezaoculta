# Funil novo: plano de construção

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Substituir o funil atual (landing → contacto → quiz → resultado → oferta → checkout) pelo funil novo: gancho → vídeo de vendas → diagnóstico de 5 perguntas sobre "fugas" de dinheiro → contacto → resultado com oferta → checkout. O "Riqueza Oculta" passa a ser o produto principal e o "1M em Uma Semana" passa a order bump.

**Architecture:**
- **Catálogo:** o módulo `lib/catalog.ts` decide os nomes e os entregáveis pelo catálogo de cada checkout. É `v2` quando `providerPayload.catalog === "v2"` e `v1` em todos os outros casos, incluindo checkouts antigos.
- **Diagnóstico:** é um motor puro (`lib/diagnostico/`) com dados num ficheiro. As páginas novas vivem em `/`, `/mensagem`, `/diagnostico`, `/diagnostico/contacto` e `/resultado`. O checkout, o `/acesso` e o retomar mantêm-se.
- **Rotas antigas:** passam a redirects em `next.config.mjs`.
- **Medição:** usa a tabela `funnel_events`, que já existe. O `visitorId` vai em `meta`.

**Tech Stack:** Next.js 15.5 App Router, React 19, TypeScript, Tailwind 3, Zustand 5, zod, Drizzle/Neon, Vitest 5 (`environment: node`, `tests/**/*.test.ts`).

**Spec:** `docs/superpowers/specs/2026-12-11-funil-novo-design.md` (aprovado).

## Global Constraints

- **Branch e deploy.**
  - Tudo é feito em `feat/funil-novo`.
  - Não se faz push nem merge para `main`: cada push para `main` faz deploy em produção.
  - Não se altera a base de dados de produção e não se cria nenhuma migração.
  - Não se lê nem se imprime `.env.local`.
  - `data/runtime.json` nunca entra num commit.
- **Promessa (texto exato):** "Riqueza Oculta: o método definitivo para parar de perder o dinheiro que já ganhas e pô-lo a render, em 30 dias, com o salário que tens hoje."
- **Produtos e preços.**
  - Principal: "Riqueza Oculta: o método". Bump: "1M em Uma Semana".
  - Os preços vêm sempre de `getSettings()`: `priceOriginal` 4500, `pricePromo` 2499, `priceOrderBump` 999. Nenhum valor vem do browser.
- **Identidade visual:**
  - fundo `#030806`;
  - verdes `brand #20e67e`, `brandDark #15b663` e `brandBright #9bffcb`;
  - texto `ink #ebfff3` e `soft #9cb8ab`;
  - fonte Space Grotesk, a que já existe.
- **Acessibilidade e movimento:**
  - contraste AA;
  - áreas de toque de pelo menos 44 px;
  - as animações respeitam `prefers-reduced-motion`.
- **O diagnóstico tem exatamente 5 perguntas.** A estrutura aceita 4 a 6 fugas. Em caso de empate ganha a primeira fuga na ordem do ficheiro de dados.
- **Afiliados e UTM:** o `ref` de afiliado e os parâmetros UTM acompanham todos os redirecionamentos.
- **Compras antigas:** um checkout sem `catalog: "v2"` mantém exatamente as regras de entrega e os nomes de hoje.
- **Textos provisórios:**
  - coerentes com a promessa;
  - sem números de resultados inventados nem garantias de rendimento;
  - sem testemunhos novos inventados.
- **Copy em português de Angola,** com "tu".
- **Rotas que chamam KB/PayKB:** mantêm `preferredRegion = "cpt1"`.
- **Commits:** terminam com `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- **Verificação de cada tarefa:**
  - `npm test` sem falhas;
  - `npx tsc --noEmit` sem erros (repor `tsconfig.tsbuildinfo` depois);
  - `npm run lint` sem avisos.
- **Build:** com as variáveis de `.env.local` em branco:
  `env $(grep -oE '^[A-Za-z_][A-Za-z0-9_]*' .env.local | sed 's/$/=/' | tr '\n' ' ') NEXT_PUBLIC_APP_URL=http://127.0.0.1:9 npm run build`.
  Este comando lê só os nomes das variáveis, nunca os valores.

## Review Focus

1. **Comprador antigo.** Abre `/acesso?ref=<ref antiga>` ou `/api/download/<ref>?item=bonus` de uma compra v1 com bump. Deve continuar a descarregar o guia 1M e o Riqueza Oculta (Task 1).
2. **Link de afiliado antigo.** `/simulador/inicio?ref=ABC&utm_source=fb` chega a `/?ref=ABC&utm_source=fb` e o afiliado é gravado (Task 12).
3. **Visitante que entra em `/resultado` ou `/diagnostico/contacto` sem ter feito o diagnóstico.** É mandado para `/`, sem ecrã em branco nem erro (Tasks 9 e 10).
4. **Rede lenta ou vídeo que não arranca.** O botão do diagnóstico aparece mesmo assim, ao chegar o segundo configurado ou após 8 s de erro ou bloqueio, e a 480p é escolhida em `2g`, `slow-2g`, `3g` ou `saveData` (Task 8).
5. **Textos antigos do admin.** Valores guardados na base de dados para `landing`, `oferta` ou `payment` não podem aparecer no funil novo com o produto errado (Tasks 6 e 11).

---

### Task 1: Catálogo v2 (nomes, cobrança e entregáveis)

**Files:**
- Create: `lib/catalog.ts`
- Modify:
  - `lib/payment/pricing.ts`
  - `lib/payment/charge-service.ts:136-150`
  - `app/api/payment/session/route.ts:55-85`
  - `app/api/payment/express/route.ts` (a mesma lógica de descrição)
  - `lib/fulfillment.ts`
  - `app/api/download/[reference]/route.ts`
  - `next.config.mjs` (`outputFileTracingIncludes` só se mudar o nome de um ficheiro)
- Test:
  - `tests/payment/catalog.test.ts`
  - `tests/payment/fulfillment.test.ts`
  - `tests/payment/pricing.test.ts`

**Interfaces:**
- Produces, em `lib/catalog.ts`:
  - `type Catalog = "v1" | "v2"`
  - `const CURRENT_CATALOG: Catalog = "v2"`
  - `catalogOf(providerPayload: unknown): Catalog`: devolve `"v2"` só quando `payload.catalog === "v2"`.
  - `productNames(catalog: Catalog): { main: string; bump: string }`
    - v2 → `{ main: "Riqueza Oculta: o método", bump: "1M em Uma Semana" }`
    - v1 → `{ main: "Guia 1M em Uma Semana", bump: "Guia Riqueza Oculta" }`
- Produces, em `lib/payment/pricing.ts`:
  - `computeCharge({ product, orderBump, settings, catalog? })`, com `catalog` `"v2"` por defeito.
  - Em v2, `ebook` e `ebook_upsell` dão "Riqueza Oculta: o método", e com bump juntam " + 1M em Uma Semana".
  - Em v2, `quiz` mantém o texto de hoje.
  - Os valores não mudam.
- Produces, em `lib/fulfillment.ts`:
  - `type DeliverableId = "guia1m" | "riqueza"`, com o mesmo ficheiro `Riqueza_Oculta.pdf`.
  - `getDeliverableById("bonus")` devolve o item `riqueza`, porque é o id dos links antigos.
  - `getDeliverables(payload, amount)`:
    - v1: `[guia1m]`, mais `riqueza` se houver bump (regra e fallback por valor de hoje);
    - v2: `[riqueza]`, mais `guia1m` se `orderBump` for verdadeiro.
  - Títulos:
    - v1: "Guia 1M em Uma Semana" e "Bónus: Riqueza Oculta";
    - v2: "Riqueza Oculta: o método" e "Bónus: 1M em Uma Semana".

- [ ] **Step 1: Escrever os testes que falham**
  - `catalog.test.ts`:
    - `catalogOf({catalog:"v2"}) === "v2"`;
    - `catalogOf({})`, `catalogOf(null)` e `catalogOf({catalog:"v3"})` dão `"v1"`;
    - os nomes de `productNames` são os indicados acima.
  - `fulfillment.test.ts` (mock de `@/lib/storage` `getSettings` → `{pricePromo:2499, priceQuiz:1000, ...}`):
    - v1 sem bump, amount 2499 → ids `["guia1m"]`;
    - v1 sem flag, amount 3498 → `["guia1m","riqueza"]` (fallback por valor);
    - v2 com `orderBump:true` → `["riqueza","guia1m"]`;
    - v2 sem bump → `["riqueza"]`;
    - `product:"quiz"` → `[]`;
    - `getDeliverableById("bonus")?.id === "riqueza"`.
  - `pricing.test.ts`: em v2 com bump, a descrição é `"Riqueza Oculta: o método + 1M em Uma Semana"` e o amount é 3498. Os testes v1 existentes passam `catalog:"v1"`.
- [ ] **Step 2: Correr `npx vitest run tests/payment` e ver as falhas.**
- [ ] **Step 3: Implementar `lib/catalog.ts`, `computeCharge` com catálogo e `lib/fulfillment.ts` por catálogo.**
  - A rota de download compara pelo id resolvido, para que `item=bonus` dê o `riqueza` autorizado.
- [ ] **Step 4: Gravar `catalog: CURRENT_CATALOG`** no `providerPayload` de `insertCheckout` em `charge-service.ts`, `session/route.ts` e `express/route.ts`.
  - As rotas `session` e `express` passam a usar `computeCharge` em vez da lógica de descrição duplicada.
- [ ] **Step 5: Correr `npm test`, `npx tsc --noEmit` e `npm run lint`, e ver tudo a passar.**
- [ ] **Step 6: Commit `feat(catalog): catálogo v2 com Riqueza Oculta como principal e 1M como bump`.**

### Task 2: Nomes do produto nas mensagens

**Files:**
- Modify:
  - `lib/whatsapp.ts` (`orderConfirmationText`, `sendReferenceReminderWhatsApp`, `sendAbandonedCartWhatsApp`)
  - `lib/providers/sms/bulkgate.ts` (todas as funções que dizem "1M em Uma Semana")
  - os pontos que as chamam: `lib/payment/finalize.ts` e o que `grep -rn "orderConfirmationText\|sendOrderConfirmationSms\|sendReferenceReminder\|sendAbandonedCart\|sendRecoveryMessage\|sendPaymentReferenceSms" lib app` encontrar
- Test:
  - `tests/messaging/confirmation.test.ts`
  - `tests/messaging/sms-confirmation.test.ts`

**Interfaces:**
- Consumes: `catalogOf` e `productNames` da Task 1.
- Produces:
  - Cada função de mensagem recebe `productName: string` como último parâmetro, com o valor por defeito `productNames("v1").main`, para não partir quem ainda não o passa.
  - Quem chama e tem o checkout passa `productNames(catalogOf(checkout.providerPayload)).main`.
  - Quem só tem lead ou telefone passa `productNames(CURRENT_CATALOG).main`.

- [ ] **Step 1: Testes que falham.**
  - `orderConfirmationText("Ana", url, undefined, "Riqueza Oculta: o método")` contém `*Riqueza Oculta: o método*` e não contém `1M`.
  - A confirmação SMS com o nome v2 contém "Riqueza Oculta". As SMS são ASCII sem acentos: confirmar que a função de hoje não os retira e, se retirar, o teste espera o texto sem acentos.
  - Um teste de `finalize` com payload `{catalog:"v2"}` envia o texto com "Riqueza Oculta".
- [ ] **Step 2: Correr `npx vitest run tests/messaging tests/payment/finalize.test.ts` e ver as falhas.**
- [ ] **Step 3: Implementar o parâmetro e passá-lo em cada ponto que chama.**
- [ ] **Step 4: Correr as três verificações e ver tudo a passar.**
- [ ] **Step 5: Commit `feat(msg): nome do produto nas mensagens segue o catálogo`.**

### Task 3: Motor do diagnóstico de fugas

**Files:**
- Create:
  - `lib/diagnostico/types.ts`
  - `lib/diagnostico/fugas.ts` (dados provisórios)
  - `lib/diagnostico/engine.ts`
- Test: `tests/diagnostico/engine.test.ts`

**Interfaces:**
- Produces, em `types.ts`:
  - `type FugaId = string`
  - `type Fuga = { id: FugaId; nome: string; resumo: string; descricao: string; parteMetodo: 1 | 2 | 3; parteMetodoTexto: string; icone: string }`
  - `type DiagOption = { id: string; label: string; pesos: Partial<Record<FugaId, number>> }`
  - `type DiagQuestion = { id: string; prompt: string; options: DiagOption[] }`
  - `type DiagnosticoResult = { principal: FugaId; percentagens: Record<FugaId, number> }`
- Produces, em `fugas.ts`:
  - `FUGAS: Fuga[]`, com 4 itens por esta ordem:
    - `generoso` ("O Generoso", família primeiro);
    - `impulsivo` ("O Impulsivo");
    - `adiador` ("O Adiador");
    - `invisivel` ("O Invisível", pequenos gastos).
  - `PERGUNTAS: DiagQuestion[]`, com 5 perguntas de 4 opções cada, pesos de 0 a 3. A primeira é "Quando recebes o salário, o que acontece primeiro?", com as quatro opções da maqueta.
- Produces, em `engine.ts`:
  - `evaluateDiagnostico(answers: Record<string, string>, fugas = FUGAS, perguntas = PERGUNTAS): DiagnosticoResult`
    - Soma os pesos das opções escolhidas.
    - Respostas desconhecidas são ignoradas.
    - Em empate ganha a primeira fuga na ordem de `fugas`.
    - As `percentagens` são inteiros que somam 100, arredondados pelo método do maior resto.
    - Com pontuação total 0, a principal é a primeira fuga com 100.
  - `getFuga(id: FugaId): Fuga | undefined`

- [ ] **Step 1: Testes que falham.**
  - `PERGUNTAS.length === 5`.
  - `FUGAS.length` está entre 4 e 6.
  - Cada opção só tem pesos para ids que existem.
  - Respostas que favorecem `impulsivo` dão `principal === "impulsivo"`.
  - Empate entre `generoso` e `adiador` dá `"generoso"`.
  - A soma das percentagens é 100 para 50 combinações aleatórias com seed fixa.
  - `{}` dá `{principal:"generoso", percentagens:{generoso:100, impulsivo:0, adiador:0, invisivel:0}}`.
  - Uma resposta com id desconhecido é ignorada.
- [ ] **Step 2: Correr `npx vitest run tests/diagnostico` e ver as falhas.**
- [ ] **Step 3: Implementar os dados e o motor.**
  - Os textos das fugas são provisórios e coerentes com a promessa.
  - O `parteMetodoTexto` aponta para a parte do método que fecha a fuga, por exemplo "Parte 2 — Prender o dinheiro".
- [ ] **Step 4: Correr as três verificações e ver tudo a passar.**
- [ ] **Step 5: Commit `feat(diagnostico): motor de fugas com 5 perguntas`.**

### Task 4: Estado do funil e medição

**Files:**
- Modify:
  - `lib/store/funnel-store.ts`
  - `app/api/funnel-event/route.ts`
  - `lib/types.ts` (`FunnelEventName`)
- Create: `lib/funnel-tracking.ts`
- Test:
  - `tests/api/funnel-event-route.test.ts`
  - `tests/funnel/tracking.test.ts`

**Interfaces:**
- Produces, no store (persistido com o mesmo nome `ro-v2-funnel`):
  - `diagAnswers: Record<string,string>`
  - `diagnostico: DiagnosticoResult | null`
  - `answerDiag(questionId, optionId)`
  - `finalizeDiagnostico(): DiagnosticoResult` (usa `evaluateDiagnostico`)
  - `resetDiagnostico()`
  - Os campos antigos (`answers`, `result`, `quizOrder` e as ações do quiz antigo) saem na Task 12. Esta tarefa só acrescenta.
- Produces, `FunnelEventName` = os 4 eventos de hoje mais:
  - `hook_view`, `vsl_play`, `vsl_25`, `vsl_50`, `vsl_75`, `vsl_complete`, `vsl_cta_click`;
  - `quiz_start`, `quiz_complete`, `lead_submit`, `result_view`, `offer_click`.
- Produces, rota `/api/funnel-event`:
  - O body aceita também `visitorId` (`z.string().regex(/^[a-z0-9-]{8,64}$/).optional()`).
  - Grava `meta: { visitorId }`.
  - Continua `.strict()`, com o mesmo limite por IP.
- Produces, em `lib/funnel-tracking.ts` (só no cliente):
  - `getVisitorId(): string`: `crypto.randomUUID()` guardado em `localStorage["ro-visitor"]`.
  - `trackFunnel(event: FunnelStepEvent): void`
    - Envia uma vez por sessão, controlado por `sessionStorage["ro-ev-<event>"]`.
    - Faz `POST` com `keepalive: true`.
    - Espelha no pixel: `vsl_play` e `result_view` → `trackEvent("ViewContent", { content_name: productNames(CURRENT_CATALOG).main })`.
    - `lead_submit` não é espelhado aqui: o Lead do pixel sai na página de contacto com o `eventID` partilhado com o CAPI.
  - `FunnelStepEvent`: a união dos 12 eventos novos.

- [ ] **Step 1: Testes que falham.**
  - Rota:
    - `{event:"vsl_50", visitorId:"abc12345-x"}` → 204 e `insertFunnelEvent` chamado com `meta.visitorId`;
    - `{event:"nao_existe"}` → 400;
    - um campo a mais → 400.
  - Tracking, com `localStorage`, `sessionStorage` e `fetch` simulados em `globalThis`: a segunda chamada a `trackFunnel("hook_view")` na mesma sessão não faz `fetch`.
- [ ] **Step 2: Correr `npx vitest run tests/api/funnel-event-route.test.ts tests/funnel` e ver as falhas.**
- [ ] **Step 3: Implementar.**
- [ ] **Step 4: Correr as três verificações e ver tudo a passar.**
- [ ] **Step 5: Commit `feat(funil): estado do diagnóstico e eventos por etapa`.**

### Task 5: Textos novos no admin

**Files:**
- Modify:
  - `lib/storage.ts` (`FUNNEL_CONTENT_DEFAULTS`)
  - `app/admin/(dashboard)/funil/page.tsx`
- Test: `tests/storage/funnel-content-defaults.test.ts`

**Interfaces:**
- Produces: novos `pageType`. São novos de propósito, para que os textos antigos guardados na base de dados não passem para o funil novo.
  - `gancho`: `badge_text`, `headline` ("Ganhas dinheiro todos os meses… e no fim não sobra nada?"), `subtitle`, `cta_text` ("▶ Ouvir a mensagem"), `cta_hint` ("3 min · com som"), `trust_badge_1`, `trust_badge_2`.
  - `mensagem`: `headline`, `cta_text` ("Descobrir a minha fuga de dinheiro →"), `cta_second` ("120"), `video_720` ("/vsl/vsl-720.mp4"), `video_480` ("/vsl/vsl-480.mp4"), `poster` ("/vsl/poster.jpg").
  - `contacto`: `step_label` ("Diagnóstico pronto ✓"), `headline` ("Para onde enviamos o teu resultado?"), `subtitle`, `cta_text` ("Ver o meu resultado"), `privacy_text` ("Sem spam. Só o teu diagnóstico.").
  - `resultado_v2`:
    - `eyebrow` ("a tua fuga principal é");
    - `offer_headline` (a promessa aprovada, texto exato);
    - `offer_subheading`;
    - `bullet_1` a `bullet_6` (as 3 partes do método, mais acesso imediato, grupo VIP e garantia de 7 dias);
    - `guarantee_text`, `cta_text` ("Quero fechar a minha fuga →"), `closing_text`.
  - `produto`: `main_name` ("Riqueza Oculta: o método"), `bump_title` ("+999 Kz · 1M em Uma Semana"), `bump_subtitle` ("Acelera: lança uma renda extra em 7 dias."), `benefit_1` ("Acesso imediato ao método Riqueza Oculta").
- O admin `/admin/funil` ganha 5 separadores (Gancho, Mensagem, Contacto, Resultado e oferta, Produto), com os campos acima. Os separadores antigos saem na Task 12.

- [ ] **Step 1: Teste que falha.**
  - Com `db` simulado a `null`, `getFunnelContentMap("gancho").cta_text === "▶ Ouvir a mensagem"`.
  - `getFunnelContentMap("resultado_v2").offer_headline` é igual à promessa exata.
  - `Number(getFunnelContentMap("mensagem").cta_second) === 120`.
  - Nenhum valor de `gancho`, `resultado_v2` ou `produto` contém "1M em Uma Semana" como produto principal. O bump pode mencioná-lo.
- [ ] **Step 2: Correr e ver a falha.**
- [ ] **Step 3: Implementar os valores por defeito e os separadores do admin.**
- [ ] **Step 4: Correr as três verificações e ver tudo a passar.**
- [ ] **Step 5: Commit `feat(admin): textos do funil novo editáveis`.**

### Task 6: Gancho (`/`)

**Files:**
- Modify:
  - `app/page.tsx` (lê `getFunnelContentMap("gancho")` e mantém `revalidate = 300`)
  - `app/landing-client.tsx`
- Test: nenhum teste unitário novo. Verifica-se com o build e no browser (Step 3).

**Interfaces:**
- Consumes: `trackFunnel("hook_view")` (Task 4) e os campos de `gancho` (Task 5).

- [ ] **Step 1: Reescrever o `LandingClient`.**
  - Mesma estrutura de hoje: selo com o ponto a pulsar, h1, subtítulo, um botão e dois selos de confiança.
  - O botão leva a `/mensagem` e mostra `cta_hint` por baixo.
  - Retirar o A/B `entrada_copy` e o `trackCustomEvent("ViewLandingPage")`.
  - Chamar `trackFunnel("hook_view")` ao montar.
  - Acabamento de design: h1 com `text-balance`, mais espaço vertical, um brilho radial verde suave atrás do título (só CSS), botão com pelo menos 56 px de altura e foco visível.
- [ ] **Step 2: Build e lint passam.**
- [ ] **Step 3: Verificar no browser, a 375×812, com `npm run dev` e o browser embutido.**
  - Sem scroll horizontal.
  - Botão visível sem scroll.
  - O clique leva a `/mensagem`.
  - Um `POST /api/funnel-event` com `hook_view` aparece no separador de rede.
- [ ] **Step 4: Commit `feat(funil): gancho na página inicial`.**

### Task 7: Vídeo provisório

**Files:**
- Create:
  - `public/vsl/vsl-720.mp4`
  - `public/vsl/vsl-480.mp4`
  - `public/vsl/poster.jpg`
  - `scripts/make-placeholder-vsl.sh`

- [ ] **Step 1: Escrever `scripts/make-placeholder-vsl.sh`.**
  - Usa `ffmpeg`, que existe em `/opt/homebrew/bin/ffmpeg`.
  - Gera 30 s em 9:16 com fundo `#030806` e o texto `drawtext` "Mensagem em produção" em `#ebfff3`, mais a promessa em `#20e67e`, com fonte Space Grotesk de `node_modules/@fontsource/space-grotesk`.
  - Sai em 720×1280 e 480×854, H.264 `-crf 30`, `+faststart`, com uma faixa de áudio silenciosa (`anullsrc`).
  - O poster é o frame 1, em JPG.
- [ ] **Step 2: Correr o script e confirmar os tamanhos:** `du -k public/vsl/*` mostra cada MP4 com 2048 KB ou menos.
- [ ] **Step 3: Commit `chore(vsl): vídeo provisório com a identidade do site`.**

### Task 8: Ecrã da mensagem (`/mensagem`)

**Files:**
- Create:
  - `app/mensagem/page.tsx` (servidor; lê `getFunnelContentMap("mensagem")`)
  - `app/mensagem/client.tsx`
  - `lib/vsl.ts`
- Test: `tests/funnel/vsl.test.ts`

**Interfaces:**
- Produces, em `lib/vsl.ts`:
  - `pickVideoSource(conn: { effectiveType?: string; saveData?: boolean } | undefined, sources: { hd: string; sd: string }): string`. Devolve `sd` quando `saveData` é verdadeiro ou `effectiveType` é `slow-2g`, `2g` ou `3g`, e `hd` nos restantes casos, incluindo `undefined`.
  - `progressMilestones(current: number, duration: number, alreadySent: Set<string>): ("vsl_25"|"vsl_50"|"vsl_75"|"vsl_complete")[]`. Devolve os marcos atingidos e ainda não enviados. Com `duration` 0 ou `NaN` devolve `[]`.
  - `shouldShowCta(current: number, ctaSecond: number, stalledMs: number): boolean`. Devolve `true` se `current >= ctaSecond` ou `stalledMs >= 8000`.
- Consumes: `trackFunnel` (Task 4).

- [ ] **Step 1: Testes que falham** para as três funções, com os casos da Review Focus 4:
  - `pickVideoSource({effectiveType:"3g"}, s) === s.sd`;
  - `pickVideoSource(undefined, s) === s.hd`;
  - `progressMilestones(61, 120, new Set())` dá `["vsl_25","vsl_50"]`;
  - com `vsl_25` já enviado, dá só `["vsl_50"]`;
  - `shouldShowCta(10, 120, 8000) === true`.
- [ ] **Step 2: Correr `npx vitest run tests/funnel/vsl.test.ts` e ver as falhas.**
- [ ] **Step 3: Implementar `lib/vsl.ts`.**
- [ ] **Step 4: Implementar o cliente.**
  - `<video playsInline preload="metadata" poster>`, com a fonte escolhida por `pickVideoSource(navigator.connection)`.
  - Mostra um botão de play grande até ao primeiro toque, e o primeiro play dispara `vsl_play`.
  - `timeupdate` envia os marcos.
  - Se a 720p não chegar a `canplay` em 6 s, troca para a 480p.
  - `stalledMs` conta o tempo em erro, `stalled` ou `waiting`.
  - Quando `shouldShowCta` for verdadeiro, mostra o botão fixo em baixo (`fixed inset-x-0 bottom-0`, com `safe-area-inset-bottom`), a pulsar com a animação `glow-pulse`, que já existe. Sem pulso com `prefers-reduced-motion`.
  - O clique envia `vsl_cta_click` e leva a `/diagnostico`.
- [ ] **Step 5: Correr as três verificações e ver tudo a passar.**
- [ ] **Step 6: Verificar no browser, a 375×812.**
  - O vídeo toca.
  - Com `cta_second` posto a 3 no admin local ou por query de teste, o botão aparece.
  - Os eventos `vsl_*` aparecem na rede.
- [ ] **Step 7: Commit `feat(funil): ecrã da mensagem com vídeo e botão no tempo certo`.**

### Task 9: Diagnóstico e contacto

**Files:**
- Create:
  - `app/diagnostico/page.tsx`
  - `app/diagnostico/contacto/page.tsx` (servidor; lê `contacto`)
  - `app/diagnostico/contacto/client.tsx`
- Modify: `app/api/quiz-submissions/route.ts` (validação zod)
- Test: `tests/api/quiz-submissions-route.test.ts`

**Interfaces:**
- Consumes:
  - do store: `answerDiag`, `finalizeDiagnostico` e `diagnostico` (Task 4);
  - `PERGUNTAS` e `getFuga` (Task 3);
  - `trackFunnel` (Task 4).
- Produces, `/api/quiz-submissions`:
  - Aceita `{ phone, answers: Record<string,string>, scores: Record<string,number>, profile: string(1..50), profileTitle?: string(..255) }`, validado com zod.
  - Responde 400 a um body inválido.
  - Grava como hoje: `insertQuizSubmission` e `updateLeadQuizProfile`. O `profile` passa a ser o id da fuga e o `scores` as percentagens.

- [ ] **Step 1: Teste que falha.**
  - Um body sem `profile` dá 400.
  - Um body válido chama `insertQuizSubmission` com `profile:"impulsivo"` e `scores` iguais às percentagens.
- [ ] **Step 2: Correr e ver a falha. Implementar a validação. Correr e ver passar.**
- [ ] **Step 3: Página `/diagnostico`.**
  - Mostra uma pergunta de cada vez, por ordem de `PERGUNTAS`, com "Pergunta N de 5" e a barra de progresso (`ProgressBar` existente).
  - Um toque grava a resposta e avança, mantendo o `key` por pergunta como hoje.
  - A primeira resposta envia `quiz_start` e a quinta `quiz_complete`. Depois chama `finalizeDiagnostico()` e leva a `/diagnostico/contacto`.
  - Ao montar, se `diagnostico` já existir, chama `resetDiagnostico()` para recomeçar.
- [ ] **Step 4: Página de contacto.**
  - Se não houver `diagnostico`, faz `router.replace("/")` (Review Focus 3).
  - Formulário com nome e WhatsApp, com o indicativo como em `app/simulador/inicio/client.tsx` (mover `COUNTRIES` para `lib/countries.ts` e reutilizar) e validação `isValidPhone`.
  - Ao submeter, `eventId = "lead_" + crypto.randomUUID()`:
    - `POST /api/leads` com `{name, phone, source:"diagnostico", journey, eventId}`;
    - `trackEvent("Lead", { content_name: productNames(CURRENT_CATALOG).main }, { eventID: eventId })`;
    - `trackFunnel("lead_submit")`;
    - `POST /api/quiz-submissions` com a fuga e as percentagens;
    - por fim leva a `/resultado`.
  - As falhas de rede não bloqueiam o avanço, como hoje.
- [ ] **Step 5: Correr as três verificações e ver tudo a passar.**
- [ ] **Step 6: Verificar no browser.** O percurso completo das 5 perguntas, mais o contacto, chega a `/resultado`. Abrir `/diagnostico/contacto` num separador limpo leva a `/`.
- [ ] **Step 7: Commit `feat(funil): diagnóstico de 5 perguntas e contacto`.**

### Task 10: Resultado com oferta (`/resultado`)

**Files:**
- Create:
  - `app/resultado/page.tsx` (servidor; lê `resultado_v2`, `getSettings()` e `getSocialProofEnabled()`, como `app/oferta/page.tsx`)
  - `app/resultado/client.tsx`
- Test: verificação no browser e build. A lógica de decisão já está testada nas Tasks 3 e 4.

**Interfaces:**
- Consumes:
  - `diagnostico` e `name` do store;
  - `getFuga` e `FUGAS`;
  - `trackFunnel("result_view" | "offer_click")`;
  - os componentes existentes `SocialProofBar`, `GlassCard` e `PrimaryButton`;
  - `ChatWidget`, a Sofia, que já está montada no resultado de hoje (reutilizar da mesma forma).

- [ ] **Step 1: Implementar o cliente.**
  - Sem `diagnostico`, faz `router.replace("/")`.
  - Mostra "{nome}, {eyebrow}" e o nome da fuga principal.
  - Mostra as barras das fugas por ordem decrescente de percentagem.
  - Mostra a `descricao` da fuga e o `parteMetodoTexto`.
  - Depois mostra a oferta:
    - `offer_headline`;
    - os 6 bullets;
    - o preço `priceOriginal` riscado e o `pricePromo` em destaque;
    - a garantia;
    - a barra de prova social, se estiver ligada;
    - o botão `cta_text`, que envia `offer_click` e leva a `/checkout/pagamento?product=ebook`.
  - Envia `result_view` ao montar.
  - Retirar a página de oferta separada não faz parte desta tarefa: os redirects ficam para a Task 12.
- [ ] **Step 2: Correr as três verificações e ver tudo a passar.**
- [ ] **Step 3: Verificar no browser.**
  - 375×812: o primeiro ecrã mostra a fuga, sem scroll.
  - O botão leva ao checkout com o nome e o WhatsApp preenchidos (já vêm do store).
- [ ] **Step 4: Commit `feat(funil): resultado com a fuga e a oferta na mesma página`.**

### Task 11: Checkout e acesso com o catálogo v2

**Files:**
- Modify:
  - `app/checkout/pagamento/page.tsx` (lê também `getFunnelContentMap("produto")` e passa-o ao cliente)
  - `app/checkout/pagamento/client.tsx`, nos pontos assinalados por `grep -n "1M\|Riqueza\|ebookCover\|riquezaCover\|content_name" app/checkout/pagamento/client.tsx`: as linhas de hoje 269, 370, 427, 487, 564, 579, 586, 687, 692, 723–740 e 1147
  - `app/acesso/page.tsx` (linha de hoje 92 e a lista de entregáveis)
  - `components/checkout/modal-pay.tsx`, se tiver texto do produto
- Test: `tests/payment/checkout-copy.test.ts`

**Interfaces:**
- Consumes: `productNames` e `CURRENT_CATALOG` (Task 1), e os campos de `produto` (Task 5).
- Produces, em `lib/catalog.ts`:
  - `checkoutCopy(catalog: Catalog, produto: Record<string,string>): { mainName: string; bumpTitle: string; bumpSubtitle: string; benefit1: string; mainCover: "riqueza" | "guia1m"; bumpCover: "riqueza" | "guia1m" }`
  - Em v2 usa `produto.*` com as capas trocadas (principal `riqueza`, bump `guia1m`). Em v1 devolve os textos de hoje.

- [ ] **Step 1: Teste que falha.**
  - `checkoutCopy("v2", defaults).mainName === "Riqueza Oculta: o método"`, com `mainCover === "riqueza"` e `bumpCover === "guia1m"`.
  - `checkoutCopy("v1", {}).mainName === "Guia 1M em Uma Semana"`.
- [ ] **Step 2: Correr e ver a falha. Implementar `checkoutCopy`. Correr e ver passar.**
- [ ] **Step 3: Ligar o cliente do checkout a `checkoutCopy(CURRENT_CATALOG, produto)`.**
  - Os `content_name` do pixel passam a `mainName`.
  - As capas trocam.
  - O link "voltar ao resultado" passa a `/resultado`.
  - A mensagem de referência por WhatsApp passa a "*Referência Riqueza Oculta*".
  - O fluxo do relatório do quiz (`product=quiz`) fica intacto, com os textos de hoje.
  - Os campos `benefit_1`, `order_bump_title` e `order_bump_subtitle` do `payment` deixam de ser lidos para o produto e são substituídos pelos de `produto` (Review Focus 5).
- [ ] **Step 4: Ligar o `/acesso`.**
  - Os títulos vêm de `getDeliverables` (Task 1).
  - O link de 92 passa a `/resultado`.
  - Os títulos de boas-vindas usam `productNames` do catálogo do checkout.
- [ ] **Step 5: Correr as três verificações e ver tudo a passar.**
- [ ] **Step 6: Verificar no browser,** com `paymentFlow` legacy e modal no ambiente local, sem cobrança real: o checkout mostra "Riqueza Oculta: o método" a 2.499 Kz e o bump "1M em Uma Semana" a +999 Kz.
- [ ] **Step 7: Commit `feat(checkout): Riqueza Oculta como principal e 1M como bump`.**

### Task 12: Rotas antigas, links e limpeza

**Files:**
- Modify:
  - `next.config.mjs` (`async redirects()`)
  - `app/afiliados/[token]/page.tsx:46`
  - `app/afiliados/registar/page.tsx:36` e `:85`
  - `app/api/admin/recover/route.ts:33`
  - `components/JourneyTracker.tsx` (etiquetas das rotas novas)
  - `components/funnel/offer-panel.tsx`, se ainda for usado, senão apagar
  - `app/api/chat/route.ts:31` (a Sofia passa a vender o "Riqueza Oculta: o método", com o "1M" como complemento)
  - `app/layout.tsx:19` (`siteName: "Riqueza Oculta"`)
  - `lib/store/funnel-store.ts` (retirar `quizOrder`, `answers`, `result`, `initQuiz`, `answerQuestion` e `finalizeResult`)
  - `app/admin/(dashboard)/funil/page.tsx` (retirar os separadores `landing`, `simulador`, `oferta` e `resultado`)
- Delete:
  - `app/simulador/` (inicio, quiz, resultado)
  - `app/oferta/`
  - `app/checkout/contato/`
  - `lib/quiz/`, se mais nada o importar (`grep -rn "lib/quiz" app lib components`)
  - `lib/ab-copy.ts` e `lib/use-ab.ts`, se ficarem sem uso
- Test: `tests/routing/redirects.test.ts`

**Interfaces:**
- Produces, `redirects()` com `permanent: false` (o Next.js mantém a query string sozinho):
  - `/simulador/inicio` → `/`
  - `/simulador/quiz` → `/diagnostico`
  - `/simulador/resultado` → `/resultado`
  - `/oferta` → `/resultado`
  - `/checkout/contato` → `/diagnostico/contacto`
- `/resultado` e `/diagnostico/contacto` já mandam para `/` quando não há diagnóstico (Tasks 9 e 10).

- [ ] **Step 1: Teste que falha.**
  - Importa `next.config.mjs` e chama `redirects()`.
  - Cada `source` da lista dá o `destination` indicado, com `permanent === false`.
  - Nenhuma regra tem `has` ou `missing` que deixe cair a query.
- [ ] **Step 2: Correr e ver a falha. Implementar os redirects. Correr e ver passar.**
- [ ] **Step 3: Atualizar os links internos e o prompt da Sofia. Apagar as páginas e o código sem uso.**
  - `grep -rn "simulador/\|\"/oferta\"\|checkout/contato\|1M em Uma Semana: o guia" app components lib` não devolve nada fora de testes, de `next.config.mjs` e do catálogo v1.
- [ ] **Step 4: Correr as três verificações e o build, e ver tudo a passar.**
- [ ] **Step 5: Verificar no browser.**
  - `/simulador/inicio?ref=ABC&utm_source=fb` chega a `/?ref=ABC&utm_source=fb`.
  - Depois, em DevTools → Application, o store `ro-v2-funnel` tem `affiliateToken: "ABC"` (Review Focus 2).
- [ ] **Step 6: Commit `refactor(funil): rotas antigas redirecionam e o funil antigo sai`.**

### Task 13: Conversão por etapa no admin

**Files:**
- Modify: `lib/storage.ts`
- Create:
  - `app/api/admin/funnel-steps/route.ts`
  - o componente do cartão `components/admin/funnel-steps-card.tsx`, montado em `app/admin/(dashboard)/funil/page.tsx`
- Test:
  - `tests/storage/funnel-steps.test.ts`
  - `tests/api/funnel-steps-route.test.ts`

**Interfaces:**
- Produces:
  - `FUNNEL_STEPS = ["hook_view","vsl_play","vsl_50","vsl_cta_click","quiz_start","quiz_complete","lead_submit","result_view","offer_click"] as const`
  - `getFunnelStepCounts(days: 7 | 30): Promise<{ event: string; visitors: number }[]>`
    - Conta `visitorId` distintos (`meta->>'visitorId'`) por evento desde `now - days`, pela ordem de `FUNNEL_STEPS`.
    - Um evento sem linhas aparece com 0.
    - Com `db` a `null`, usa o ficheiro de fallback como `getPaymentFunnelStats`.
    - Em erro devolve `[]`, como a correção M3.
  - `GET /api/admin/funnel-steps?days=7|30`, protegido por `requireAdmin` como `payment-funnel`. `days` inválido dá 400.
  - O cartão mostra cada etapa com o número de visitantes e a percentagem face à etapa anterior, com um seletor de 7 ou 30 dias.

- [ ] **Step 1: Testes que falham.**
  - Storage, com fallback em ficheiro e o padrão de `tests/storage/payment-stats.test.ts`:
    - 3 visitantes em `hook_view` e 1 em `vsl_play`, com um `hook_view` repetido do mesmo visitante, dão `hook_view: 3` e `vsl_play: 1`;
    - um evento de há 10 dias não conta em `days=7`.
  - Rota: sem sessão de admin dá 401, e `days=5` dá 400.
- [ ] **Step 2: Correr e ver as falhas.**
- [ ] **Step 3: Implementar.**
- [ ] **Step 4: Correr as três verificações e ver tudo a passar.**
- [ ] **Step 5: Commit `feat(admin): conversão do funil por etapa`.**

---

## Depois deste plano (fora de âmbito, por ordem)

1. Projeto dos entregáveis: o método escrito e os PDFs novos. Substituem `data/Riqueza_Oculta.pdf` e os textos provisórios das fugas e das perguntas.
2. Guião, voz ElevenLabs aprovada pelo Kiúma e render HyperFrames do vídeo final, que substitui `public/vsl/*`.
3. Teste real de pagamento (`docs/PAGAMENTOS-PENDENTES.md`) e só depois o merge para `main`, com a confirmação do Kiúma.
