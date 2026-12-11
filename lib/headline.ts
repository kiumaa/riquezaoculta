export type HeadlinePart = { text: string; highlight: boolean };

/**
 * Divide o título editável da landing em partes normais e destacadas.
 * - Com `*asteriscos*`, destaca o que estiver entre eles (os asteriscos não aparecem).
 * - Sem asteriscos, destaca a última frase: o que vem depois do último "…", "...", " — " ou ",".
 * - Sem nenhum separador, devolve o texto inteiro sem destaque.
 */
export function splitHeadline(text: string): HeadlinePart[] {
  if (/\*[^*]+\*/.test(text)) {
    const parts: HeadlinePart[] = [];
    text.split(/(\*[^*]+\*)/).forEach(chunk => {
      if (!chunk) return;
      const marked = /^\*[^*]+\*$/.test(chunk);
      parts.push({ text: marked ? chunk.slice(1, -1) : chunk, highlight: marked });
    });
    return parts;
  }

  let cut = -1;
  for (const sep of ["…", "...", " — ", ","]) {
    const i = text.lastIndexOf(sep);
    if (i >= 0) cut = Math.max(cut, i + sep.length);
  }
  const head = cut > 0 ? text.slice(0, cut) : "";
  const tail = cut > 0 ? text.slice(cut).trimStart() : "";
  if (!tail) return [{ text, highlight: false }];
  return [
    { text: head.endsWith(" ") ? head : `${head} `, highlight: false },
    { text: tail, highlight: true }
  ];
}

export type HeadlineWord = { word: string; highlight: boolean; space: boolean };

/**
 * Palavras do título para a entrada animada palavra a palavra.
 * `space` diz se vem um espaço depois da palavra (as partes podem cortar a meio de uma frase).
 */
export function headlineWords(text: string): HeadlineWord[] {
  const words: HeadlineWord[] = [];
  for (const part of splitHeadline(text)) {
    const tokens = part.text.split(/(\s+)/);
    for (const tok of tokens) {
      if (!tok) continue;
      if (/^\s+$/.test(tok)) {
        if (words.length) words[words.length - 1].space = true;
        continue;
      }
      words.push({ word: tok, highlight: part.highlight, space: false });
    }
  }
  return words;
}
