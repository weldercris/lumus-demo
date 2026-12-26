import test from 'node:test';
import assert from 'node:assert/strict';
import { newAddress } from '../src/lib/moved.js';

test('endereço antigo leva ao novo, na mesma tela', () => {
  assert.equal(newAddress(new URL('https://seu-app.vercel.app/mensagens?com=1#a')), 'https://seu-app-novo.vercel.app/mensagens?com=1#a');
  assert.equal(newAddress(new URL('https://seu-app.vercel.app/oauth/consent?authorization_id=x')), 'https://seu-app-novo.vercel.app/oauth/consent?authorization_id=x');
  assert.equal(newAddress(new URL('https://seu-app-novo.vercel.app/')), '');
  assert.equal(newAddress(new URL('http://localhost:5173/')), '');
});
