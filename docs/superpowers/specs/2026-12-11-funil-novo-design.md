# Funil novo: gancho, vídeo de vendas, quiz de fugas, resultado e oferta

Data: 2026-12-11 · Estado: rascunho para aprovação · Branch: `feat/funil-novo`

## Intenção e porquê

O objetivo é vender mais. O funil de hoje promete resolver "o dinheiro passa pelas tuas mãos mas nunca fica", mas vende como produto principal um guia para lançar um negócio ("1M em Uma Semana"). A promessa e o produto não batem certo.

O funil novo resolve isso com dois passos:
- **Um produto principal à medida da promessa.** O "Riqueza Oculta" refeito passa a ser o produto principal e o "1M em Uma Semana" desce a order bump.
- **Uma sequência pensada para prender a atenção:**
  1. uma pergunta-gancho;
  2. um vídeo de vendas narrado;
  3. um diagnóstico curto;
  4. o resultado ligado à oferta.

**Promessa aprovada:**

> **Riqueza Oculta: o método angolano para parar de perder o dinheiro que já ganhas e pô-lo a render, em 30 dias, com o salário que tens hoje.**

O método tem 3 partes:
1. **Descobrir para onde o dinheiro foge.** O diagnóstico do quiz.
2. **Prender o dinheiro.** Regras simples em Kz, kixikila, contas separadas.
3. **Multiplicá-lo.** Uma renda extra. Daqui a ponte para o bump "1M em Uma Semana": "acelera: lança uma oferta em 7 dias".

## Metas, não-metas, anti-metas

**Metas**
- **O funil novo substitui o antigo de vez.** Não há interruptor nem teste A/B.
- **Medição em cada etapa,** para se ver onde as pessoas saem.
- **Textos editáveis no admin,** como hoje (`getFunnelContentMap`).
- **Telemóvel primeiro,** leve para dados móveis angolanos.

**Não-metas (ficam para outros projetos)**
- **Os entregáveis.** O conteúdo e o design dos PDFs "Riqueza Oculta" e "1M em Uma Semana" são o projeto seguinte, desenhado à parte. Este funil só depende deles para os textos finais e para o vídeo.
- **Ativar o pagamento modal.** Já está construído, e o teste real fica para depois.
- **A recuperação por WhatsApp.** Já existe e não muda.

**Anti-metas (falha mesmo que funcione)**
- **Um vídeo que não carrega ou engasga em rede móvel fraca.**
- **Promessas que o produto não cumpre.** Não há garantias de rendimento nem números irreais.
- **Partir links que já circulam:** afiliados (`/simulador/inicio?ref=…`), anúncios do Meta e links de recuperação.
- **Ir para o ar antes de os entregáveis novos estarem prontos.**

## Restrições

- **Stack atual:** Next.js 15 App Router, React 19, Tailwind, Zustand, Drizzle + Neon, Vercel Hobby.
- **Deploy:** cada envio para `main` faz deploy de produção. O funil vive em `feat/funil-novo` e só entra no `main` quando os entregáveis estiverem prontos.
- **Domínio público:** `https://riquezaoculta.vercel.app`.
- **Identidade visual:** mantém-se, com fundo `#030806`, verde `brand #20e67e` e texto `ink #ebfff3`. O "up" de design afina tipografia, espaçamento e animação, sem mudar de estilo.
- **Rotas com fornecedores:** as rotas que chamam KB/PayKB ficam com `preferredRegion="cpt1"`, como hoje.

## Caminhos considerados para o vídeo

| | Como | A favor | Contra |
|---|---|---|---|
| **A. MP4 renderizado (escolhido)** | Animação feita em HTML (HyperFrames) com a voz ElevenLabs, exportada para MP4 | Igual em todos os telemóveis, legendas incluídas, maior impacto | Para mudar uma frase é preciso renderizar outra vez; o ficheiro pesa mais |
| B. Animação ao vivo no browser | Só o áudio MP3; as cenas animam na página | O mais leve em dados, texto editável | Pode engasgar em telemóveis baratos; mais trabalho de construir e testar |
| C. Áudio com legendas | Ecrã com legendas a acompanhar a voz | O mais leve e rápido de fazer | Sem impacto de vídeo |

**Kiúma escolheu a A.** Como é sobretudo texto e cor lisa, o alvo é 6 a 8 MB para cerca de 3 minutos em 720p, mais uma versão leve de 480p para redes fracas.

## O fluxo (decidido com o Kiúma)

| # | Ecrã | Rota | Conteúdo |
|---|---|---|---|
| 1 | Gancho | `/` | Reaproveita a estrutura da landing de hoje: selo, título grande, subtítulo, um botão e dois selos de confiança. O título passa a ser a pergunta ("Ganhas dinheiro todos os meses… e no fim não sobra nada?") e o botão passa a "▶ Ouvir a mensagem" (3 min). |
| 2 | Vídeo | `/mensagem` | Vídeo MP4 com legendas grandes já no vídeo, para se perceber sem som. O botão a pulsar "Descobrir a minha fuga de dinheiro →" aparece num momento configurável, por defeito quando o vídeo revela o método (cerca do minuto 2), e fica fixo em baixo. |
| 3 | Quiz | `/diagnostico` | **5 perguntas**, um toque por pergunta, avança sozinho, com barra de progresso. Cada resposta pesa numa ou mais "fugas". |
| 4 | Contacto | `/diagnostico/contacto` | "O teu diagnóstico está pronto. Para onde enviamos?" com nome e WhatsApp, validados como hoje (`isValidPhone`). Grava o lead. |
| 5 | Resultado + oferta | `/resultado` | Fuga principal com nome e explicação, percentagens das fugas e a parte do método que a resolve. Depois a oferta: o que recebes, preço, garantia de 7 dias e provas sociais (se ativas no admin). Um botão "Quero fechar a minha fuga →". |
| 6 | Checkout | `/checkout/pagamento` | O checkout existente com o modal PayKB. Produto principal "Riqueza Oculta: o método", bump "+999 Kz · 1M em Uma Semana", e nome e WhatsApp já preenchidos. |

**Preços.** O principal custa 2.499 Kz (preço riscado 4.500 Kz) e o bump 999 Kz. Saem das definições do admin (`pricePromo`, `priceOriginal`, `priceOrderBump`), que já existem.

### O diagnóstico: "fugas" de dinheiro
- Os perfis passam a ser fugas, por exemplo "O Generoso" (família primeiro), "O Impulsivo", "O Adiador" e "O Invisível" (pequenos gastos).
- **O número exato de fugas e as perguntas finais saem do método escrito no projeto dos entregáveis.** A estrutura tem de aceitar 4 a 6 fugas definidas em dados, com nome, descrição, a parte do método que a resolve e um ícone.
- O motor do quiz atual (`lib/quiz/engine.ts`, 5 perguntas, 4 pilares e 12 perfis) é substituído por um motor de fugas com o mesmo princípio: pesos por resposta, a fuga com maior pontuação ganha, e percentagens normalizadas.

## Rotas antigas (nada pode partir)

| Rota antiga | Passa a |
|---|---|
| `/simulador/inicio?ref=X` | Redireciona para `/?ref=X`; o afiliado é guardado como hoje |
| `/simulador/quiz` | Redireciona para `/diagnostico` |
| `/simulador/resultado` | Redireciona para `/resultado` (sem resultado guardado → `/`) |
| `/oferta` | Redireciona para `/resultado` se houver diagnóstico, senão para `/` |
| `/checkout/contato` | Redireciona para `/diagnostico/contacto` |
| `/checkout/pagamento`, `/acesso`, `/checkout/retomar/[token]` | Mantêm-se |

- **Parâmetros:** os UTM e o `ref` de afiliado acompanham todos os redirecionamentos.
- **Links internos:** os links de afiliado gerados (`app/afiliados/*`) passam a apontar para `/?ref=`.

## Produto e entrega

- **O produto principal muda.**
  - A descrição da cobrança (`lib/payment/pricing.ts`, `computeCharge`) passa a ser "Riqueza Oculta: o método", e com bump "+ 1M em Uma Semana".
  - Os nomes no Purchase (CAPI e pixel), na confirmação por WhatsApp/SMS e no `/acesso` acompanham.
- **Entregáveis (`lib/fulfillment.ts`).**
  - O principal passa a ser o novo "Riqueza Oculta" e o bump o "1M em Uma Semana".
  - Os ficheiros novos substituem os de hoje quando o projeto dos entregáveis os produzir.
  - Até lá, o branch usa os PDFs atuais, e é por isso que o funil não vai para o ar antes.
- **Compras antigas continuam a dar acesso ao que compraram.** Um checkout antigo com `product="ebook"` continua a entregar o "1M" como principal. A forma de distinguir fica ao critério de quem constrói (por exemplo, um campo novo de produto ou a data de criação), mas nenhum cliente antigo pode perder acesso.

## Medição

Os eventos gravam na tabela `funnel_events`, já em produção, e espelham-se no pixel do Meta onde fizer sentido:
- `hook_view`;
- `vsl_play`;
- `vsl_25`, `vsl_50`, `vsl_75` e `vsl_complete`;
- `vsl_cta_click`;
- `quiz_start` e `quiz_complete`;
- `lead_submit`;
- `result_view`;
- `offer_click`.

A seguir vêm os eventos de checkout que já existem.

No admin, um cartão mostra a conversão etapa a etapa nos últimos 7 e 30 dias, do lado da do `payment-funnel` atual.

## Vídeo de vendas: produção

1. **Guião.** Escrito a partir do método, depois do projeto dos entregáveis. Cerca de 3 minutos, por esta ordem:
   1. a dor;
   2. o padrão escondido;
   3. as fugas;
   4. o método;
   5. a prova (história de exemplo, sem números inventados apresentados como reais);
   6. a oferta;
   7. o convite ao diagnóstico.
2. **Voz.** ElevenLabs, em português com sotaque e expressões de Angola. O Kiúma aprova a voz antes de se gerar o áudio final.
3. **Animação.** HyperFrames, 9:16 vertical para telemóvel: texto em movimento, números em Kz, ícones e cenas simples, com legendas grandes incluídas.
   - **Segue a identidade visual do projeto (pedido do Kiúma):**
     - as mesmas cores: fundo `#030806`, verde `#20e67e` / `#15b663` / `#9bffcb` e texto `#ebfff3`;
     - a mesma tipografia do site;
     - o brilho verde e os cartões de vidro escuro da landing;
     - o logótipo/marca "Riqueza Oculta".
   - Quem passa do site para o vídeo tem de sentir que está no mesmo sítio. Nada de estilos genéricos de "vídeo de IA" nem paletas novas.
4. **Ficheiros.**
   - `vsl-720.mp4` (alvo ≤ 8 MB) e `vsl-480.mp4` (alvo ≤ 4 MB), mais um poster JPG.
   - Ficam servidos a partir da Vercel, em `public/` ou Blob, conforme o tamanho.
   - A versão 480p é escolhida quando a rede é lenta (`navigator.connection` quando existir), ou se a 720p demorar a arrancar.
5. **Ritmo do botão.** O segundo em que o botão aparece vem do admin, para se poder afinar sem novo deploy.

**Até o guião existir:** o ecrã 2 funciona com um vídeo provisório, para se poder construir e testar o fluxo.

## Design

- **Mesma identidade,** com acabamento melhor:
  - escala tipográfica mais clara;
  - mais respiração entre blocos;
  - transições suaves entre ecrãs (respeitando `prefers-reduced-motion`);
  - estados de toque e de foco visíveis.
- **Contraste e toque:** contraste AA e áreas de toque de pelo menos 44 px.
- **Sem distrações no topo do funil:** sem menu nem rodapé carregado. O chat da Sofia mantém-se a partir do resultado.

## Decisões técnicas tomadas na revisão (escolhas do Claude, para o Kiúma confirmar)

1. **O produto "quiz" (relatório de 1.000 Kz) deixa de ser vendido.**
   - O funil novo não o oferece.
   - O código que o trata (`computeCharge`, `lib/product.ts`) fica só para os checkouts antigos com `product="quiz"`, que continuam a funcionar.
   - Não se apaga nada que um checkout antigo use.
   - `/checkout/simulado` não tem nada a ver com isto: é a página de pagamento simulado, que só existe fora de produção, e fica como está.
2. **Catálogo por checkout.**
   - Os checkouts criados pelo funil novo gravam `providerPayload.catalog = "v2"`. Os que não têm esse campo são do catálogo antigo e continuam a receber o que compraram, pelas regras de hoje (incluindo o fallback por valor).
   - Não é preciso migração da base de dados.
   - Quem comprou o "Riqueza Oculta" antigo como bump passa a descarregar a versão nova quando ela existir: mesmo produto, versão melhor, custo zero e boa vontade.
   - No `/acesso`, os títulos mostram o produto pelo catálogo do checkout.
3. **O funil funciona nos dois fluxos de pagamento,** o antigo e o modal, porque o `/checkout/pagamento` já trata os dois.
   - Recomenda-se ativar o modal antes de lançar o funil novo, porque o teste real de pagamento acontece antes de os entregáveis estarem prontos.
   - Se o modal não estiver ativo, o funil usa o fluxo antigo sem problemas.
4. **Fugas definidas em dados,** com o mesmo modelo de estado de hoje.
   - Um ficheiro de dados (`lib/diagnostico/`) define as fugas e as 5 perguntas, com pesos por resposta.
   - Em caso de empate ganha a primeira fuga na ordem do ficheiro.
   - O resultado fica no estado do cliente (Zustand, persistido como hoje) e é gravado com o lead: fuga principal e percentagens.
   - "Existe diagnóstico" quer dizer que há resultado no estado do cliente.
   - Não é preciso partilhar o resultado por link.
5. **Medição.**
   - Os eventos saem do cliente pela rota pública já existente `/api/funnel-event` (validação estrita e limite por IP). Leva-se um `visitorId` anónimo guardado no `localStorage`.
   - Cada evento de etapa é enviado uma vez por visitante e sessão. Os eventos do vídeo (25/50/75/100) também só disparam uma vez.
   - **No Meta:**
     - `vsl_play` → `ViewContent`;
     - `lead_submit` → `Lead` (pixel e CAPI, com deduplicação por `event_id`, como hoje);
     - `result_view` → `ViewContent` com o nome do produto.
   - `InitiateCheckout` e `Purchase` ficam como estão no checkout.
   - Os eventos do Meta do funil antigo que deixam de existir são retirados, para não contar a dobrar.
6. **O lead usa a mesma rota e o mesmo formato de hoje** (`/api/leads`), mais a fuga principal. A recuperação lê os mesmos campos e não muda.
7. **Textos e vídeo provisórios.**
   - Os textos provisórios são coerentes com a promessa e não têm números de resultado inventados.
   - O vídeo provisório é um MP4 curto (≤ 2 MB) gerado com a mesma identidade, que pode ir para o git.
   - As pré-visualizações do branch são públicas mas não estão ligadas a lado nenhum. Mesmo assim, não levam alegações que não usaríamos em produção.
8. **Afinações do vídeo no admin.**
   - O segundo em que o botão aparece e o URL de cada versão do vídeo ficam no mesmo mapa de conteúdos do admin (`getFunnelContentMap("mensagem")`).
   - A escolha entre 720p e 480p é automática e não é configurável.

## O que fica para quem constrói

- **Organização de código:** estrutura de componentes e de ficheiros, e como partilhar o estado (Zustand já existe).
- **Ficheiros do vídeo:** se ficam em `public/` ou no Vercel Blob.
- **Compras antigas:** como distinguir as de antes da troca de produto (ver "Produto e entrega").
- **Textos provisórios** de cada ecrã até o método estar escrito. Devem ser coerentes com a promessa aprovada.
- **Testes:**
  - o motor de fugas;
  - os redirecionamentos com UTM/`ref`;
  - a escolha do produto e da entrega para checkouts novos e antigos;
  - os eventos de medição.
