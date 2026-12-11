# Pagamento com modal PayKB + recuperação de checkouts — Design

**Data:** 2026-12-11 · **Estado:** aprovado em conversa, à espera de aprovação do documento
**Projecto:** Riqueza Oculta V2 (Next.js 15, Vercel projeto `v2`, Neon/Drizzle)
**Sequência:** este é o projecto 1 de 3. Depois vêm (2) o produto novo "Riqueza Oculta" refeito e (3) o funil com VSL. Ambos ficam fora deste documento.

---

## 1. Porquê

Dados de produção (BD, leitura em 2026-12-11), pessoas únicas por telefone:

| Março 2026 | Pessoas | Passagem |
|---|---|---|
| Deixaram nome + WhatsApp | 1.189 | |
| Concluíram o quiz | 627 | 53% |
| Tentaram pagar (referência/Express gerado) | ~255 | ~40% dos que fizeram o quiz |
| Pagaram | 5 | **~2% dos que tentaram** |

- Total histórico: 19 pagamentos (~37.500 Kz).
- 17 dos 19 pagamentos aconteceram **entre 0 e 2 minutos** depois de gerar a cobrança. Só 2 referências foram pagas mais tarde (~18 h).
- Falhas: 143 referências expiradas, 39 Express recusados ou com tempo esgotado, 129 pendentes para sempre. Em Março, o Express teve 142 tentativas e 4 pagas.
- A recuperação nunca funcionou: zero registos em `communication_logs` até Junho. Em Junho, o OpenWA falhou 33 de 48 envios. Os lembretes à 1 h e às 6 h chegam tarde, porque quem paga paga nos primeiros minutos.

**Conclusão:** a intenção de compra existe. O dinheiro perde-se entre o "quero" e o "paguei". Arranjar isto vale mais do que qualquer mudança de copy.

## 2. Objectivos, não-objectivos, anti-objectivos

**Objectivos**
- Substituir o pagamento feito por nós (escolha de método, número Express, ecrã de referência) pelo **modal oficial PayKB/WiPay** (`checkout_type: "modal"`).
- Apanhar quem hesita **no momento**, com um ecrã de resgate na própria página.
- Recuperar quem saiu, com **WhatsApp via Baileys** aos 10 min e às 2 h, com um link que reabre o checkout já preenchido.
- Preparar um alerta humano (Pushcut) opcional, desligado por defeito.
- Calcular todo o preço **no servidor**.
- Medir o funil de pagamento passo a passo.

**Não-objectivos**
- Produto novo, preços novos, VSL, quiz novo (projectos 2 e 3).
- Trocar de gateway.
- Hospedar ou configurar o servidor Baileys: o Kiúma configura-o. Este projecto só define o contrato HTTP e fica pronto a ligar.
- SMS (BulkGate): fica desligada por custo. O código pode ficar, sem uso.

**Anti-objectivos** (falha, mesmo que funcione tecnicamente)
- Uma venda contada duas vezes, ou entrega/Purchase CAPI disparados duas vezes.
- Uma venda confirmada sem o dinheiro ter entrado (ex.: confiar só no browser).
- Mensagens automáticas que levem ao banimento do número principal do negócio.
- Ficar sem forma de voltar atrás se o modal falhar em produção.
- Promessas de ganhos no texto do resgate ou do WhatsApp (regra Meta-safe do projecto).

## 3. Restrições

- **API PayKB v1** (docs v4.2): `POST https://pay.kbagency.me/api/v1/charge` com Bearer `sk_live_…`, `checkout_type: "modal"`. A resposta traz `modal_url` / `iframe_url` (host `https://pay.wiza.ao`) e `check_status_url`.
- **Estado:** `GET /api/v1/status/{reference}` (polling a cada 2,5 s). Estados `pending` / `paid` (`paid: true`) / `failed`. A doc também menciona `completed` e `expired`.
- **Webhook:** só `payment.success` está documentado. Corpo `{ event, timestamp, data: { reference, amount, currency, status, method, attempt } }`. Assinatura HMAC-SHA256 hex do corpo cru, no header `X-KB-Signature` ou `X-PayKB-Signature`, com ou sem prefixo `sha256=`. Responder 200.
- **A doc não indica:** eventos `postMessage` do modal, evento de falha no webhook, prazo das referências, modo de teste/sandbox, whitelist de IP, se `amount` vai em kwanzas inteiros.
- **Região:** as rotas actuais estão fixadas em `cpt1` por causa da whitelist de IP da API Ultra. Mantém-se `cpt1` nas rotas que chamam a PayKB até se provar que a v1 não precisa.
- **Agendamento:** Vercel Hobby só tem cron diário. O agendador real é o cron-job.org e passa a correr **de 5 em 5 minutos**.
- **Segredos:** a chave actual da API Ultra (`KB_AGENCY_API_KEY`) **não é** uma `sk_live_` (verificado só pelo prefixo). Por isso, a v1 usa env vars **novas e separadas**: `PAYKB_SECRET_KEY` (`sk_live_…`) e `PAYKB_WEBHOOK_SECRET` (`whsec_…`). As do Ultra ficam intactas durante as 4 semanas de recuo. O webhook aceita uma assinatura válida com qualquer dos dois secrets. Segredos vivem só na Vercel e no `.env.local`, nunca em ficheiros versionados. O Kiúma vai rodar as chaves partilhadas na conversa. Só deve revogar a chave Ultra depois de o fluxo legado ser removido.
- **Ambientes:** a Preview partilha a base de dados (`DATABASE_URL` em Production + Preview), mas as chaves KB só existem em Production. Consequência: não há pagamentos reais na Preview, e o `settings.paymentFlow` é partilhado entre os dois ambientes.
- **Não há modo de teste:** a validação final é um pagamento real de valor mínimo feito pelo Kiúma.

## 4. Abordagens consideradas

| Abordagem | Trocas | Decisão |
|---|---|---|
| **A. Arranjar o pagamento no momento** (modal oficial, ecrã de resgate, lembretes rápidos) | Sem custo de pessoas. Não trata dúvidas profundas. | **Escolhida** |
| **B. Fecho humano rápido** (alerta + WhatsApp com pessoa) | Muito eficaz, mas precisa de alguém disponível às 13–14 h e 20–22 h. Ainda não há essa pessoa. | **Preparado, desligado** (interruptor) |
| **C. Trocar/acrescentar gateway** | Integração nova e custos. Não está provado que o problema seja o gateway. | Rejeitada por agora |
| Canal de recuperação: SMS (BulkGate) vs **Baileys** vs WhatsApp Cloud API | SMS custa por mensagem. Cloud API exige configuração na Meta. Baileys é barato mas não oficial (risco de banimento e quedas). | **Baileys**, atrás de uma interface trocável |

Decidido pelo Kiúma: modal oficial (nada de campos de telefone ou método no nosso checkout), A + B, recuperação por Baileys em vez de SMS.

## 5. Desenho

### 5.1 Checkout (`/checkout/pagamento`)

```
┌─────────────────────────────┐
│  Resumo do produto + preço   │
│  [x] Order bump              │
│  Total: X Kz                 │
│  [ Pagar com Multicaixa  ]   │ → abre o modal oficial (iframe sobre a página)
│  🔒 Garantia 7 dias          │
└─────────────────────────────┘
```

- **Sai:** escolha Express/Referência, campo de número Express, ecrã de referência, contagem do push Express.
- **Fica:** resumo do produto, order bump, garantia, testemunhos, chat Sofia, FAQ, captura de nome/WhatsApp **se ainda não existir na sessão** (o contacto é necessário para a recuperação; não é o campo do Express).
- O botão chama `POST /api/payment/charge` (nova rota) com `{ product, orderBump: boolean, name, phone, ab, fbp, fbc, affiliateToken }`.
- **O servidor calcula o valor** a partir de `getSettings()`: `pricePromo` / `priceQuiz` + `priceOrderBump` se `orderBump === true`. Nenhum valor de preço vindo do browser é aceite. Isto corrige a falha actual, em que `orderBump` aceita até 5.000 Kz enviado pelo cliente.
- O servidor grava o checkout (`status: pending`, `entity: "modal"`, `providerPayload: { product, orderBump, flow: "modal", charge response }`) e devolve `{ reference, modalUrl }`.
- O modal abre em `<dialog>`/overlay com `<iframe src={modalUrl} allow="payment">`. O sandbox segue a doc PayKB. `frame-src` no CSP: `https://pay.wiza.ao https://pay.kbagency.me`.
- Enquanto o modal está aberto: polling a `GET /api/payment/status/{reference}` a cada 2,5 s (a rota existente, adaptada para a v1).

### 5.2 Confirmação (fonte da verdade)

- **Pago:** quando o webhook `payment.success` válido **ou** o estado v1 `paid` chegar, `markCheckoutPaid` (transição atómica `pending → paid`, já existe) dispara **uma vez** os efeitos: afiliado, Purchase CAPI, mensagem de confirmação e entrega.
- **Valor:** se `data.amount` do webhook não bater com `checkouts.amount`, o checkout fica `failed` com `reason: "amount_mismatch"` e não há entrega (regra da doc).
- **Webhook:** reutiliza `verifyWebhookSignature`, aceitando os headers `X-KB-Signature` e `X-PayKB-Signature` e o prefixo `sha256=` opcional. Sem assinatura válida, só confirma depois de verificar o estado na API (comportamento actual).
- **Browser:** quando o polling vê `paid`, fecha o modal e vai para `/acesso`. O browser nunca marca nada como pago sozinho.
- **Estados desconhecidos** (`completed`, `expired`, outros): `completed` = pago, `expired` = falhado. Qualquer outro é registado e tratado como pendente.

### 5.3 Ecrã de resgate (na página)

Aparece quando o modal é fechado (botão fechar do nosso overlay ou Esc) e o estado não é `paid`:

```
┌─────────────────────────────┐
│ Tiveste algum problema?      │
│ • Express: abre a app        │
│   Multicaixa Express e aceita│
│ • Referência: paga no ATM ou │
│   na app do teu banco        │
│ 🛡 Garantia 7 dias           │
│ [ Tentar outra vez ]         │ → reabre o modal (nova cobrança se a anterior falhou)
│ Falar com a Sofia            │
└─────────────────────────────┘
```

- O polling continua uns minutos depois de fechar o modal, porque uma referência pode ser paga fora do modal. Se ficar `paid`, segue para `/acesso`.
- "Tentar outra vez" reutiliza a mesma `reference` se o checkout ainda está `pending`. Se não, cria um novo checkout.

### 5.4 Recuperação por WhatsApp (Baileys)

- **Interface:** `lib/messaging/recovery-channel.ts` com `sendRecovery({ phone, name, text, reference }) → { ok, error? }` e `health() → { connected }`. Implementação `baileys` por HTTP para o serviço do Kiúma (`BAILEYS_API_URL`, `BAILEYS_API_KEY`, com timeout de 8 s). Sem env configurado, devolve `{ ok: false, error: "not_configured" }` sem rebentar.
- **Contrato HTTP proposto ao serviço Baileys:** o serviço **gere a fila e o ritmo** (intervalo aleatório de 20–60 s entre envios). A função da Vercel tem um limite de 30 s, por isso não pode esperar pelos envios.
  `POST {BAILEYS_API_URL}/send` com `{ to: "2449XXXXXXXX", text, dedupeKey }` e header `Authorization: Bearer <key>`, que devolve `202 { queued: true, id }`. O serviço ignora um `dedupeKey` repetido.
  `GET {BAILEYS_API_URL}/health` devolve `{ connected: boolean, queueLength: number }`.
  Do nosso lado, "enviado" significa **aceite na fila**: `communication_logs.status = "queued"` e `providerPayload.recovery.m10/h2` ficam marcados nesse momento. O `dedupeKey` (`{reference}:m10`) impede repetições, mesmo que o cron corra duas vezes.
- **Escolha de canal:** `recovery-channel` usa o Baileys se `BAILEYS_API_URL` estiver configurado. Se não estiver, usa o OpenWA actual. A **confirmação de compra** (link `/acesso`) passa a usar a mesma interface. Assim, melhora sozinha quando o Baileys entrar, e até lá nada fica sem mensagem.
- **Mensagens antigas removidas:** os lembretes de referência à 1 h e às 6 h (OpenWA + SMS) e o "carrinho abandonado" do Express saem do cron. Todas as tentativas, incluindo as do fluxo legado, passam a receber só a nova sequência de 10 min + 2 h. Um cliente nunca recebe mensagens de dois sistemas.
- **Quando:** o cron (de 5 em 5 min) procura checkouts `pending` ou `failed` sem compra posterior do mesmo telefone:
  - **10 min** (janela 10–20 min, por causa da cadência de 5 min): mensagem 1.
  - **2 h** (janela 120–135 min): mensagem 2.
  - No máximo **2 mensagens por telefone a cada 7 dias**, mesmo com várias tentativas.
  - Não envia se o telefone já tiver um checkout `paid`.
  - Não envia entre 23h00 e 07h00 (hora de Luanda): adia para as 07h00 com a mesma ordem.
- **Texto:** curto, pessoal, com o nome. Inclui o link de retoma, uma linha de ajuda e uma saída ("responde SAIR e não voltamos a escrever"). Sem promessas de ganhos. As mensagens variam entre 2–3 versões para não serem iguais.
- **Anti-banimento:** número dedicado (decisão do Kiúma no serviço Baileys), intervalo aleatório de 20–60 s entre envios no mesmo ciclo do cron, máximo de 30 envios por ciclo.
- **Registo:** cada tentativa grava em `communication_logs` (`channel: "whatsapp"`, `type: "recovery_10m" | "recovery_2h"`, `status`, `failure_reason`). Os envios bem-sucedidos marcam `providerPayload.recovery = { m10?: iso, h2?: iso }` para não repetir.
- **Saúde:** o cron chama `health()`. Se `connected === false`, envia um alerta Pushcut ao Kiúma, no máximo 1 por hora.
- **SAIR:** o tratamento automático das respostas fica fora deste projecto, porque exige que o serviço Baileys reencaminhe as mensagens recebidas. Fica feito já: uma tabela `messaging_optouts (phone, reason, created_at)` e um botão **"Bloquear número"** no admin, na ficha do lead. O cron e a confirmação nunca escrevem para um número bloqueado. O Kiúma bloqueia à mão quem responder SAIR.
- **Limites fiáveis:** o limite de 2 mensagens a cada 7 dias, o de uma por checkout e o alerta "1 por hora" contam-se a partir da base de dados (`communication_logs` / `funnel_events`), nunca da memória. O rate-limit em memória não serve entre execuções serverless.

### 5.5 Link de retoma

- `/checkout/retomar/{token}`. O token é um JWT assinado com `JWT_SECRET` (`{ ref, exp: 7 dias }`, curto o suficiente para caber numa mensagem).
- Abre `/checkout/pagamento` com o produto, o order bump, o nome e o telefone já preenchidos a partir do checkout original. **O preço é recalculado no servidor.** Um toque em "Pagar com Multicaixa" cria um checkout novo e abre o modal.
- Token inválido ou expirado: leva ao checkout normal, sem erro.

### 5.6 Alerta humano (opcional)

- Setting `humanCloseEnabled` (boolean, por defeito `false`) no admin, em Definições.
- Quando está ligado: um Pushcut (`PUSHCUT_URL`) quando o ecrã de resgate aparece ou quando um checkout fica 3 min `pending`. Leva o nome, o telefone, o produto e o valor, no máximo 1 por checkout.

### 5.7 Interruptor para voltar atrás

- Setting `paymentFlow`: `"modal"` (novo) | `"legacy"` (actual). Controla qual UI o checkout mostra e qual rota de cobrança se usa.
- O fluxo legado (`/api/payment/session`, `/api/payment/express`) fica intacto durante 4 semanas depois do lançamento. Depois remove-se noutra tarefa.

### 5.8 Medição

Eventos gravados numa tabela nova `funnel_events (id, reference, phone, event, meta jsonb, created_at)` (e também no pixel quando fizer sentido), por passo: `checkout_view`, `pay_click`, `modal_open`, `modal_close_unpaid`, `rescue_retry_click`, `paid`, `recovery_sent_10m/2h`, `recovery_link_open`, `recovery_paid`. O admin passa a mostrar a taxa **tentou → pagou** por semana e quantas vendas vieram da recuperação.

### 5.9 Validação antes de reabrir tráfego

1. Testes automáticos: cálculo de preço no servidor (o order bump não é aceite do cliente), verificação de assinatura com os dois headers e o prefixo, idempotência de `markCheckoutPaid` (webhook + polling em simultâneo dão uma só entrega), janelas e limites da recuperação, horas de silêncio, token de retoma.
2. Pré-visualização na Vercel só para ver a interface. Não abre um modal real, porque as chaves KB existem só em Production.
3. Deploy em produção com `paymentFlow = "legacy"`. Ninguém vê o novo fluxo, excepto quem tiver o **override de admin**: um cookie que só se define com sessão de admin válida (`/admin` → "Testar pagamento novo"). O checkout lê primeiro o cookie e só depois o setting.
4. **Pagamento real mínimo feito pelo Kiúma** no domínio de produção, com o override (Express e Referência). Confirmar: webhook recebido, polling, `/acesso`, entrega, Purchase CAPI uma só vez.
5. Só depois: `paymentFlow = "modal"` para todos.

## 6. O que fica para o construtor

- Detalhes visuais do overlay e do ecrã de resgate (seguir o design system "Dark Premium" existente, mobile-first).
- Se `amount` vai na v1 em kwanzas inteiros: confirmar com uma cobrança real na pré-visualização e registar a resposta.
- Se a v1 precisa de `cpt1`: manter `cpt1` por defeito. Só mudar se uma chamada de outra região funcionar.
- Nomes finais dos ficheiros e componentes, seguindo as convenções do repo.
- Adicionar um test runner (o repo não tem nenhum). Vitest é a opção natural.
- Guardar tanto a nossa `reference` como qualquer id devolvido pela PayKB. `paymentFlow` fica `legacy` por defeito. `amount_mismatch` é estado final.

### Decisões tomadas por mim depois da revisão (o Kiúma pode corrigir)

1. **O ritmo de envio fica no serviço Baileys** (fila + intervalo aleatório). O cron só põe mensagens na fila. Ver §5.4.
2. **O OpenWA sai da recuperação.** A confirmação de compra e a recuperação passam pela mesma interface: Baileys quando estiver configurado, OpenWA até lá. Os lembretes antigos de 1 h/6 h e o carrinho abandonado são removidos.
3. **A validação real é feita em produção, atrás de um override só para admin.** A Preview partilha a BD e não tem chaves KB.
4. **Env vars separadas para a v1** (`PAYKB_SECRET_KEY`, `PAYKB_WEBHOOK_SECRET`). As do Ultra ficam para o recuo.
5. **Lista de números bloqueados + botão no admin** para quem responder SAIR.
6. **Duas tabelas novas** (`funnel_events`, `messaging_optouts`), só aditivas. Nada é alterado ou apagado nas tabelas existentes. A migração em produção (Neon) corre na implementação, com confirmação do Kiúma nesse momento.

## 7. Pendências que dependem do Kiúma

- Configurar o serviço Baileys (VPS, número dedicado) e passar `BAILEYS_API_URL` / `BAILEYS_API_KEY`. Até lá, a recuperação fica pronta mas sem envios, e o ecrã de resgate funciona.
- Configurar o webhook no painel PayKB para `https://www.riquezaoculta.click/api/webhooks/kbagency`.
- Rodar a `sk_live` e o `whsec` partilhados na conversa e actualizar a Vercel.
- Mudar o cron-job.org para de 5 em 5 minutos.
- Fazer o pagamento real de validação.
