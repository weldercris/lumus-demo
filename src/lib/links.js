// Separa o texto em pedaços: { text } ou { text, href }. Só http, https e www viram link
const LINK = /(?<![\w@./-])(?:https?:\/\/|www\.)[^\s<>"“”]+/gi;

export function splitLinks(body) {
  const parts = []; let from = 0;
  for (const { 0: found, index } of body.matchAll(LINK)) {
    let text = found;
    // Pontuação do fim é da frase; parêntese só fica se foi aberto dentro do endereço
    for (;;) {
      const end = text.at(-1);
      if (/[.,;:!?'’*…\]}]/.test(end) || (end === ')' && text.split(')').length > text.split('(').length)) text = text.slice(0, -1);
      else break;
    }
    const href = /^www\./i.test(text) ? `https://${text}` : text;
    if (!/^https?:\/\/[\p{L}\d[]/iu.test(href) || /^www\.?$/i.test(text)) continue;
    if (index > from) parts.push({ text: body.slice(from, index) });
    parts.push({ text, href }); from = index + text.length;
  }
  if (from < body.length) parts.push({ text: body.slice(from) });
  return parts;
}
