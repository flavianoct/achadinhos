import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { buscarRadar, exportarRadar, lerPalavras } from '../src/exportar-radar.ts';

const item = (itemId: number, sales: number) => ({
  itemId, productName: `Produto ${itemId}`, priceMin: '19.9', commissionRate: '0.1', sales, ratingStar: '4.8', productLink: `https://shopee.com.br/p/${itemId}`,
});

function apiFalsa(porPalavra: Record<string, any[]>, consultas: string[] = []) {
  return (async (_url: string, init: RequestInit) => {
    const { query } = JSON.parse(String(init.body));
    consultas.push(query);
    const palavra = /keyword: "([^"]+)"/.exec(query)?.[1] ?? '';
    if (palavra === 'quebra') return new Response(JSON.stringify({ errors: [{ message: 'limite', extensions: { code: 10030 } }] }));
    return new Response(JSON.stringify({ data: { productOfferV2: { nodes: porPalavra[palavra] ?? [], pageInfo: { hasNextPage: false } } } }));
  }) as unknown as typeof fetch;
}

test('radar: lê a lista de palavras sem vazias nem repetidas', () => {
  assert.deepEqual(lerPalavras(' panela, toalha;;frigideira,panela '), ['panela', 'toalha', 'frigideira']);
  assert.deepEqual(lerPalavras(undefined), []);
});

test('radar: busca por vendas, junta sem repetir e ordena por vendas', async () => {
  const consultas: string[] = [];
  const r = await buscarRadar({ appId: 'app', secret: 's', palavras: ['panela', 'toalha'] }, apiFalsa({ panela: [item(1, 50), item(2, 900)], toalha: [item(2, 900), item(3, 300)] }, consultas));
  assert.ok(consultas.every((q) => q.includes('sortType: 2')));
  assert.deepEqual(r.produtos.map((p) => p.itemId), [2, 3, 1]);
  assert.deepEqual(r.produtos[0], { itemId: 2, productName: 'Produto 2', price: 19.9, commissionRate: 0.1, sales: 900, ratingStar: 4.8, productLink: 'https://shopee.com.br/p/2' });
});

test('radar: grava produtos.json, segue se uma palavra falha e não imprime a chave', async () => {
  const pasta = mkdtempSync(join(tmpdir(), 'radar-'));
  const arquivo = join(pasta, 'produtos.json');
  const r = await exportarRadar(['--palavras=panela,quebra'], { SHOPEE_APP_ID: 'app', SHOPEE_SECRET: 'segredo-xyz' }, apiFalsa({ panela: [item(1, 10)] }), arquivo);
  assert.equal(r.ok, true);
  assert.doesNotMatch(r.texto, /segredo-xyz/);
  assert.match(r.texto, /quebra: falhou/);
  assert.equal(JSON.parse(readFileSync(arquivo, 'utf8')).length, 1);
});

test('radar: sem chaves, avisa e não chama a API', async () => {
  const r = await exportarRadar([], {}, (async () => { throw new Error('não devia chamar'); }) as unknown as typeof fetch, '/nao/grava.json');
  assert.equal(r.ok, false);
});
