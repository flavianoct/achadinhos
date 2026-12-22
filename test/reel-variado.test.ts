import { test } from 'node:test';
import assert from 'node:assert/strict';
import { assinaturaDaEdicao, fichaDaOferta, textosDoRoteiro, variacaoDoReel } from '../src/remotion.ts';
import type { OfertaAvaliada } from '../src/types.ts';

test('variacaoDoReel: a mesma chave dá a mesma edição; chaves diferentes trocam enquadramento, corte e câmera', () => {
  assert.deepEqual(variacaoDoReel('reel-2026-12-05-19'), variacaoDoReel('reel-2026-12-05-19'));
  const edicoes = Array.from({ length: 40 }, (_, i) => variacaoDoReel(`reel-2026-12-${String(1 + (i % 28)).padStart(2, '0')}-${10 + i}`));
  assert.equal(new Set(edicoes.map((e) => e.enquadramento)).size, 5);
  assert.equal(new Set(edicoes.map((e) => e.corte)).size, 7);
  assert.equal(new Set(edicoes.map((e) => e.roteiro)).size, 5);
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

test('variacaoDoReel com histórico: nenhum item repete do Reel anterior e a combinação não volta entre as últimas 30', () => {
  const recentes: string[] = [];
  for (let i = 0; i < 120; i++) {
    const v = variacaoDoReel(`reel-${i}`, recentes);
    const a = assinaturaDaEdicao(v);
    if (recentes.length) {
      const antes = recentes[recentes.length - 1]!.split('|');
      a.split('|').forEach((item, k) => assert.notEqual(item, antes[k], `item ${k} repetiu no Reel ${i}`));
    }
    assert.ok(!recentes.slice(-30).includes(a), `combinação repetida no Reel ${i}`);
    recentes.push(a);
  }
});

test('textosDoRoteiro: achei-por abre com o preço; contagem completa 3 detalhes', () => {
  const v = variacaoDoReel('x');
  const o = { ...base, preco: 39.9 } as OfertaAvaliada;
  assert.deepEqual(textosDoRoteiro({ ...v, roteiro: 'achei-por' }, o, 'x', []).frase, ['ACHEI POR', 'R$ 39,90']);
  assert.equal(textosDoRoteiro({ ...v, roteiro: 'contagem' }, o, 'x', ['★ 4,8']).provas!.length, 3);
  assert.deepEqual(textosDoRoteiro({ ...v, roteiro: 'padrao' }, o, 'x', []), {});
});

test('formatos do Reel: o formato não repete do Reel anterior, REEL_FORMATOS limita a lista e o termo da busca é curto', async () => {
  const { termoDaBusca, numerosDoPlacar } = await import('../src/remotion.ts');
  const recentes: string[] = [];
  const vistos = new Set<string>();
  for (let i = 0; i < 120; i++) {
    const v = variacaoDoReel(`reel-f-${i}`, recentes.slice(-30));
    if (recentes.length) assert.notEqual(v.formato, recentes[recentes.length - 1]!.split('|')[7]);
    vistos.add(v.formato);
    recentes.push(assinaturaDaEdicao(v));
  }
  assert.equal(vistos.size, 16);
  for (let i = 0; i < 10; i++) assert.ok(['busca', 'caixa'].includes(variacaoDoReel(`x-${i}`, [], ['busca', 'caixa']).formato));
  assert.equal(variacaoDoReel('y', [], ['classico']).formato, 'classico');
  const termo = termoDaBusca('Jogo de Panelas Antiaderente 10 Peças Cerâmica Tampa de Vidro 2024XYZ');
  assert.ok(termo.length <= 28 && termo.startsWith('jogo de panelas'));
  assert.equal(numerosDoPlacar({ nota: 4.8, vendas: 1200, freteGratis: false, preco: 10 } as never).quantos, 2);
});

test('formatos do Reel: nome repetido em REEL_FORMATOS dá mais peso, sem sair duas vezes seguidas; cada Reel tem semente de fundo', () => {
  const lista = ['classico', 'busca', 'conversa', 'conversa', 'conversa', 'caixa', 'mosaico', 'placar', 'raspadinha', 'plantao', 'lista', 'cortina'];
  const recentes: string[] = [];
  let conversas = 0;
  let anterior = '';
  const sementes = new Set<number>();
  for (let i = 0; i < 400; i++) {
    const v = variacaoDoReel(`peso-${i}`, recentes.slice(-30), lista);
    if (v.formato === 'conversa') { conversas++; assert.notEqual(anterior, 'conversa'); }
    anterior = v.formato;
    sementes.add(v.semente);
    recentes.push(assinaturaDaEdicao(v));
  }
  assert.ok(conversas > 400 / 10, `conversa saiu ${conversas} vezes`);
  assert.ok(sementes.size > 390);
});

test('formatosDaTemporada: 8 estilos por semana, metade troca na segunda-feira e todos voltam', async () => {
  const { formatosDaTemporada, FORMATOS_DO_REEL } = await import('../src/remotion.ts');
  const { readFileSync } = await import('node:fs');
  const lista = readFileSync('ajustes.env', 'utf8').match(/^REEL_FORMATOS=(.*)$/m)![1]!.trim().split(',');
  assert.deepEqual([...new Set(lista)].sort(), [...FORMATOS_DO_REEL].sort());
  const semana = (n: number, h = 12) => new Set(formatosDaTemporada(lista, 8, new Date(Date.UTC(2026, 11, 21 + n * 7, h))));
  assert.deepEqual([...semana(0)], ['misterio', 'palpite', 'quebracabeca', 'vitrine', 'revista', 'trailer', 'conversa', 'caixa']);
  const vistos = new Set<string>();
  for (let n = 0; n < 4; n++) {
    assert.equal(semana(n).size, 8);
    assert.equal([...semana(n + 1)].filter((f) => semana(n).has(f)).length, 4);
    semana(n).forEach((f) => vistos.add(f));
  }
  assert.equal(vistos.size, 16);
  assert.deepEqual(semana(1, 2), semana(0)); // domingo à noite em Brasília ainda é a semana anterior
  assert.deepEqual(formatosDaTemporada(lista, 0, new Date()), lista);
  assert.deepEqual(formatosDaTemporada(['busca'], 8, new Date()), ['busca']);
});

test('os formatos do robô e do Remotion são os mesmos', async () => {
  const { FORMATOS_DO_REEL } = await import('../src/remotion.ts');
  const { readFileSync } = await import('node:fs');
  const tsx = readFileSync('remotion/src/Formatos.tsx', 'utf8').match(/export const FORMATOS: Formato\[\] = \[(.*)\]/)![1]!.match(/\w+/g)!;
  assert.deepEqual([...tsx].sort(), FORMATOS_DO_REEL.filter((f) => f !== 'classico').sort());
});
