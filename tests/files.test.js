import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// files.js usa o api.js, que só existe com o Vite: aqui entram só as partes puras
const src = readFileSync(new URL('../src/lib/files.js', import.meta.url), 'utf8').replace(/^import .*api\.js';$/m, '');
const { TYPES, fileText, fitName, isImage, kindOf, pastedFiles, sizeText } = await import(`data:text/javascript,${encodeURIComponent(src)}`);
const file = (name, type = '', size = 10) => ({ name, type, size });

test('formato: foto vira JPG, documento mantém, o resto é recusado', () => {
  assert.equal(kindOf(file('a.PNG', 'image/png')), 'jpg');
  assert.equal(kindOf(file('IMG_1.HEIC')), 'jpg');
  assert.equal(kindOf(file('a.gif', 'image/gif')), 'gif');
  assert.equal(kindOf(file('Conta.PDF', 'application/pdf')), 'pdf');
  assert.equal(kindOf(file('gastos.csv', 'application/vnd.ms-excel')), 'csv');
  assert.throws(() => kindOf(file('pagina.html', 'text/html')), /formato aceito/);
  assert.throws(() => kindOf(file('sem-ponto')), /formato aceito/);
  assert.throws(() => kindOf(file('a.pdf', 'application/pdf', 0)), /vazio/);
});
test('nome, texto do aviso e tamanho', () => {
  assert.equal(fitName('foto.png', 'jpg'), 'foto.jpg');
  assert.equal(fitName('conta de luz.v2.pdf', 'pdf'), 'conta de luz.v2.pdf');
  assert.equal(fitName(`${'a'.repeat(300)}.docx`, 'docx').length, 195);
  assert.equal(fileText('x/y.jpg', 'foto.jpg'), 'Foto');
  assert.equal(fileText('x/y.pdf', 'conta.pdf'), 'Documento: conta.pdf');
  assert.ok(isImage('a/b.gif') && !isImage('a/b.pdf'));
  assert.equal(sizeText(10), '1 KB');
  assert.equal(sizeText(1.5 * 1024 * 1024), '1,5 MB');
});
test('colar: arquivo entra, texto com imagem junto continua texto', () => {
  const data = (text, files) => ({ files, getData: () => text });
  assert.equal(pastedFiles(data('', [1, 2])).length, 2);
  assert.equal(pastedFiles(data('A1\tB1', [1])).length, 0);
  assert.equal(pastedFiles(undefined).length, 0);
});
test('os formatos da tela são os mesmos do banco', () => {
  const sql = readFileSync(new URL('../supabase/migrations/033_files.sql', import.meta.url), 'utf8');
  Object.values(TYPES).forEach((t) => assert.ok(sql.includes(`'${t}'`), t));
  const re = new RegExp(`^x${sql.match(/\\\.\(jpg[^$]+\$/)[0]}`);
  Object.keys(TYPES).forEach((x) => assert.match(`x.${x}`, re));
});
