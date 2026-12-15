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

## Compra a meio (recuperação de quem clicou em pagar e não pagou)

Passa pela Central com `POST /eventos`, com consentimento, como a doc da Central pede:

- O checkout mostra, antes do botão "Pagar com Multicaixa", a caixa desmarcada "Aceito receber
  mensagens no WhatsApp sobre a minha inscrição e compras. Posso parar quando quiser.". A resposta
  fica no checkout em `providerPayload.whatsappConsent` (com a data e o texto).
- Só quem marcou a caixa gera `compra_a_meio` (`aceitou: true`, `id` = referência), quando a cobrança é
  criada. Os `dados` levam `produto`, `valor`, `referencia` e `link` (link de retoma, válido 7 dias).
- Todo o pagamento confirmado manda `comprou` (`id` = referência), que pára a automação.
- O envio antigo pelo Baileys (10 min e 2 h) continua desligado com a Central configurada.

**Falta no painel da Central** (sem isto os avisos ficam registados e nada é enviado):

1. Projetos → o projecto → Automações → criar "Compra a meio", começa com `compra_a_meio`, pára com `comprou`.
2. Mensagens sugeridas (as variáveis seguem o formato do painel):
   - aos 15 min: "Olá {nome}! Vi que o teu pagamento ficou a meio. Se deu algum problema, é só tocar
     aqui para continuar de onde paraste: {link}. Podes pagar por Multicaixa Express ou referência."
   - às 3 h: "{nome}, o teu pedido continua à espera. Terminas aqui: {link}. Tens garantia de 7 dias:
     se não gostares, devolvemos o valor."
3. Ligar a automação.

## Limite conhecido

"Aceite na fila" (202) não é "entregue". Se o número do cliente não tiver WhatsApp, a Central marca a
mensagem como falhada mais tarde e o site não sabe. O SMS de reserva só sai se o envio for recusado ou
o número da Central estiver desligado. O webhook `mensagem.estado` da Central permitiria fechar isto.
