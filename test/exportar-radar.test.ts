import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { buscarRadar, exportarRadar, lerArquivoDePalavras, lerFiltros, lerPalavras, nichoDaPalavra, palavrasDoComando, passaNosFiltros } from '../src/exportar-radar.ts';

const item = (itemId: number, sales: number, extra: Record<string, unknown> = {}) => ({
  itemId, productName: `Produto ${itemId}`, priceMin: '19.9', commissionRate: '0.1', sales, ratingStar: '4.8', productLink: `https://shopee.com.br/p/${itemId}`, ...extra,
});

/** API falsa: respostas por "palavra" ou "palavra|sortType". Guarda as consultas e os cabeçalhos. */
function apiFalsa(respostas: Record<string, any[]>, consultas: string[] = [], cabecalhos: string[] = []) {
  return (async (_url: string, init: RequestInit) => {
    const { query } = JSON.parse(String(init.body));
    consultas.push(query);
    cabecalhos.push(String((init.headers as Record<string, string>).authorization));
    const palavra = /keyword: "([^"]+)"/.exec(query)?.[1] ?? '';
    const ordem = /sortType: (\d)/.exec(query)?.[1] ?? '';
    if (palavra === 'quebra') return new Response(JSON.stringify({ errors: [{ message: 'limite', extensions: { code: 10030 } }] }));
    const nodes = respostas[`${palavra}|${ordem}`] ?? respostas[palavra] ?? [];
    return new Response(JSON.stringify({ data: { productOfferV2: { nodes, pageInfo: { hasNextPage: false } } } }));
  }) as unknown as typeof fetch;
}

test('radar: lê a lista de palavras e o arquivo com comentários', () => {
  assert.deepEqual(lerPalavras(' panela, toalha;;frigideira,panela '), ['panela', 'toalha', 'frigideira']);
  assert.deepEqual(lerPalavras(undefined), []);
  assert.deepEqual(lerArquivoDePalavras('# título\npanela\n\n  toalha  # banho\n#frigideira\npanela\r\njogo de lençol'), ['panela', 'toalha', 'jogo de lençol']);
});

test('radar: campo preenchido vence o arquivo; campo vazio lê palavras-radar.txt; sem arquivo usa o padrão', () => {
  const pasta = mkdtempSync(join(tmpdir(), 'radar-'));
  const arquivo = join(pasta, 'palavras-radar.txt');
  writeFileSync(arquivo, '# x\ncaneca\n');
  assert.deepEqual(palavrasDoComando([], { RADAR_PALAVRAS: 'pote' }, arquivo).palavras, ['pote']);
  assert.deepEqual(palavrasDoComando([], { RADAR_PALAVRAS: '  ' }, arquivo), { palavras: ['caneca'], origem: arquivo });
  assert.deepEqual(palavrasDoComando([], {}, join(pasta, 'nao-existe.txt')).palavras, ['panela', 'toalha', 'frigideira']);
});

test('radar: filtros do ambiente (comissão em % ou fração, vírgula decimal, vazio = sem filtro)', () => {
  assert.deepEqual(lerFiltros({ RADAR_NOTA_MIN: '4,5', RADAR_VENDAS_MIN: '100', RADAR_VENDAS_MAX: '5000', RADAR_COMISSAO_MIN: '10', RADAR_PRECO_MIN: '', RADAR_PRECO_MAX: '80' }),
    { notaMin: 4.5, vendasMin: 100, vendasMax: 5000, comissaoMin: 0.1, precoMin: undefined, precoMax: 80 });
  assert.equal(lerFiltros({ RADAR_COMISSAO_MIN: '0.07' }).comissaoMin, 0.07);
  const p = { price: 50, commissionRate: 0.1, sales: 800, ratingStar: 4.7 };
  assert.equal(passaNosFiltros(p, { notaMin: 4.5, vendasMin: 100, vendasMax: 5000, comissaoMin: 0.1, precoMin: 10, precoMax: 80 }), true);
  assert.equal(passaNosFiltros(p, { vendasMax: 500 }), false);
  assert.equal(passaNosFiltros(p, { notaMin: 4.8 }), false);
  assert.equal(passaNosFiltros(p, { comissaoMin: 0.12 }), false);
  assert.equal(passaNosFiltros(p, { precoMax: 40 }), false);
});

test('radar: nicho vem das buscas do robô ou das palavras dos nichos; null se não mapeada', () => {
  assert.equal(nichoDaPalavra('Panela'), 'casa');
  assert.equal(nichoDaPalavra('ração gato'), 'pet');
  assert.equal(nichoDaPalavra('xyzabc'), null);
});

test('radar: busca por vendas e por comissão, filtra, junta sem repetir e ordena por vendas', async () => {
  const consultas: string[] = [];
  const r = await buscarRadar(
    { appId: 'app', secret: 's', palavras: ['panela', 'toalha'], filtros: { vendasMax: 5000 } },
    apiFalsa({ 'panela|2': [item(1, 50), item(2, 900), item(9, 90000)], 'panela|5': [item(2, 900), item(4, 120, { commissionRate: '0.2' })], toalha: [item(2, 900), item(3, 300)] }, consultas),
  );
  assert.equal(consultas.length, 4);
  assert.deepEqual(consultas.map((q) => /sortType: (\d)/.exec(q)?.[1]), ['2', '5', '2', '5']);
  assert.deepEqual(r.produtos.map((p) => p.itemId), [2, 3, 4, 1]);
  assert.deepEqual(r.produtos[0], { itemId: 2, productName: 'Produto 2', price: 19.9, commissionRate: 0.1, sales: 900, ratingStar: 4.8, productLink: 'https://shopee.com.br/p/2', palavra: 'panela', nicho: 'casa' });
  assert.equal(r.produtos.find((p) => p.itemId === 3)?.palavra, 'toalha');
  assert.equal(r.porPalavra[0]!.aprovados, 2); // o de 90 mil vendas ficou de fora
});

test('radar: grava produtos.json, segue se uma palavra falha e não imprime a chave', async () => {
  const pasta = mkdtempSync(join(tmpdir(), 'radar-'));
  const arquivo = join(pasta, 'produtos.json');
  const cabecalhos: string[] = [];
  const r = await exportarRadar(['--palavras=panela,quebra'], { SHOPEE_APP_ID: 'app', SHOPEE_SECRET: 'segredo-xyz', RADAR_ORDENACOES: 'vendas, inventada' },
    apiFalsa({ panela: [item(1, 10)] }, [], cabecalhos), arquivo, join(pasta, 'sem.txt'), [0, 0]);
  assert.equal(r.ok, true);
  assert.doesNotMatch(r.texto, /segredo-xyz/);
  assert.ok(cabecalhos.every((c) => !c.includes('segredo-xyz')));
  assert.match(r.texto, /quebra \(vendas\): falhou/);
  assert.match(r.texto, /ignoradas \(não existem\): inventada/);
  const gravado = JSON.parse(readFileSync(arquivo, 'utf8'));
  assert.equal(gravado.length, 1);
  assert.equal(gravado[0].palavra, 'panela');
});

test('radar: "System Error" passageiro da Shopee é tentado de novo', async () => {
  let chamadas = 0;
  const instavel = (async () => {
    chamadas++;
    if (chamadas <= 2) return new Response(JSON.stringify({ errors: [{ message: 'error [10000]: System Error', extensions: { code: 10000 } }] }));
    return new Response(JSON.stringify({ data: { productOfferV2: { nodes: [item(7, 10)], pageInfo: { hasNextPage: false } } } }));
  }) as unknown as typeof fetch;
  const r = await buscarRadar({ appId: 'a', secret: 's', palavras: ['panela'], ordenacoes: ['vendas'], esperasMs: [0, 0, 0] }, instavel);
  assert.equal(chamadas, 3);
  assert.deepEqual(r.produtos.map((p) => p.itemId), [7]);
  assert.equal(r.porPalavra[0]!.erro, undefined);
});

test('radar: sem chaves, avisa e não chama a API', async () => {
  const r = await exportarRadar([], {}, (async () => { throw new Error('não devia chamar'); }) as unknown as typeof fetch, '/nao/grava.json');
  assert.equal(r.ok, false);
});
