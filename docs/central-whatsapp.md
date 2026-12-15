# Central de WhatsApp (canal das confirmações)

Serviço do Kiúma em `https://suporte.srv1579312.hstgr.cloud` (docs em `/docs`). O site usa-o
através de `lib/messaging/recovery-channel.ts`.

## Ligar

Na Vercel (Production), só uma variável obrigatória:

- `WHATSAPP_CENTRAL_KEY` — chave `cen_…`, criada no painel da Central em Projetos, depois o projecto,
  Ligar (API), Criar chave. Aparece uma só vez; nunca vai para código nem para notas.
- `WHATSAPP_CENTRAL_URL` — opcional; por defeito `https://suporte.srv1579312.hstgr.cloud/api/v1`.

Depois de definir a chave é preciso um novo deploy.

## O que passa pela Central

| Mensagem | Chamada | Notas |
|---|---|---|
| Confirmação de compra (com link de acesso e do grupo VIP) | `POST /mensagens` | `id` = `<referência>:confirmation`; a Central não repete o mesmo `id` em 7 dias |
| Código de 6 dígitos para recuperar o acesso | `POST /mensagens` | idem |
| Saúde do canal | `GET /estado` | `numero_ligado` verdadeiro = ligado; qualquer outra coisa = desligado (alerta Pushcut, máx. 1 por hora) |

A confirmação continua a ter SMS de reserva quando o WhatsApp falha ou a sessão está em baixo.

## O que NÃO passa pela Central (de propósito)

A recuperação de carrinhos (mensagens aos 10 min e às 2 h) **fica desligada** com a Central configurada.
A doc da Central reserva `/mensagens` a avisos de quem está à espera (como "pagamento recebido") e
pede consentimento (`aceitou: true`) para tudo o que inicia conversa. O site não recolhe esse
consentimento nos formulários. Para ligar a recuperação é preciso decidir antes:

1. juntar uma caixa de consentimento ao formulário e usar `POST /eventos` (`compra_a_meio`), com os
   textos escritos como automação no painel da Central; ou
2. aceitar o risco de usar `/mensagens` para estas mensagens (pode levar o WhatsApp a bloquear o número).

## Limite conhecido

"Aceite na fila" (202) não é "entregue". Se o número do cliente não tiver WhatsApp, a Central marca a
mensagem como falhada mais tarde e o site não sabe. O SMS de reserva só sai se o envio for recusado ou
o número da Central estiver desligado. O webhook `mensagem.estado` da Central permitiria fechar isto.
