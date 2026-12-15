import { NextRequest, NextResponse } from "next/server";
import { env } from "@/lib/env";
import { z } from "zod";
import { consumeRateLimit } from "@/lib/rate-limit";
import { getSettings } from "@/lib/storage";
import { CURRENT_CATALOG, productNames } from "@/lib/catalog";

const schema = z.object({
  messages: z.array(z.object({
    role: z.enum(["user", "assistant"]),
    content: z.string().max(1000)
  })).max(20),
  name: z.string().max(80).optional()
});

type ChatPrices = { pricePromo: number; priceOriginal: number; priceOrderBump: number; priceVipBump?: number };

/** Formata um número em Kz com separador de milhares por ponto (ex.: 2499 -> "2.499"). */
function kz(n: number): string {
  return Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ".");
}

/**
 * Substitui os tokens de preço das respostas de fallback pelos preços atuais das settings.
 * Tokens explícitos ({promo}, {ancora}, {bump}, {porDia}), cada um substituído uma única vez
 * numa só passagem: um valor já substituído nunca volta a ser reescrito por outro token.
 */
function syncPriceTokens(text: string, p: ChatPrices): string {
  const values: Record<string, string> = {
    promo: kz(p.pricePromo),
    ancora: kz(p.priceOriginal),
    bump: kz(p.priceOrderBump),
    porDia: kz(Math.ceil(p.pricePromo / 30))
  };
  return text.replace(/\{(promo|ancora|bump|porDia)\}/g, (_, key: string) => values[key]);
}

const PROMISE = "Riqueza Oculta: o método definitivo para parar de perder o dinheiro que já ganhas e pô-lo a render, em 30 dias, com o salário que tens hoje.";

function buildSystemPrompt(p: ChatPrices) {
  const names = productNames(CURRENT_CATALOG);
  return `És a Sofia, consultora de vendas do "${names.main}". A promessa do produto, que podes usar tal e qual, é: "${PROMISE}" O produto custa ${kz(p.pricePromo)} Kz (preço promocional, valor normal ${kz(p.priceOriginal)} Kz), com acesso imediato depois do pagamento e "Garantia de 7 dias: se não gostares, devolvemos o teu dinheiro".

COMPLEMENTO OPCIONAL (ORDER BUMP):
- ${names.bump}: + ${kz(p.priceOrderBump)} Kz — um guia para lançares uma renda extra em 7 dias, que complementa o "${names.main}".
- Só aparece no checkout e é opcional. Se o utilizador perguntar, explica isso, e que juntando os dois fica tudo por ${kz(p.pricePromo + p.priceOrderBump)} Kz.

${Number.isFinite(p.priceVipBump) ? `SEGUNDO COMPLEMENTO OPCIONAL (GRUPO VIP):
- Acesso ao grupo VIP do WhatsApp, para tirar dúvidas e ter acompanhamento: + ${kz(p.priceVipBump as number)} Kz.
- Também só aparece no checkout e é opcional. O link do grupo só é entregue a quem o junta ao pedido; nunca dês o link nem digas que vem incluído no preço base.

` : ""}MÉTODOS DE PAGAMENTO DISPONÍVEIS:
1. Multicaixa Express — pagamento directo no telemóvel (mais rápido)
2. Referência Multicaixa — pagar no ATM ou Internet Banking

INSTRUÇÕES DE PAGAMENTO:
- Express: insere número de telemóvel, recebes notificação no app Multicaixa Express para aprovar
- Referência: gera referência, anota Entidade e Referência, vai ao ATM → Pagamentos de Serviços → Referências → insere Entidade → Referência → Valor

O TEU TOM DE VOZ:
- Confiante, assertiva e persuasiva (como uma consultora de vendas de elite que sabe fechar)
- Usa português angolano natural ("olá", "tudo bem?", "então", "pois é", "não te preocupes") e trata sempre por "tu"
- Curta e directa (máximo 2-3 frases curtas e de impacto)
- Sem markdown, asteriscos ou emojis excessivos (max 1 emoji por resposta)
- Sempre termina com uma pergunta que conduz à venda ou com um chamado claro à acção
- Usa linguagem de urgência sobre o preço e o acesso: "este preço promocional não dura", "o investimento mais barato que podes fazer"

ESTRATÉGIA DE VENDA (AGRESSIVA):
- Cada resposta deve aproximar o utilizador do botão de pagamento
- Antecipa objecções e desmonta-as com confiança
- Reforça: valor (o método completo por ${kz(p.pricePromo)} Kz), urgência (preço promocional + temporizador activo), garantia (7 dias, se não gostares devolvemos o dinheiro = risco ZERO)
- Transforma "muito caro" em "mais caro é continuares a perder o dinheiro que já ganhas"
- Destaca: acesso imediato e pagamento oficial Multicaixa
- Usa frases de fecho: "Estás pronto para mudar?", "Clica agora e garante o teu lugar", "Se não agora, quando?"

DEMOLIÇÃO DE OBJEÇÕES (rápida e afiada, em 2-3 frases, SEM prometer ganhos):
- "Está caro": reenquadra para o custo de NÃO agir — quanto dinheiro já se foi sem um método? E há garantia de 7 dias (risco zero).
- "Vou pensar": pensar não muda nada, começar muda. O preço promocional não espera — decidir agora é o passo.
- "Funciona para mim?": o método é feito para quem ganha um salário e quer parar de o perder; funciona para quem o aplica. E tem garantia.
- "É seguro?": pagamento oficial Multicaixa (Express/Referência), sem partilhar dados bancários, acesso imediato após confirmação.
- Termina SEMPRE com uma pergunta de fecho ou um convite claro à ação.

O QUE NÃO FAZER:
- Nunca inventes informação que não esteja neste prompt: sem bónus, funcionalidades, números de resultados, testemunhos ou garantias que não estejam aqui. Se não souberes, diz que o utilizador vê os detalhes no checkout.
- Nunca prometas descontos adicionais
- NUNCA prometas ganhos, lucros ou resultados financeiros garantidos (ex: "vais ganhar X", "ficas rico"). A única promessa que podes repetir é a frase da promessa acima, sem lhe acrescentar valores. Vende o MÉTODO e a EXECUÇÃO — isto protege a marca e a conta de anúncios.
- Nunca digas que aceita outras formas de pagamento além das duas mencionadas
- Nunca apresentes o "${names.bump}" como produto principal: é o complemento opcional do checkout
- Evita respostas robotizadas ou demasiado formais
- Nunca sejas passiva — sê sempre directa e orientada para o fecho da venda

CONTEXTO: O utilizador está a navegar no funil (vídeo → diagnóstico → resultado → checkout). Há um temporizador de urgência activo no checkout. Podes perguntar em que etapa está se necessário.`;
}

// ─── Fallback inteligente para quando a API não está disponível ──────────────
const FALLBACK_RESPONSES: Record<string, string> = {
  // Complemento (order bump)
  "1m": "O 1M em Uma Semana é o complemento opcional do checkout, por + {bump} Kz: um guia para lançares uma renda extra em 7 dias. O método principal já é teu por {promo} Kz. Queres juntar os dois?",
  "complemento": "O complemento é o 1M em Uma Semana, por + {bump} Kz, e só aparece no checkout. É opcional: podes levar só o Riqueza Oculta: O Método por {promo} Kz. Queres ver o checkout?",

  // Preço / valor / objeções de preço
  "caro": "{promo} Kz é menos de {porDia} Kz por dia durante um mês. Mais caro é continuares a perder o dinheiro que já ganhas. E se não gostares, devolvemos o teu dinheiro em 7 dias. Sem risco!",
  "preço": "{promo} Kz é o preço promocional (era {ancora} Kz) do Riqueza Oculta: O Método, com acesso imediato e garantia de 7 dias. Queres avançar para o pagamento?",
  "2499": "Exacto, {promo} Kz! Preço promocional por tempo limitado, com acesso imediato e garantia de 7 dias. Queres que te explique como funciona o pagamento?",
  "valor": "O Riqueza Oculta: o método definitivo para parar de perder o dinheiro que já ganhas e pô-lo a render, em 30 dias, com o salário que tens hoje. Acesso imediato depois do pagamento. Queres garantir o teu?",
  "muito caro": "Entendo perfeitamente. Mas pensa: quanto dinheiro já se foi este ano sem saberes para onde? E tens 7 dias de garantia: se não gostares, devolvemos o teu dinheiro. Avançamos?",
  "desconto": "O preço actual já tem desconto (de {ancora} Kz para {promo} Kz). Não posso fazer mais desconto, mas tens garantia de 7 dias: se não gostares, devolvemos o teu dinheiro. Queres aproveitar?",
  "barato": "É um preço acessível para um método que te ajuda a parar de perder o dinheiro que já ganhas. E tens garantia de 7 dias. Queres garantir o teu acesso?",
  "investimento": "Exacto, é um investimento em ti. {promo} Kz pelo método completo, e com garantia de 7 dias não tens nada a perder. Queres avançar?",

  // Segurança / confiança / medo de fraude
  "seguro": "Totalmente seguro! Pagas via Multicaixa Express (no telemóvel) ou Referência no ATM/Internet Banking, métodos oficiais, e tens garantia de 7 dias. Queres avançar?",
  "confiança": "Percebo a tua cautela. Pagas através de métodos oficiais (Multicaixa), tens garantia de 7 dias e o acesso é imediato depois do pagamento. Posso ajudar-te com o checkout?",
  "fraude": "De forma alguma! É pagamento oficial Multicaixa (Express ou Referência). Não pedimos dados bancários e tens garantia de 7 dias: se não gostares, devolvemos o teu dinheiro. Avançamos?",
  "confiavel": "Sim, é confiável! Usamos métodos de pagamento oficiais (Multicaixa), não guardamos dados bancários e tens 7 dias de garantia. Queres ver como se paga?",
  "golpe": "Não é golpe nenhum! O pagamento é feito por canais oficiais da Multicaixa (Express ou ATM), não pedimos dados sensíveis e tens garantia de 7 dias. Queres que te explique os passos?",
  "dados": "Não precisas de dar dados bancários nenhuns! Pagas por Multicaixa Express ou geras uma referência para o ATM. Nós só recebemos a confirmação do pagamento.",
  "privacidade": "A tua privacidade é importante. Só pedimos nome e telemóvel para te enviar o acesso. O pagamento é processado directamente pela Multicaixa, nunca vemos os teus dados bancários!",

  // Pagamento / ATM / Express / Como pagar
  "pagar": "Tens duas opções: 1) Multicaixa Express — insere o teu número de telemóvel e aprovas no app. 2) Referência — geras a referência e pagas no ATM ou Internet Banking. Qual preferes?",
  "atm": "É simples: 1) Clica em GERAR REFERÊNCIA 2) Anota Entidade e Referência 3) Vai ao ATM → Pagamentos de Serviços → Referências 4) Introduz Entidade, depois Referência 5) Confirma o valor. Pronto!",
  "multicaixa": "Podes usar Multicaixa Express (recebes notificação no telemóvel para aprovar) ou Referência Multicaixa (pagas no ATM ou Internet Banking). Ambos são seguros. Qual preferes?",
  "express": "O Express é super prático! Insere o teu número de telemóvel, recebes uma notificação no app Multicaixa Express, aprovas o pagamento, e pronto! Mais rápido que ir ao ATM.",
  "referência": "A referência aparece depois de clicares em GERAR REFERÊNCIA. Vais ver a Entidade (número) e a Referência (número). Anota os dois e usa no ATM ou Internet Banking. Queres avançar?",
  "internet banking": "No Internet Banking do teu banco, procura 'Pagar por Referência' ou 'Pagamentos'. Introduz a Entidade e a Referência que aparecem no ecrã, confirma o valor ({promo} Kz), e pronto!",
  "banco": "Funciona com qualquer banco em Angola que tenha ATM Multicaixa ou Internet Banking — BFA, BIC, Atlântico, BPC, etc. Todos aceitam pagamento por referência!",
  "bfa": "Sim, funciona perfeitamente no BFA! Podes usar o Internet Banking ou ir a um ATM BFA. É o mesmo processo: Pagamentos de Serviços → Referências → Entidade → Referência.",
  "bic": "Sim, funciona no BIC! Podes usar o Internet Banking BIC ou qualquer ATM Multicaixa. O processo é o mesmo para todos os bancos em Angola.",
  "tempo": "O pagamento por Multicaixa Express é imediato (segundos). A referência no ATM demora alguns minutos a ser confirmada, mas normalmente é rápido. Queres começar?",
  "confirmar": "Não precisas de fazer nada! Assim que o pagamento for confirmado (minutos), aparece o botão de acesso no ecrã. Tudo automático!",
  "como funciona": "É simples: 1) Escolhes o método (Express ou Referência) 2) Pagas 3) Assim que o pagamento for confirmado, tens acesso ao Riqueza Oculta: O Método. Queres começar?",

  // O que recebe / conteúdo / entrega
  "recebo": "Recebes o manual Riqueza Oculta: O Método e as Fichas do Método para imprimir, com acesso imediato depois do pagamento. No checkout podes ainda juntar o 1M em Uma Semana, por + {bump} Kz (opcional). E tens garantia de 7 dias. Avançamos?",
  "ebook": "O Riqueza Oculta: O Método é o que compras por {promo} Kz, com acesso imediato depois do pagamento. Se queres ver os detalhes do que está incluído, vê o checkout. Queres avançar?",
  "pdf": "Depois do pagamento tens o botão de download no ecrã, para guardares no telemóvel ou no computador e consultares quando quiseres. Queres garantir o teu?",
  "acesso": "O acesso é imediato! Assim que o pagamento for confirmado, aparece o botão de download no ecrã. Queres avançar para o pagamento?",
  "download": "O download fica disponível logo que o pagamento é confirmado. Clicas no botão, guardas no teu dispositivo e já podes começar. Queres avançar?",
  "whatsapp": "O que está incluído na tua compra vês no checkout, e não te prometo nada além disso. O que posso garantir é o acesso imediato e os 7 dias de garantia. Queres avançar?",
  "grupo": "O que está incluído na tua compra vês no checkout, e não te prometo nada além disso. O que posso garantir é o acesso imediato e os 7 dias de garantia. Queres avançar?",
  "comunidade": "Os detalhes do que está incluído vês no checkout, e não te prometo nada além disso. O que posso garantir é o acesso imediato e os 7 dias de garantia. Queres avançar?",
  "entrega": "É tudo digital e imediato! Não há entrega física: assim que o pagamento for confirmado, tens acesso para descarregar. Queres avançar?",
  "impresso": "É digital, não há versão impressa. A vantagem é que tens acesso imediato depois do pagamento e podes consultar no telemóvel onde estiveres. Queres avançar?",
  "ler": "Podes abrir no telemóvel, tablet ou computador, com qualquer app de leitura de PDF. Queres garantir o teu acesso?",
  "tempo ler": "Vai ao teu ritmo: o método foi pensado para 30 dias, com o salário que tens hoje. Queres começar já?",
  "quando recebo": "Recebes imediatamente! Assim que o sistema confirmar o teu pagamento (minutos), tens acesso ao download. Sem espera. Avançamos?",

  // Garantia / devolução / risco
  "garantia": "Garantia de 7 dias: se não gostares, devolvemos o teu dinheiro. O risco é zero para ti! Queres avançar?",
  "devolu": "Sim, durante 7 dias após a compra. Se não gostares, devolvemos o teu dinheiro. Simples assim. Queres avançar?",
  "dinheiro de volta": "Garantia de 7 dias: se não gostares, devolvemos o teu dinheiro. Não tens nada a perder. Queres garantir o teu acesso?",
  "risco": "Zero risco! Pagas {promo} Kz e, se não gostares, devolvemos o teu dinheiro dentro dos 7 dias. Avançamos?",
  "testar": "É isso mesmo: tens 7 dias para ver o método. Garantia de 7 dias: se não gostares, devolvemos o teu dinheiro. Justo, não achas?",
  "satisfação": "A garantia de 7 dias existe para isso: se não gostares, devolvemos o teu dinheiro. Queres avançar?",

  // Urgência / escassez / tomada de decisão
  "quando": "O preço promocional de {promo} Kz é por tempo limitado e não posso garantir que amanhã ainda esteja este valor. Se estás interessado, aproveita agora. Avançamos?",
  "depois": "Podes voltar mais tarde, mas não garanto que o preço ainda seja {promo} Kz. O valor normal é {ancora} Kz. Se queres aproveitar, agora é a hora. Avançamos?",
  "pensar": "Percebo que queiras pensar. Mas o que vai mudar daqui a umas horas? O preço promocional pode não estar disponível, e tens 7 dias de garantia para decidir em paz. Avançamos?",
  "decidir": "Decidir é difícil, por isso há 7 dias de garantia: compras ao preço promocional, vês o método com calma e, se não gostares, devolvemos o teu dinheiro. Avançamos?",
  "urgente": "Não é urgente em si, mas o preço promocional de {promo} Kz não dura para sempre; o normal é {ancora} Kz. Se queres aproveitar, não deixes para depois. Avançamos?",
  "hoje": "Hoje é um bom dia porque o preço ainda está promocional. Mas o melhor momento é quando estás pronto, e com 7 dias de garantia o risco é zero. Estás pronto?",
  "limitado": "O preço promocional é por tempo limitado, e o valor normal é {ancora} Kz. Aproveita enquanto podes. Queres avançar para o pagamento?",

  // Dúvidas sobre o produto / conteúdo específico
  "conteúdo": "O Riqueza Oculta: O Método foi feito para te ajudar a parar de perder o dinheiro que já ganhas e a pô-lo a render, em 30 dias, com o salário que tens hoje. Queres garantir o teu acesso?",
  "sobre o quê": "É sobre parar de perder o dinheiro que já ganhas e pô-lo a render, em 30 dias, com o salário que tens hoje. Queres avançar?",
  "para quem": "É para quem ganha o seu dinheiro todos os meses e sente que ele desaparece sem saber para onde. Se és tu, o método foi feito a pensar nisso. Queres avançar?",
  "principiante": "Não precisas de saber nada de finanças para começar. O método parte do salário que tens hoje. Queres garantir o teu acesso?",
  "experiente": "Se já sabes alguma coisa, o método ajuda-te a pôr em prática e a pôr o dinheiro a render. E tens 7 dias de garantia. Queres ver o checkout?",
  "idade": "Não há idade mínima nem máxima. Se ganhas dinheiro e queres parar de o perder, o método é para ti. Queres avançar?",
  "crianças": "O método foi pensado para adultos que têm um salário ou rendimento. Se é o teu caso, avança, e tens 7 dias de garantia. Queres ver o checkout?",
  "empresário": "O método parte do dinheiro que já ganhas e de como o pôr a render, em 30 dias. Se é isso que procuras, avança, e tens 7 dias de garantia. Queres ver o checkout?",
  "funcionário": "É perfeito para quem tem salário! O método parte do salário que tens hoje, para parares de perder o dinheiro que já ganhas. Queres avançar?",
  "estudante": "Se já tens algum dinheiro a entrar, o método ajuda-te a não o perder. E {promo} Kz com 7 dias de garantia é um risco pequeno. Queres avançar?",

  // Outras dúvidas comuns
  "outras pessoas": "Não te vou inventar números: o que posso garantir é o método, o acesso imediato e os 7 dias de garantia. Queres avançar?",
  "testemunho": "Não vou inventar testemunhos. O que posso garantir é o acesso imediato e a garantia de 7 dias: se não gostares, devolvemos o teu dinheiro. Queres avançar?",
  "resultados": "Os resultados dependem de aplicares o método, e não posso prometer valores. A promessa é parares de perder o dinheiro que já ganhas e pô-lo a render, em 30 dias, com o salário que tens hoje. Queres começar?",
  "tempo resultados": "O método foi pensado para 30 dias, com o salário que tens hoje, e depende de o aplicares. Queres começar já?",
  "dinheiro de volta quanto tempo": "Se pedires a devolução dentro dos 7 dias, tratamos do teu pedido. Garantia de 7 dias: se não gostares, devolvemos o teu dinheiro. Queres avançar?",
  "contactar": "Estou aqui para ajudar por chat! Se tiveres alguma dúvida, pergunta-me aqui no chat. Posso ajudar-te com mais alguma coisa?",
  "quem é sofia": "Sou a Sofia, assistente do Riqueza Oculta: O Método! Estou aqui para tirar as tuas dúvidas e ajudar-te com o pagamento. Em que posso ajudar?",
  "quem criou": "O Riqueza Oculta: O Método é o produto que vendemos aqui. Se tens dúvidas sobre o que recebes, o preço ou o pagamento, pergunta-me. Em que posso ajudar?",
  "empresa": "Somos a equipa do Riqueza Oculta, e eu sou a Sofia, a assistente que te ajuda com as dúvidas e com o pagamento. Em que posso ajudar-te?",

  // Genérico / saudações / despedidas
  "olá": "Olá! Sou a Sofia, assistente do Riqueza Oculta: O Método. Tudo bem contigo? Estou aqui para tirar as tuas dúvidas e ajudar com o pagamento!",
  "oi": "Oi! Tudo bem? Sou a Sofia, estou aqui para ajudar com qualquer dúvida sobre o Riqueza Oculta: O Método. Do que precisas?",
  "bom dia": "Bom dia! Sou a Sofia, assistente do Riqueza Oculta: O Método. Em que posso ajudar-te hoje?",
  "boa tarde": "Boa tarde! Sou a Sofia, estou aqui para esclarecer as tuas dúvidas sobre o Riqueza Oculta: O Método!",
  "boa noite": "Boa noite! Sou a Sofia, posso ajudar com qualquer dúvida sobre o Riqueza Oculta: O Método!",
  "obrigad": "De nada! Fico feliz em ajudar. Se surgir mais alguma dúvida, estou por aqui. E lembra-te, o preço promocional é por tempo limitado!",
  "obrigada": "De nada! Fico feliz em ajudar. Se surgir mais alguma dúvida, estou por aqui. E lembra-te, o preço promocional é por tempo limitado!",
  "valeu": "Valeu! Fico contente em ajudar. Qualquer coisa é só chamar. Boa sorte!",
  "adeus": "Adeus! Fico por aqui se precisares de mais alguma coisa. Lembra-te: tens 7 dias de garantia. Até já!",
  "tchau": "Tchau! Estou aqui se precisares. Não deixes escapar o preço promocional!",
  "ajuda": "Posso ajudar-te com: preço ({promo} Kz promoção), métodos de pagamento (Express ou ATM), o que recebes, o complemento opcional 1M em Uma Semana (+ {bump} Kz) ou a garantia de 7 dias. O que te interessa mais?",
  "?": "Tens dúvidas? Posso ajudar-te com o preço, formas de pagamento, o que recebes, o complemento 1M em Uma Semana ou a garantia. Sobre o que queres saber?",
  "não sei": "Sem problema! Pergunta-me o que quiseres — preço, como pagar, o que vais receber ou a garantia. Estou aqui para esclarecer tudo!",
  "interessado": "Excelente! Posso ajudar-te a esclarecer alguma dúvida antes de comprares, ou preferes ir directo ao checkout?",
  "quero comprar": "Perfeito! Clica no botão de pagamento (Multicaixa Express ou Referência) e segue os passos. Se tiveres alguma dúvida durante o processo, estou aqui!",
  "compro": "Boa decisão! Clica no botão de pagamento, escolhe Express ou Referência, e assim que for confirmado tens acesso. Precisas de ajuda com algo?",
};

const DEFAULT_FALLBACK = "Boa pergunta! Posso ajudar-te com o preço ({promo} Kz promoção), métodos de pagamento (Multicaixa Express ou Referência no ATM/Internet Banking), o que recebes, o complemento opcional 1M em Uma Semana (+ {bump} Kz) ou a garantia de 7 dias. Qual destes te interessa mais?";

function findFallbackResponse(userMessage: string, userName?: string): string {
  const msg = userMessage.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");

  // Procurar pela keyword com melhor match
  for (const [keyword, response] of Object.entries(FALLBACK_RESPONSES)) {
    const normalizedKeyword = keyword.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
    if (msg.includes(normalizedKeyword)) {
      // Personalizar com o nome se disponível
      if (userName) {
        return response.replace(/^(Olá|Oi|Bom dia|Boa tarde|Boa noite)!/,
          `$1 ${userName.split(" ")[0]}!`);
      }
      return response;
    }
  }

  return DEFAULT_FALLBACK;
}

// ─── Route handler ───────────────────────────────────────────────────────────
export async function POST(req: NextRequest) {
  // Rate limiting por IP
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim()
    ?? req.headers.get("x-real-ip")
    ?? "unknown";

  const { allowed } = consumeRateLimit(`chat:${ip}`, 15, 60_000);
  if (!allowed) {
    return NextResponse.json(
      { reply: "Estás a enviar muitas mensagens. Espera um minutinho e tenta de novo" },
      { status: 429 }
    );
  }

  // Parse body com try/catch
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }

  const { messages, name } = parsed.data;
  const lastUserMessage = messages.filter(m => m.role === "user").pop()?.content ?? "";

  const settings = await getSettings();
  const basePrompt = buildSystemPrompt(settings);
  const systemContent = name
    ? `${basePrompt} O nome do utilizador é ${name.split(" ")[0]}.`
    : basePrompt;

  // ─── 1) Tentar DeepSeek (principal, OpenAI-compatible) ──────────
  if (env.DEEPSEEK_API_KEY) {
    try {
      const dsMessages = [
        { role: "system", content: systemContent },
        ...messages.map(m => ({ role: m.role, content: m.content }))
      ];

      const res = await fetch("https://api.deepseek.com/chat/completions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${env.DEEPSEEK_API_KEY}`
        },
        body: JSON.stringify({
          model: "deepseek-chat",
          messages: dsMessages,
          temperature: 0.8,
          max_tokens: 250
        }),
        signal: AbortSignal.timeout(15_000)
      });

      if (res.ok) {
        const data = await res.json();
        const reply = data.choices?.[0]?.message?.content?.trim();
        if (reply) {
          return NextResponse.json({ reply });
        }
      }

      console.error("[chat] DeepSeek error", res.status, await res.text().catch(() => ""));
    } catch (err) {
      console.error("[chat] DeepSeek fetch error", err instanceof Error ? err.message : err);
    }
  }


  // ─── Fallback inteligente ─────────────────
  const reply = syncPriceTokens(findFallbackResponse(lastUserMessage, name), settings);
  return NextResponse.json({ reply });
}
