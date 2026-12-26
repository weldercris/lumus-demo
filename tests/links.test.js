import test from 'node:test';
import assert from 'node:assert/strict';
import { splitLinks } from '../src/lib/links.js';

const hrefs = (s) => splitLinks(s).filter((p) => p.href).map((p) => p.href);

test('endereço vira link e o texto em volta não se perde', () => {
  const s = 'olha https://exemplo.com/a?b=1#c, e www.exemplo.com.\nviu?';
  assert.deepEqual(hrefs(s), ['https://exemplo.com/a?b=1#c', 'https://www.exemplo.com']);
  assert.equal(splitLinks(s).map((p) => p.text).join(''), s);
  assert.deepEqual(splitLinks('https://exemplo.com'), [{ text: 'https://exemplo.com', href: 'https://exemplo.com' }]);
});
test('parêntese da frase fica fora e o do endereço fica dentro', () => {
  assert.deepEqual(hrefs('(https://exemplo.com) https://exemplo.com/a_(b)'), ['https://exemplo.com', 'https://exemplo.com/a_(b)']);
});
test('texto comum, e-mail e outros esquemas não viram link', () => {
  for (const s of ['oi.tudo bem?', 'ana@www.exemplo.com', 'javascript:alert(1)', 'www.', 'www...', 'https://', 'https://...', '']) assert.deepEqual(hrefs(s), [], s);
});
