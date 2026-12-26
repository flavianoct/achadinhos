import { categorizar } from '../src/categoria.ts';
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

test('grupos por assunto: o que só cita o assunto não entra no grupo dele', () => {
  for (const [titulo, proibido] of [
    ['Caixa Para Telefone Motorola Moto G53 G34 G24 Power', 'tech'],
    ['WUYI Invólucro Para Xiaomi Redmi Note 15 Pro', 'tech'],
    ['Controle Bluetooth Gamer Sem Fio para Celular Android iPhone', 'tech'],
    ['Mini Processador Elétrico 700ml 300W 4 Lâminas para Carne Legumes Alho', 'tech'],
    ['Kit 10 Petisqueira Barquinha Canoa Petiscos Churrasco Festa', 'pet'],
    ['Kit 36 Cartelas de Adesivos Decorativos Pet Shop Com Cachorros', 'pet'],
    ['Smart Air Tag Rastreador Bluetooth para iPhone e Pet', 'pet'],
  ] as const) assert.notEqual(categorizar(titulo), proibido, titulo);
  for (const [titulo, certo] of [
    ['Ração para Cachorro Adulto 15kg', 'pet'],
    ['Gaiola Viveiro para Calopsitas', 'pet'],
    ['Filamento PLA 1kg 1,75mm para Impressora 3D', 'impressao3d'],
    ['Smartphone Jovi Y21 128GB', 'tech'],
  ] as const) assert.equal(categorizar(titulo), certo, titulo);
});
