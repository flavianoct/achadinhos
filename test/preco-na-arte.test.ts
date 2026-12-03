import assert from 'node:assert/strict';
import { test } from 'node:test';
import { lerConfig } from '../src/config.ts';
import { montarSvgDoFeed, montarSvgDoStory, precoParaArte } from '../src/social.ts';
import type { OfertaAvaliada } from '../src/types.ts';

const oferta: OfertaAvaliada = {
  loja: 'shopee', idProduto: 'S1', titulo: 'Microfone Ws 858 Karaokê Bluetooth Efeito Voz Modo', preco: 39.9, precoOriginal: 89.9, desconto: 56,
  link: 'https://s.shopee.com.br/x', imagem: 'https://img.exemplo/a.png', freteGratis: false, categoria: 'tech', pontos: 10, precoDe: 'nao-confirmado',
};

test('arte: com INSTAGRAM_PRECO_NA_ARTE (padrão), feed e Story mostram o preço, o "de" e o desconto', () => {
  const config = lerConfig({});
  assert.equal(config.instagram.precoNaArte, true);
  for (const svg of [montarSvgDoFeed(oferta, undefined, config), montarSvgDoStory(oferta, undefined, config)]) {
    assert.match(svg, /R\$ 39,90/);
    assert.match(svg, /de R\$ 89,90/);
    assert.match(svg, />-56%</);
    assert.match(svg, /LINK NA BIO/);
  }
});

test('arte: INSTAGRAM_PRECO_NA_ARTE=0 volta à arte sem valores', () => {
  const config = lerConfig({ INSTAGRAM_PRECO_NA_ARTE: '0' });
  assert.doesNotMatch(montarSvgDoFeed(oferta, undefined, config), /R\$/);
});

test('arte: preço "de" inflado não aparece (nem o desconto); sem preço, sem bloco de preço', () => {
  assert.deepEqual(precoParaArte({ ...oferta, precoDe: 'inflado' }), { preco: 'R$ 39,90' });
  assert.equal(precoParaArte({ ...oferta, preco: 0 }), undefined);
  assert.deepEqual(precoParaArte({ ...oferta, precoOriginal: undefined, desconto: 0 }), { preco: 'R$ 39,90' });
});
