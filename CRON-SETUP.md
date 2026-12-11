# Configuração do Cron — Recuperação de Pagamentos

O endpoint `/api/cron/recover-pending` reconcilia checkouts pendentes, envia a recuperação por
WhatsApp, alerta o operador e reenvia confirmações em falta. Corre **de 5 em 5 minutos**.

## Scheduler em produção: cron-job.org (5 em 5 min)

A Vercel no plano Hobby só permite cron **diário**. O scheduler real é o **cron-job.org**:

- **URL:** `https://riquezaoculta.vercel.app/api/cron/recover-pending`
- **Frequência:** de 5 em 5 minutos (`*/5 * * * *`)
- **HTTP Method:** `POST` (o `GET` também funciona)
- **Header obrigatório:** `Authorization: Bearer <CRON_SECRET>`

> **Segurança:** o endpoint é *fail-closed* — em produção, sem `CRON_SECRET` correto no header,
> devolve `401`. O valor do `CRON_SECRET` vive **apenas** nas env vars da Vercel e na configuração
> do cron-job.org. **Nunca** o escrevas em ficheiros versionados. Se alguma vez foi exposto,
> rotaciona-o na Vercel e atualiza o job no cron-job.org.

## O que uma execução faz (por esta ordem)

1. **Expira referências legadas** (fluxo antigo, entidade/referência) com mais de 24 h, sem consultar a KB.
2. **Reconcilia no máximo 15 checkouts** pendentes das últimas 24 h, com prioridade para os que
   vão receber recuperação nesta execução (assim quem já pagou, p.ex. no ATM, não recebe
   mensagem), depois referências legadas, depois o resto. Fluxo modal consulta a PayKB; fluxo legado
   consulta a KB (API Ultra). Quem pagou é finalizado (acesso, confirmação, Purchase).
3. **Saúde do canal / alerta de canal em baixo:** consulta o `/health` do Baileys; se estiver
   desligado, alerta Pushcut (no máximo 1 por hora). Sem `BAILEYS_API_URL` não há verificação.
4. **Recuperação por WhatsApp** (10 min e 2 h, via Baileys). **Saltada** quando, com o Baileys
   configurado, o canal está desligado ou o estado é desconhecido; sem `BAILEYS_API_URL` corre mas
   não envia nada. Respeita horas de silêncio (23h00–07h00 de Luanda), opt-outs, máximo 2 mensagens
   por telefone a cada 7 dias e 10 mensagens por execução.
5. **Alertas humanos** (Pushcut) para checkouts modal `pending` há 3 min a 1 h — só com a
   definição `humanCloseEnabled` ligada; no máximo 1 por checkout.
6. **Reenvio de confirmações** a clientes que pagaram e ainda não têm confirmação enviada
   (idade mínima 5 min desde o pagamento, últimas 48 h, com orçamento de tempo de 25 s).

Cada passo isola os erros: uma falha num passo não impede os seguintes. A resposta JSON traz o
resumo (`reconciliation`, `recovery`, `humanAlerts`, `channel`, `confirmationsResent`).

## Fallback: Vercel Cron (diário)

`vercel.json` mantém um cron diário (`0 0 * * *`) como rede de segurança. Não substitui o
cron-job.org — serve só para apanhar pendentes uma vez por dia caso o scheduler externo esteja em baixo.

## Alternativas ao cron-job.org

- **VPS/crontab:** `*/5 * * * * curl -X POST <URL> -H "Authorization: Bearer <CRON_SECRET>"`
- **GitHub Actions:** workflow agendado (`schedule: cron`) que faz `curl` ao endpoint com o header de auth (guardar o secret em GitHub Secrets).

## Verificação

```bash
curl -X POST https://riquezaoculta.vercel.app/api/cron/recover-pending \
  -H "Authorization: Bearer <CRON_SECRET>"
```

Logs na Vercel: Dashboard → Functions → `/api/cron/recover-pending`.

Ver também `docs/baileys-contract.md` (serviço WhatsApp).
