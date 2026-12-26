import test from 'node:test';
import assert from 'node:assert/strict';
import { audioText, audioUrl, clock, extOf, micError, pickType } from '../src/lib/audio.js';

test('formato: MP4 quando dá, WebM de reserva', () => {
  assert.equal(pickType(() => true), 'audio/mp4;codecs=mp4a.40.2');
  assert.equal(pickType((t) => t === 'audio/mp4'), 'audio/mp4');
  assert.equal(pickType((t) => t.includes('webm')), 'audio/webm;codecs=opus');
  assert.equal(pickType(() => false), '');
  assert.equal(extOf('audio/mp4;codecs=mp4a.40.2'), 'm4a');
  assert.equal(extOf('audio/webm; codecs=opus'), 'webm');
  assert.equal(extOf('video/mp4'), undefined);
});
test('tempo e texto do aviso', () => {
  assert.equal(clock(0), '0:00');
  assert.equal(clock(9.9), '0:09');
  assert.equal(clock(300), '5:00');
  assert.equal(audioText(72), 'Áudio (1:12)');
  assert.match(micError({ name: 'NotAllowedError' }), /bloqueado/);
  assert.match(micError(new Error('xis')), /xis/);
});
test('baixa uma vez só, e tenta de novo se falhou', async () => {
  let n = 0;
  const get = async () => { n++; if (n === 1) throw new Error('sem internet'); return new Blob(['x']); };
  await assert.rejects(audioUrl('p', get));
  const url = await audioUrl('p', get);
  assert.equal(await audioUrl('p', get), url);
  assert.equal(n, 2);
});
