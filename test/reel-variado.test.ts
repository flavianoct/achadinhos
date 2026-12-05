import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fichaDaOferta, variacaoDoReel } from '../src/remotion.ts';
import type { OfertaAvaliada } from '../src/types.ts';

test('variacaoDoReel: a mesma chave dá a mesma edição; chaves diferentes trocam enquadramento, corte e câmera', () => {
  assert.deepEqual(variacaoDoReel('reel-2026-12-05-19'), variacaoDoReel('reel-2026-12-05-19'));
  const edicoes = Array.from({ length: 40 }, (_, i) => variacaoDoReel(`reel-2026-12-${String(1 + (i % 28)).padStart(2, '0')}-${10 + i}`));
  assert.equal(new Set(edicoes.map((e) => e.enquadramento)).size, 3);
  assert.equal(new Set(edicoes.map((e) => e.corte)).size, 4);
  assert.ok(new Set(edicoes.map((e) => JSON.stringify(e))).size >= 35, 'quase nunca repete');
  for (const e of edicoes) assert.equal(new Set(e.cameras).size, 6);
});

const base = { id: '1', titulo: 'Panela', link: 'https://x', imagem: 'https://x/a.jpg', loja: 'shopee', categoria: 'casa' } as unknown as OfertaAvaliada;

test('fichaDaOferta: preço, "de", %, nota, vendas, frete e loja', () => {
  const f = fichaDaOferta({ ...base, preco: 89.9, precoOriginal: 159.9, nota: 4.8, vendas: 2300, freteGratis: true, precoDe: 'confirmado' } as OfertaAvaliada);
  assert.equal(f.preco, 'R$ 89,90');
  assert.equal(f.de, 'R$ 159,90');
  assert.equal(f.desconto, 44);
  assert.equal(f.nota, '4,8');
  assert.match(f.vendas!, /vendidos/);
  assert.equal(f.frete, true);
  assert.equal(f.loja, 'Shopee');
});

test('fichaDaOferta: "de" inflado não mostra o riscado nem o %', () => {
  const f = fichaDaOferta({ ...base, preco: 50, precoOriginal: 200, precoDe: 'inflado' } as OfertaAvaliada);
  assert.equal(f.preco, 'R$ 50,00');
  assert.equal(f.de, undefined);
  assert.equal(f.desconto, undefined);
});
