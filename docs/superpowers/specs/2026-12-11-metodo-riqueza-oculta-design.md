# Entregável: "Riqueza Oculta: O Método" (PDF para telemóvel)

Data: 2026-12-11 · Estado: aprovado pelo Kiúma ("Podemos avançar") · Branch: `feat/funil-novo` (ou um branch novo a partir dele)

## Porquê

O funil novo vende o "Riqueza Oculta: O Método" com esta promessa (aprovada, não se muda):

> "Riqueza Oculta: o método definitivo para parar de perder o dinheiro que já ganhas e pô-lo a render, em 30 dias, com o salário que tens hoje."

O PDF entregue hoje (`data/Riqueza_Oculta.pdf`, 10 páginas) é um guia de mentalidade e lei da atração: 5 pilares, vibração, gratidão e rituais. Não cumpre a promessa, não fala das fugas que o diagnóstico revela nem das partes do método que a página de resultado anuncia. Quem compra tem de receber exactamente o que o funil lhe vendeu.

Este livro é também a base do guião do vídeo de vendas. O vídeo só se escreve depois de o método existir.

## Objectivos

Ao fim dos 30 dias, quem seguiu o método tem quatro coisas:

1. **Um mapa do salário em Kz:** para onde vai cada parte e quanto leva cada fuga.
2. **A fuga principal fechada:** com uma regra simples, que segue sem pensar.
3. **Um "pagar-me primeiro" fixo:** um valor que sai no dia do salário para um sítio onde não se lhe mexe.
4. **O primeiro dinheiro a render:** o início de um fundo de emergência e o primeiro valor aplicado.

Tudo isto sem aumento de salário.

## Não-objectivos

- O "1M em Uma Semana" é um projecto separado, feito a seguir. O conteúdo actual dele já cumpre a promessa de extra; precisa de design novo e de revisão.
- O vídeo de vendas vem depois deste livro.
- Não há versão web interativa do método (o caminho C ficou para mais tarde).
- Não há aconselhamento financeiro personalizado.

## Anti-objectivos (falhar mesmo que "funcione")

- **Prometer retornos ou números de resultado.** Nada de "vais ganhar X", nem taxas apresentadas como garantidas.
- **Testemunhos ou histórias inventados apresentados como reais.** Os exemplos são personagens assumidas ("Exemplo: a Joana, que ganha 180.000 Kz…").
- **Voltar ao tom de lei da atração e "vibração".** O método é prático e mede-se em Kz.
- **Um PDF bonito que não se consegue ler no telemóvel.**
- **Português de Portugal ou do Brasil.** O texto é em português de Angola, sempre por "tu", com exemplos locais: candongueiro, saldo da Unitel, kixikila, Multicaixa Express.

## Caminhos considerados

| | Formato | A favor | Contra |
|---|---|---|---|
| A | PDF A4 de livro | Clássico e bom para imprimir | Ler no telemóvel obriga a fazer zoom |
| **B (escolhido pelo Kiúma)** | PDF vertical feito para o telemóvel, mais as fichas num A4 à parte | Confortável onde o público lê, combina com o funil, entrega-se pelo download que já existe | Mais páginas e menos bom para imprimir |
| C | Método numa página do site (`/acesso`), mais o PDF | O mais interativo, dá para medir quem segue | Muito mais trabalho, e o acesso deixa de ser só um download |

Em qualquer caminho, o livro é feito em HTML/CSS no repositório e exportado para PDF. Assim tem o visual do site, e mudar uma frase é rápido.

## O método (conteúdo)

### Abertura (cerca de 5 páginas)
- A promessa, e como usar o livro: uma tarefa por dia, 10 a 15 minutos.
- A ideia central: o problema raramente é quanto ganhas. É por onde o dinheiro sai sem decidires.
- O "Dia 0": escrever o salário líquido, o dia em que cai e o saldo no fim do mês passado.

### Parte 1: Ver (dias 1 a 7)
- **Dias 1 a 7:** registar tudo o que sai, incluindo o pequeno (candongueiro, saldo, almoço, ajudas à família).
- **Dia 7:** montar o mapa do salário, em percentagem e em Kz.
- **As 4 fugas,** com os mesmos nomes e ids do diagnóstico (`lib/diagnostico/fugas.ts`): o Generoso, o Impulsivo, o Adiador e o Invisível.
  - Para cada fuga: os sinais, o custo escondido (um exemplo calculado em Kz e marcado como exemplo) e a regra que a fecha na Parte 2.
  - Um teste curto no livro para confirmar a fuga principal, para quem chega sem ter feito o diagnóstico (por exemplo, quem recebe o livro como extra no catálogo antigo).

### Parte 2: Prender o dinheiro (dias 8 a 21)
- **Para todos:**
  - **Pagar-te primeiro:** escolher uma percentagem possível (começar em 5 a 10%), tirada no dia do salário.
  - **Separar o dinheiro:** dois sítios, um para gastar e um para guardar. Pode ser uma segunda conta ou uma conta poupança no banco. Explicar sem recomendar um banco específico.
- **Uma regra por fuga:**
  - **Generoso:** um orçamento fixo por mês para ajudar os outros, e um "sim, mas até aqui", com frases prontas para dizer à família sem conflito.
  - **Impulsivo:** a regra das 24 horas para tudo o que não é básico, e a lista "quando tiver dinheiro guardado para isso".
  - **Invisível:** um limite diário para os pequenos gastos, em dinheiro vivo ou num cartão à parte.
  - **Adiador:** o plano de 15 minutos no dia do salário, sempre com a mesma lista.
- **Dia 21:** revisão. Quanto ficou retido face ao mês anterior.

### Parte 3: Multiplicá-lo (dias 22 a 30)
- **Fundo de emergência:** a meta de 1 mês de despesas essenciais, depois 3.
- **Pôr o dinheiro a render em Angola,** explicado sem prometer retornos: depósito a prazo e títulos do Tesouro através do banco. Explicar como se faz, os riscos e os prazos.
  - Inclui sempre a frase "as taxas mudam, confirma no teu banco".
  - A kixikila aparece como disciplina de poupança, com os seus riscos.
- **Ponte para uma renda extra:** uma página que liga ao "1M em Uma Semana" (o extra da compra), sem vender agressivamente.
- **Dia 30:** o mapa novo comparado com o primeiro, e o compromisso para o mês seguinte.

### Fecho
- O resumo do método numa só página: ver, prender, multiplicar.
- O grupo VIP no WhatsApp, quando houver link.
- O aviso legal: conteúdo educativo, não é aconselhamento financeiro.

### Fichas (o PDF A4 à parte)
- Registo de 7 dias.
- Mapa do salário.
- Teste das fugas.
- As minhas regras.
- O plano de 15 minutos.
- O meu fundo de emergência.
- Checklist dos 30 dias.

## Forma (design)

- **Livro:** páginas verticais de 1080×1920 px (PDF de 108×192 mm), uma ideia por página, letra grande (corpo de 30 a 34 px na página de 1080). Lê-se a deslizar no telemóvel. Estimativa: 50 a 70 páginas.
- **Visual:** a identidade do site:
  - fundo `#030806`;
  - verde `#20e67e` / `#15b663` / `#9bffcb`;
  - texto `#ebfff3`;
  - fonte Inter;
  - cartões de vidro escuro e o brilho verde suave;
  - sem emojis (ícones de traço fino, como no site).
- **Páginas-tipo:** capa, abertura de parte, tarefa do dia (número do dia, tarefa, porquê, "feito quando…"), cartão de fuga, exemplo calculado em Kz e resumo.
- **Fichas:** A4 em fundo claro, a pensar na impressão e em poupar tinta, com a mesma tipografia e o verde como acento.
- **Produção:** os textos ficam em Markdown no repositório e os modelos de página em HTML/CSS. Um script exporta os dois PDFs com o Playwright, que já está nas dependências de desenvolvimento ou acessível. O script fica no repositório para regenerar quando o texto mudar.

## Entrega no sistema

- **Ficheiros novos em `data/`:** `riqueza-oculta-o-metodo.pdf` e `riqueza-oculta-fichas.pdf`.
- **`lib/fulfillment.ts`:**
  - `riqueza` passa a apontar para o ficheiro novo, com `downloadName` `Riqueza-Oculta-O-Metodo.pdf`;
  - entra um entregável novo, `fichas` ("Fichas do Método"), que acompanha sempre o `riqueza` em v2 e no bump do v1;
  - o alias antigo `?item=bonus` continua a dar o livro novo.
- **Compradores antigos:** quem comprou no catálogo v1 com o extra passa a receber o livro novo. É uma melhoria, não uma perda.
  - O PDF antigo é retirado da entrega. Fica no histórico do git, mas não é servido.
- **Mensagens de confirmação e página `/acesso`:** mostram os dois ficheiros.
- **Página de resultado:**
  - o texto de cada fuga passa a bater com o livro;
  - o Adiador passa a apontar para a Parte 2 (o plano de 15 minutos), e não para a Parte 3;
  - `parteMetodoTexto` é atualizado em `lib/diagnostico/fugas.ts`.

## Processo e aprovações

O Kiúma pediu para receber tudo pronto de uma vez e testar ele próprio no telemóvel, sem emuladores.

1. **Manuscrito:** o texto completo em Markdown (`content/metodo/`), escrito de uma só vez e revisto por um revisor antes do design.
2. **Design:** as páginas-tipo, o livro inteiro e as fichas, exportados para PDF.
3. **Entrega:** a troca no `fulfillment`, com testes, num branch, sem publicar.
4. **Revisão do Kiúma:** recebe os dois PDFs e a lista dos factos do banco a confirmar. A Parte 3 leva marcas internas `[CONFIRMAR]` no Markdown, nunca no PDF; a lista vai à parte.
   - A rejeição de qualquer ponto volta ao passo certo.
   - Publicar só com o "sim" dele.

## Decisões tomadas depois da revisão (por mim; o Kiúma pode mudar qualquer uma)

1. **Quem escreve.** Sou eu que escrevo o manuscrito, e o Kiúma aprova-o por blocos. As 50 a 70 páginas são uma estimativa; o número final segue o texto.
2. **Fichas.** São só para imprimir, sem campos para preencher no PDF. Cada ficha diz também "ou copia para um caderno", para quem não tem impressora. O livro remete para a ficha certa em cada tarefa ("Ficha 2: Mapa do salário").
3. **O teste das fugas no livro.** É um teste novo e simples em papel: uma lista de sinais por fuga, e a fuga principal é a que tem mais sinais marcados. Não copia a pontuação do diagnóstico, para não ficar desatualizado se as perguntas mudarem. Se o resultado for diferente do diagnóstico, o livro diz que manda o mapa do Dia 7: a fuga principal é a que mais custa em Kz.
4. **Percurso.** O livro é igual para todos e mostra as quatro regras. Quem lê aplica primeiro a regra da sua fuga principal, e as outras ficam opcionais.
5. **O que a página de resultado diz de cada fuga.** As quatro fugas passam a apontar para "Parte 2: Prender o dinheiro", porque é aí que está a regra que fecha cada uma. Hoje o Invisível aponta para a Parte 1 e o Adiador para a Parte 3.
   - Nomes das partes no livro:
     - "Parte 1: Ver para onde o dinheiro foge"
     - "Parte 2: Prender o dinheiro"
     - "Parte 3: Multiplicá-lo"
6. **Tamanho da página do livro.**
   - A página tem 1080×1920 px de CSS, e o tamanho da página do PDF é definido nessas mesmas unidades, em formato 9:16.
   - O corpo do texto, de 30 a 34 px, é pensado para esse quadro.
   - Os leitores de PDF dos telemóveis abrem esta proporção sem problemas. É preciso confirmar num Android e num iPhone antes de entregar.
7. **Peso e onde fica guardado.**
   - Páginas só em vetor: o brilho é feito com gradientes CSS e não há imagens de fundo; as fontes são incluídas só com os caracteres usados.
   - Meta: livro com até 8 MB e fichas com até 2 MB, os dois guardados no git em `data/`, como os PDFs atuais.
8. **O livro não é para imprimir.** O fundo escuro fica; só as fichas são claras.
9. **`fichas` no sistema:**
   - entra no tipo `DeliverableId`, em `ID_ALIASES`, nos títulos v1 e v2 e na rota de download;
   - só o recebe quem tem direito ao `riqueza` (v2, e v1 com o extra).

## Deixado a quem constrói

- **A divisão exata das tarefas pelos 30 dias:** dentro dos intervalos de cada parte acima.
- **Os exemplos em Kz:** salários e gastos plausíveis em Luanda, sempre marcados como exemplo.
- **O mecanismo de exportação:** a escolha do motor (Playwright `page.pdf` ou outro), desde que seja reproduzível no repositório.
- **A estrutura dos ficheiros:** de `content/metodo/` e do script.
