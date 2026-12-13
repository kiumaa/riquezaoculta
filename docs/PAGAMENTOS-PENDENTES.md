# Pagamento modal + recuperação: o que ficou por fazer

Branch `feat/pagamento-modal`, revisão final concluída a 2026-12-11. Nada daqui bloqueia o lançamento. São melhorias para depois, por ordem de valor.

## Verificar no lançamento (antes de mudar `paymentFlow` para `modal`)

- **Endereço do modal PayKB.** O iframe só aceita `https://pay.kbagency.me` e `https://pay.wiza.ao` (`lib/payment/modal-url.ts`). Se a cobrança real de teste devolver outro domínio, todas as cobranças modais dão erro 502. Nesse caso, acrescentar o domínio à lista.
- **Validade do modal PayKB.** Uma cobrança pendente é reutilizada durante 30 minutos. Confirmar no teste real que o `modalUrl` continua válido durante esse tempo.
- **Unidade do valor no fluxo antigo (KB Ultra).** Confirmar com a KB que `amount` vem em AOA bruto. Hoje uma diferença só gera um alerta Pushcut e o pagamento é aceite.
- **`NEXT_PUBLIC_APP_URL` em Production.** Sem esta variável, o `webhook_url`, o `return_url` e os links de recuperação apontam para `localhost`.

## Corrigir em breve

### Pagamento
- **`return_url` sem o produto.** Falta `&product=`. Uma compra de `quiz` ou `ebook_upsell` que regressa pelo `return_url` mostra o ecrã do guia. O estado no servidor está correcto.
- **Pagamento já feito com outro telefone.** A busca de "já pagou" ignora o telefone. No mesmo browser, quem compra para outra pessoa nas 2 h seguintes é enviado para o `/acesso` do primeiro comprador.
- ~~**Grupo VIP depois de pagar.**~~ Resolvido: o `/acesso` mostra a oferta do grupo a quem pagou sem ele (cobrança avulsa `vip_addon`, ao preço `priceVipBump`); ao pagar, o checkout principal fica com `vipBump:true` e o link aparece no mesmo ecrã.
- **Order bump depois de pagar.** A busca de "já pagou" compara só o produto. Quem pagou sem o bump não o consegue juntar nas 2 h seguintes, a não ser pelo upsell no `/acesso`.
- **Valor do Purchase no pixel.** O valor vem do cliente. A rota de cobrança não devolve o valor cobrado.
- **Payload do fornecedor.** É fundido na raiz de `providerPayload`. Uma chave do fornecedor com o nome `flow`, `product` ou `recovery` alteraria o comportamento. Deve passar a ficar aninhada.
- ~~**Webhook com pagamento já feito.**~~ Resolvido em 2026-12-12: o webhook sai cedo (200) quando o checkout já está pago.
- **`amount` não numérico.** É aceite como "sem valor".

### Recuperação e cron
- ~~**Escritas a cada poll.**~~ Resolvido em 2026-12-12: `reconcile-modal` só escreve `lastProviderStatus` na 1.ª vez.
- ~~**Re-verificações inúteis.**~~ Resolvido em 2026-12-12: `charge_error` e `modal_url_not_allowed` saem da re-verificação de falhados.
- **Marca de envio.** É escrita através de `updateCheckoutStatus`. Pode repor `failed` para `pending` por instantes. Deve passar a ser uma escrita só do payload.
- **Alertas sem a migração 0003.** Sem as tabelas, a deduplicação de alertas falha aberta e repete o Pushcut a cada 5 min. Manter `humanCloseEnabled` desligado até aplicar a 0003.
- **Mais de 15 checkouts devidos às 07:00.** Os excedentes recebem mensagem sem reconciliação prévia nessa corrida.
- **Envio OpenWA lento.** Um envio aceite depois de 8 s conta como falhado. Segue então SMS e, se o SMS falhar, a confirmação repete-se 5 min depois.
- **Tempo de cada confirmação.** O limite de 30 s do cron não é estrito: uma confirmação pelo OpenWA pode levar cerca de 24 s.
- **Timeout do BulkGate.** Um timeout termina o ciclo de reenvio de confirmações.
- **Pagamentos anteriores no mesmo telefone.** `hasPaidCheckoutSince` não vê um pagamento feito antes do checkout em causa.
- **Envios manuais do admin.** `sendReferenceReminder`, `sendAbandonedCart` e o `sendRecoveryMessage` do BulkGate usam o nome sem limpeza e ignoram os opt-outs.
- **Dois crons em simultâneo.** Ambos registam o envio e gastam o limite semanal. É seguro, porque envia de menos.

### Testes em falta
- **`paykb`:** timeout e redacção dos logs.
- **Admin:** rota `payment-test` e `getPaymentFlowSettings`.
- **Rotas e funções de storage** da cobrança.
- **Payment-funnel:** teste do 401.
- **Recuperação:** releitura `already_sent`.

### Endurecimento
- **Audiência do JWT de admin.** `admin-auth` não verifica a audiência do próprio token. Hoje não é explorável.
- **Registo `ab`** sem limite de tamanho.
- **`/api/payment/verify`** devolve o nome a partir da referência. Já era assim antes deste trabalho.
