import assert from 'node:assert/strict';
import { test } from 'node:test';
import { categorizar } from '../src/categoria.ts';
import { BUSCAS_POR_NICHO } from '../src/fontes/shopee.ts';
import { tipoDeGuia } from '../src/guias.ts';
import { parteDaModa } from '../src/moda.ts';

test('moda: cada produto cai na parte certa da página', () => {
  const casos: Array<[string, string]> = [
    ['Vestido Longo Feminino com Cinto', 'feminina'], ['Saia Midi com Fenda', 'feminina'], ['Macacão Pantalona Longo', 'feminina'],
    ['Kit 4 Cuecas Boxer', 'masculina'], ['Conjunto Dry Fit Masculino Camiseta e Bermuda', 'masculina'], ['Calça Cargo Masculina', 'masculina'],
    ['Kit 3 Camisetas Algodão Básica', 'unissex'], ['Tênis Casual Masculino', 'calcados'], ['Bolsa Feminina de Ombro', 'bolsas'],
    ['Relógio Feminino Digital', 'acessorios'], ['Óculos de Sol Masculino', 'acessorios'],
  ];
  for (const [titulo, parte] of casos) assert.equal(parteDaModa(titulo), parte, titulo);
});

test('moda: o robô procura roupa masculina e feminina, e roupa de bicho vai para pet', () => {
  assert.ok(BUSCAS_POR_NICHO.moda!.filter((b) => /masculin|cueca/.test(b)).length >= 6);
  assert.ok(BUSCAS_POR_NICHO.moda!.filter((b) => /feminin|vestido|saia/.test(b)).length >= 6);
  assert.equal(categorizar('Vestido de Malha para Cachorro de Verão Saia Fantasia'), 'pet');
  assert.equal(categorizar('Vestido Longo Feminino Verão'), 'moda');
});

test('moda: roupa tem guia próprio', () => {
  assert.equal(tipoDeGuia('Vestido Longo Feminino Casual')?.slug, 'vestidos');
  assert.equal(tipoDeGuia('Camisa Polo Masculina Piquet')?.slug, 'camisetas-masculinas');
  assert.equal(tipoDeGuia('Bermuda Masculina Linho')?.slug, 'bermudas-masculinas');
  assert.equal(tipoDeGuia('Vestido Infantil Menina Festa')?.slug, undefined);
});
