# Contrato do serviço Baileys (WhatsApp)

O serviço Baileys é do Kiúma e corre fora da Vercel. Este documento é o contrato que o site
(`lib/messaging/recovery-channel.ts`) espera. O site só põe mensagens **na fila**; o ritmo de envio
é responsabilidade do serviço, porque as funções da Vercel têm limite de 30 s.

Variáveis no site (só nomes): `BAILEYS_API_URL` (URL base, sem barra final) e `BAILEYS_API_KEY`.

## Endpoints

### `POST {BAILEYS_API_URL}/send`

- Header: `Authorization: Bearer <BAILEYS_API_KEY>` e `Content-Type: application/json`.
- Corpo: `{ "to": "2449XXXXXXXX", "text": "...", "dedupeKey": "<reference>:<passo>" }`
  (`to`: só dígitos, normalizado por `normalizePhone`; normalmente `244` + 9 dígitos).
- Resposta: **200 ou 202** quando a mensagem ficou na fila (o site trata ambos como sucesso;
  qualquer outro código é falha). Resposta sugerida: `202 { "queued": true, "id": "..." }`.
- **Idempotência obrigatória:** um `dedupeKey` repetido devolve 200/202 **sem enviar outra vez**.
  Não há repetição dentro do mesmo pedido; um mesmo `dedupeKey` volta a chegar numa execução
  posterior do cron ou no reenvio de confirmações (por exemplo após um timeout de 5 s). Sem fallback
  para o OpenWA, uma duplicação aqui seria mensagem dupla ao cliente.
- O pedido tem de responder em menos de 5 s (timeout do site). Pôr na fila e responder logo.

### `GET {BAILEYS_API_URL}/health`

- Header `Authorization: Bearer <BAILEYS_API_KEY>` (o site envia-o quando a chave existe).
- Resposta: `200 { "connected": boolean }` (pode incluir `queueLength`, é ignorado pelo site).
- Fail-closed no site: qualquer coisa diferente de 2xx com `connected: true` conta como "desligado".

## Ritmo (anti-banimento)

- O serviço espaça os envios com um intervalo aleatório de **20 a 60 s** entre mensagens.
- O site não espera por esse ritmo: "enviado" significa "aceite na fila".

## Regras só para chaves de recuperação

Aplicam-se **apenas** a `dedupeKey` que termina em `:m10` ou `:h2`:

- Descartar mensagens que estejam na fila há mais de **N minutos** (valor a escolher no serviço;
  uma recuperação tardia pode chegar depois de o cliente já ter pago).
- Não enviar entre as **23h00 e as 07h00 de Luanda (UTC+1, sem horário de verão)**. O cron do site
  já não enfileira nesse intervalo, mas o serviço deve aplicar a regra como segunda barreira
  (uma mensagem que fique na fila ao anoitecer não sai de madrugada).

Chaves de **confirmação** (`<reference>:confirmation`) **nunca** são descartadas por idade nem
seguradas de noite: o cliente já pagou e precisa do link de acesso.

## Número

Usar um **número dedicado** (não o número principal do negócio): reduz o risco de banimento
a afectar o atendimento.

## Respostas "SAIR"

O texto de recuperação diz ao cliente que pode responder SAIR. Por agora **não há ligação
automática**: o Kiúma vê a resposta e bloqueia o número à mão no admin (ficha do lead →
"Bloquear número", tabela `messaging_optouts`). O cron e a confirmação nunca escrevem a um número
bloqueado.

Trabalho futuro: o serviço chamar um webhook do site quando receber "SAIR" para registar o opt-out
automaticamente (ainda não existe esse endpoint no site).

## Comportamento do site conforme a configuração

| Situação | Recuperação (10 min / 2 h) | Confirmação de compra |
|---|---|---|
| `BAILEYS_API_URL` ausente | Não envia nada (o OpenWA nunca é usado para recuperação) | Sai pelo OpenWA; só um envio OpenWA bem-sucedido dispensa o SMS (se o OpenWA falhar, sai por SMS) |
| Baileys configurado e a funcionar | Enfileira no Baileys | Enfileira no Baileys |
| Baileys configurado mas `/send` falha | Falha registada, sem fallback; tenta noutra execução se ainda dentro da janela | Sem fallback para o OpenWA (evita duplicação); sai por SMS com o mesmo link; se tudo falhar o cron reenvia |
| Baileys configurado, sessão em baixo (`/health` com `connected` diferente de `true`) | O cron salta a recuperação e envia alerta Pushcut (máx. 1 por hora) | Aceite na fila **e também** SMS com o mesmo link |

Chaves usadas: recuperação `<reference>:m10` e `<reference>:h2`; confirmação automática
`<reference>:confirmation`.
