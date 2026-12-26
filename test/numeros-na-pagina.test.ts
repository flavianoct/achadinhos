import assert from 'node:assert/strict';
import { test } from 'node:test';
import { comNumeros } from '../src/blog.ts';

const botao = (link: string) => `<a class="botao" href="${link}" target="_blank" rel="nofollow sponsored noopener">Ver</a>`;

test('números: cada produto da página leva o seu número junto com ela, sem baixar a lista toda', () => {
  const html = `<html><head></head><body>${botao('https://loja/a?x=1&amp;y=2')}${botao('https://loja/b')}${botao('https://loja/b')}<a href="https://outro">fora</a></body></html>`;
  const pedidos: string[] = [];
  const r = comNumeros(html, (l) => { pedidos.push(l); return l.endsWith('b') ? 102 : 101; });
  assert.deepEqual(JSON.parse(/id="numeros-da-pagina">(.*?)<\/script>/.exec(r)![1]!), { 'https://loja/a?x=1&y=2': 101, 'https://loja/b': 102 });
  assert.ok(!pedidos.includes('https://outro'), 'só botão de loja ganha número');
  assert.equal(comNumeros('<head></head>', () => 1), '<head></head>', 'página sem produto não muda');
});
