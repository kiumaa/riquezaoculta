# 🔍 GUIA DE DIAGNÓSTICO - PAGAMENTOS FALHADOS

## ⚠️ SINTOMAS COMUNS

- [ ] Pagamentos ficam em "pending" para sempre
- [ ] Webhook não actualiza status
- [ ] Clientes dizem que pagaram mas sistema não detecta
- [ ] Pagamentos Express falham
- [ ] Referências geradas mas não confirmam

---

## 🔎 CHECKLIST DE VERIFICAÇÃO

### 1. VARIÁVEIS DE AMBIENTE (Vercel)

Vai a `vercel.com` → Project → Settings → Environment Variables

```
✅ KB_AGENCY_API_KEY      = sk_live_... ou sk_test_...
✅ KB_API_EXPRESS_KEY     = sk_live_... ou sk_test_...
✅ KB_AGENCY_WEBHOOK_SECRET = whsec_...
✅ DATABASE_URL           = postgres://...
```

**Teste:** Corres tudo em maiúsculas/minúsculas correctas?

---

### 2. WEBHOOK CONFIGURADO NO KB AGENCY

No dashboard da KB Agency (pay.kbagency.me):

```
URL do Webhook: https://riquezaoculta.vercel.app/api/webhooks/kbagency
Método: POST
Eventos: payment.success, payment.failed
Secret: (mesmo que KB_AGENCY_WEBHOOK_SECRET)
```

**Teste:** Faz um pagamento de teste e verifica se o webhook foi chamado:
```bash
# Ver logs na Vercel
curl -s https://riquezaoculta.vercel.app/api/admin/checkouts
```

---

### 3. ENDPOINTS ACESSÍVEIS

Testa cada endpoint:

```bash
# Health check
curl https://riquezaoculta.vercel.app/api/health

# Criar sessão (deve retornar referência)
curl -X POST https://riquezaoculta.vercel.app/api/payment/session \
  -H "Content-Type: application/json" \
  -d '{"name":"Teste","phone":"244923456789","method":"reference"}'

# Verificar status
curl https://riquezaoculta.vercel.app/api/payment/status/REFERENCIA_AQUI
```

---

### 4. VERIFICAR PAGAMENTOS PENDENTES

```bash
# Lista os últimos 20 checkouts
curl https://riquezaoculta.vercel.app/api/admin/checkouts \
  -H "Authorization: Bearer TOKEN_ADMIN"

# Ou executa o script de diagnóstico:
node scripts/test_pendings.ts
```

---

## 💳 PAGAMENTO MODAL (PayKB v1)

### Variáveis de ambiente (só nomes; os valores vivem na Vercel, em Production)

```
PAYKB_SECRET_KEY        (chave secreta PayKB v1, Bearer)
PAYKB_WEBHOOK_SECRET    (secret de assinatura do webhook)
JWT_SECRET              (obrigatório em produção: cookie de posse e link de retoma)
BAILEYS_API_URL / BAILEYS_API_KEY   (recuperação; ver docs/baileys-contract.md)
```

`KB_AGENCY_API_KEY` e `KB_AGENCY_WEBHOOK_SECRET` (fluxo legado) ficam como estão.

### Webhook

- URL a registar no painel PayKB: `https://riquezaoculta.vercel.app/api/webhooks/kbagency`
  (a mesma rota serve o fluxo legado e o modal; a cobrança modal já envia este `webhook_url`).
- Cabeçalhos de assinatura aceites (o primeiro presente ganha): `x-paykb-signature`,
  `x-kb-signature`, `x-kbagency-signature`, `x-signature`. A assinatura é verificada com
  `PAYKB_WEBHOOK_SECRET` ou `KB_AGENCY_WEBHOOK_SECRET`.
- Sem assinatura válida o pagamento só é aceite se a API (PayKB ou KB) confirmar `paid`.
- Eventos que não são de pagamento confirmado respondem 200 e não alteram o estado.

### Interruptor `paymentFlow` (legacy / modal)

Admin → Definições → fluxo de pagamento. Por defeito `legacy`. `modal` passa o checkout para
`/api/payment/charge` + modal PayKB. Para voltar atrás, volta a `legacy`.

### Testar pagamento novo (override por browser)

Admin → Definições → **"Testar pagamento novo neste browser"**. Define o cookie `ro_pay_flow`
(a API aceita `modal`, `legacy` e `off` para o apagar; a UI do admin só oferece `modal` e `off`), httpOnly, 2 h. O cookie ganha sobre a definição
`paymentFlow` **só nesse browser**, por isso dá para testar o modal com o interruptor ainda em `legacy`.

### Validar com um pagamento real mínimo

O preço é calculado no servidor a partir das definições; o produto mais barato (o quiz, `priceQuiz`, 1000 Kz por defeito em Definições) serve de pagamento mínimo de teste.

1. Com o override a `modal`, faz um checkout no site.
2. Paga o valor mínimo por **Express** e noutro teste por **Referência**.
3. Confirma: webhook recebido (log `[Webhook] Checkout finalizado`), redirecção para `/acesso`,
   **uma só** mensagem de confirmação e **um só** evento Purchase.
4. Só depois muda `paymentFlow` para `modal`.

### Cookie de posse `ro_checkout`

Cookie assinado (JWT, 2 h, httpOnly) com as últimas 5 references criadas por este browser. Serve de
prova de posse: "Tentar outra vez" só reutiliza um checkout `pending` se a reference estiver neste cookie.
Se faltar (outro browser, expirou), cria-se um checkout novo; não é erro.
Sem `JWT_SECRET` em produção o cookie não é assinado (não há reutilização de cobrança) e os
tokens de retoma falham, por isso os links de recuperação não são gerados e a recuperação não envia.

### Modo simulado

Sem `PAYKB_SECRET_KEY`, **fora de produção**, a cobrança responde `{ reference, modalUrl }` com `modalUrl` a apontar para
`/checkout/simulado?ref=...` (nada é cobrado). **Em produção** sem a chave a cobrança falha
(`/api/payment/charge` responde 502) — nunca finge sucesso.

---

## 🗄️ MIGRAÇÃO DA BD

A migração `db/migrations/0003_funnel_events_optouts.sql` cria `funnel_events` e `messaging_optouts`
(aditiva, `IF NOT EXISTS`, idempotente). Tem de estar aplicada em produção **antes do deploy**.
Comando (conforme o uso de `scripts/apply-sql.mjs`):

```bash
DATABASE_URL=... node scripts/apply-sql.mjs db/migrations/0003_funnel_events_optouts.sql
```

Só se corre depois de o **Kiúma confirmar explicitamente** no chat, porque aponta para a base de produção.

---

## 🚨 PROBLEMAS COMUNS E SOLUÇÕES

### PROBLEMA 1: Pagamentos ficam "pending" para sempre

**Causas:**
1. Webhook não configurado correctamente
2. KB Agency não está a chamar o webhook
3. Erro no processamento do webhook

**Diagnóstico:**
```bash
# Ver logs do webhook na Vercel
# Procura por: "[Webhook] Received"
```

**Solução:**
- Verifica se KB_AGENCY_WEBHOOK_SECRET está configurado
- Testa fazer um pagamento e vê se aparece log na Vercel
- Se não aparecer, o problema é do lado da KB Agency

---

### PROBLEMA 2: Express falha sempre

**Causas:**
1. KB_API_EXPRESS_KEY inválida ou expirada
2. Formato do telefone errado
3. Problema na API da KB Agency

**Diagnóstico:**
```bash
# Ver logs na Vercel procurando:
# "[Express Payment] ALERTA: Modo simulado" = chave não configurada
# "KB Express charge failed" = erro na API
```

**Solução:**
- Verifica se KB_API_EXPRESS_KEY começa com "sk_"
- Testa com um número em formato 923456789 (sem +244)
- Contacta KB Agency se o erro persistir

---

### PROBLEMA 3: Referência gera mas não confirma

**Causas:**
1. Cliente não pagou ainda (normal)
2. Pagou mas webhook falhou
3. Referência expirou (24-48h)

**Diagnóstico:**
```bash
# Verifica se o checkout existe:
curl https://riquezaoculta.vercel.app/api/payment/status/ROV2-XXXXXXX

# Deve retornar status (pending/paid/failed)
```

**Solução:**
- Confirma com cliente se pagou e como (ATM/Internet Banking)
- Se pagou, verifica nos logs se webhook foi recebido
- Se não foi, actualiza manualmente no admin

---

### PROBLEMA 4: Sistema gera referências simuladas

**Sintoma:** No log aparece `mode: "simulated"`

**Causa:** KB_AGENCY_API_KEY não está configurada

**Solução:**
```bash
# Verifica variável na Vercel
# Deve estar em Production (não só Development)
```

---

## 📊 COMO VER LOGS

### Na Vercel (Dashboard):
1. Vai a `vercel.com`
2. Selecciona o projecto
3. Clica em "Logs" (tab superior)
4. Filtra por:
   - Function: `/api/payment/*`
   - Function: `/api/webhooks/kbagency`

### Na linha de comando:
```bash
npx vercel logs --json
```

---

## 🔧 TESTE COMPLETO PASSO-A-PASSO

### Teste 1: Criar Referência
```bash
curl -X POST https://riquezaoculta.vercel.app/api/payment/session \
  -H "Content-Type: application/json" \
  -d '{
    "name": "Teste Diagnóstico",
    "phone": "244923456789",
    "method": "reference"
  }'
```

**Esperado:**
```json
{
  "reference": "ROV2-...",
  "method": "reference",
  "payment": {
    "entity": "10111",
    "reference": "123456789",
    "amount": 4500,
    "mode": "live"
  }
}
```

Se `mode` for `simulated` → **PROBLEMA: API key não configurada**

---

### Teste 2: Verificar Status
```bash
curl https://riquezaoculta.vercel.app/api/payment/status/ROV2-XXXXXXXX
```

**Esperado:**
```json
{
  "reference": "ROV2-...",
  "status": "pending"
}
```

---

### Teste 3: Simular Webhook
```bash
curl -X POST https://riquezaoculta.vercel.app/api/webhooks/kbagency \
  -H "Content-Type: application/json" \
  -H "x-kbagency-signature: teste" \
  -d '{
    "reference": "ROV2-XXXXXXXX",
    "status": "paid"
  }'
```

**Esperado:** Status 200 ou 401 (se tiver signature configurada)

Se retornar 500 → **PROBLEMA no código do webhook**

---

## 🆘 SE NADA FUNCIONAR

1. **Exporta logs das últimas 24h:**
```bash
npx vercel logs --since=24h > logs-24h.txt
```

2. **Envia-me:**
   - Logs de erros
   - Screenshot das variáveis de ambiente (oculta valores)
   - Exemplo de referência que falhou

3. **Teste alternativo:**
   - Desactiva temporariamente o Express
   - Foca só em Referência
   - Se Referência funcionar, o problema é específico do Express

---

## ✅ CHECKLIST FINAL

Antes de dizer que está tudo bem, verifica:

- [ ] Variáveis de ambiente todas configuradas
- [ ] Webhook configurado no dashboard KB Agency
- [ ] Último pagamento teste aparece na base de dados
- [ ] Logs não mostram erros
- [ ] Cron job está a correr (se configurado)

**Se tudo isto estiver OK e ainda houver falhas, o problema é do lado da KB Agency.**
