import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { analisarDesconto, analisarPreco, compararOfertas, daParaComparar, efeitosDosDados, legendaDosDados, ORDEM_DOS_DADOS, perguntaDosDados, propsDosDados, QUADROS_DOS_DADOS, vereditoDoHistorico, type DadosDoReelDeDados } from '../src/dados.ts';
import { lerConfig } from '../src/config.ts';
import type { OfertaAvaliada } from '../src/types.ts';

const serie = (precos: number[]) => precos.map((preco, i) => ({ dia: `2026-12-${String(i + 1).padStart(2, '0')}`, preco }));
const o = (x: Partial<OfertaAvaliada> = {}) => ({ loja: 'shopee', idProduto: '1', titulo: 'Suporte Celular Carro Giratório Universal', preco: 80, link: 'https://x', categoria: 'tech', pontos: 1, nota: 4.9, vendas: 2000, ...x }) as OfertaAvaliada;

test('analisarPreco: exige 15 dias, preço de hoje e descarta salto de variação', () => {
  const cem = Array(20).fill(100) as number[];
  assert.equal(analisarPreco(serie(cem.slice(0, 10)), { preco: 100 }, '2026-12-10'), undefined);
  assert.equal(analisarPreco(serie(cem), { preco: 100 }, '2026-12-22'), undefined);
  assert.equal(analisarPreco(serie([...cem.slice(1), 30]), { preco: 30 }, '2026-12-20'), undefined);
  const a = analisarPreco(serie([...cem.slice(1), 80]), { preco: 80 }, '2026-12-20')!;
  assert.deepEqual([a.normal, a.menor, a.maior, Math.round(a.variacao * 100), a.repetido], [100, 80, 100, -20, false]);
});

test('veredito: caiu, voltou, espera e preço de sempre', () => {
  const de = (precos: number[]) => vereditoDoHistorico(analisarPreco(serie(precos), { preco: precos.at(-1)! }, `2026-12-${precos.length}`)!).texto;
  const cem = Array(18).fill(100) as number[];
  assert.equal(de([...cem, 80, 80]), 'CAIU DE VERDADE');
  assert.equal(de([80, 80, ...cem.slice(2), 80, 80]), 'VOLTOU AO MENOR PREÇO');
  assert.equal(de([...cem, 120, 120]), 'EU ESPERAVA');
  assert.equal(de([...cem, 99, 99]), 'É O PREÇO DE SEMPRE');
});

test('desconto: compara o "de" da loja com o registro, sem acusar a loja', () => {
  const a = analisarPreco(serie([...Array(19).fill(100), 80]), { preco: 80 }, '2026-12-20')!;
  const d = analisarDesconto(o({ precoOriginal: 200 }), a)!;
  assert.equal(Math.round(d.anunciado * 100), 60);
  assert.equal(d.veredito.texto, 'CAIU 20%');
  assert.equal(analisarDesconto(o(), a), undefined);
  assert.equal(analisarDesconto(o({ precoOriginal: 90 }), a), undefined);
  for (const p of [101, 200]) assert.doesNotMatch(JSON.stringify(analisarDesconto(o({ precoOriginal: p, preco: 60 }), { ...a, atual: 60 })), /mentira|engan|fals|golpe/i);
});

test('duelo: só o mesmo produto de vendedores diferentes, com vencedor claro', () => {
  assert.ok(daParaComparar(o({ nomeLoja: 'A' }), o({ nomeLoja: 'B', idProduto: '2' })));
  assert.ok(!daParaComparar(o(), o({ titulo: 'Suporte Celular Carro Giratório Universal 2 unidades' })));
  assert.ok(!daParaComparar(o({ categoria: 'moda' }), o({ categoria: 'moda' })));
  assert.deepEqual(compararOfertas(o({ preco: 90 }), o({ preco: 80, nota: 4.7, vendas: 100 }))!.placar, [2, 1]);
  assert.equal(compararOfertas(o(), o()), undefined);
  assert.equal(compararOfertas(o({ nota: undefined }), o()), undefined);
});

test('props, legenda e tempos do Reel de dados', () => {
  const oferta = o({ precoOriginal: 200, desconto: 60 });
  const s = serie([...Array(19).fill(100), 80]);
  const analise = analisarPreco(s, oferta, '2026-12-20')!;
  const d: DadosDoReelDeDados = { formato: 'dados', titulo: 'Suporte de celular', imagem: 'data:x', escolha: { tipo: 'desconto', oferta, serie: s, analise, ...analisarDesconto(oferta, analise)! } };
  const p = propsDosDados(d, 'x', 123) as { ficha: object; codigo: number };
  assert.ok(!('de' in p.ficha) && !('desconto' in p.ficha));
  assert.equal(p.codigo, 123);
  const legenda = legendaDosDados(d, lerConfig({}));
  assert.match(legenda, /60% OFF/);
  assert.match(legenda, /link de afiliado/);
  assert.equal(perguntaDosDados(d.escolha, 'a').length, 2);
  const tsx = readFileSync('remotion/src/Dados.tsx', 'utf8').match(/QUADROS_DOS_DADOS = \{([^}]*)\}/)![1]!;
  for (const [k, v] of Object.entries(QUADROS_DOS_DADOS)) assert.match(tsx, new RegExp(`${k}: ${v}`));
  for (const t of ['historico', 'desconto', 'duelo'] as const) assert.ok(efeitosDosDados(t).every((e) => e.t > 0 && e.t < 17));
});

test('ordem do dia: 4 Reels, o gráfico em dobro e nunca dois seguidos do mesmo tipo', () => {
  assert.equal(ORDEM_DOS_DADOS.filter((x) => x === 'historico').length, 2);
  ORDEM_DOS_DADOS.forEach((x, i) => assert.notEqual(x, ORDEM_DOS_DADOS[(i + 1) % ORDEM_DOS_DADOS.length]));
});
