import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BUSCAS_DO_GRUPO, BUSCAS_POR_NICHO } from '../src/fontes/shopee.ts';
import { parteDoProduto, partesDoNicho } from '../src/partes.ts';

test('partes: todo nicho é dividido, e nenhuma parte fica sem busca (foi assim que a roupa masculina sumiu do site)', () => {
  for (const [nicho, buscas] of Object.entries(BUSCAS_POR_NICHO)) {
    const partes = partesDoNicho(nicho);
    assert.ok(partes.length >= 4, `${nicho} tem partes`);
    assert.equal(new Set(partes.map((p) => p.chave)).size, partes.length, `${nicho}: partes sem nome repetido`);
    const todas = [...buscas, ...(BUSCAS_DO_GRUPO[nicho] ?? [])];
    for (const p of partes) {
      if (p.chave === 'outros') continue;
      const n = todas.filter((b) => parteDoProduto(nicho, b) === p.chave).length;
      assert.ok(n >= 2, `${nicho} › ${p.nome}: ${n} busca(s); ponha pelo menos 2 em BUSCAS_POR_NICHO`);
      if (nicho === 'tech') assert.ok(buscas.some((b) => parteDoProduto(nicho, b) === p.chave), `tech › ${p.nome} precisa de busca também fora do grupo`);
    }
  }
});

test('partes: o produto vai para a parte do nome dele, e não do que vem depois de "para"', () => {
  const casos: Array<[string, string, string]> = [
    ['casa', 'Torneira Cozinha Preta Tubo Flex', 'banheiro'], ['casa', 'Garrafa Térmica Inox 1L', 'cozinha'], ['casa', 'Suporte de Parede para Secador', 'organizacao'],
    ['games', 'Jogo Prince Of Persia PS5', 'consoles'], ['games', 'Controle Sem Fio para PS4', 'controles'],
    ['esporte', 'Chuteira Umbro Futsal', 'futebol'], ['esporte', 'Barra Whey Grego 12 Unidades', 'suplementos'],
    ['pet', 'Tapete Higiênico para Cães', 'higiene'], ['bebe', 'Vestido Infantil Menina', 'roupas'], ['tech', 'Smartphone Motorola G86 256GB', 'celulares'],
    ['beleza', 'Coisa Sem Nome Conhecido', 'outros'],
  ];
  for (const [nicho, titulo, parte] of casos) assert.equal(parteDoProduto(nicho, titulo), parte, titulo);
  assert.deepEqual(partesDoNicho('geral'), []);
});
