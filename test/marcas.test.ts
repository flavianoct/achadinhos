import assert from 'node:assert/strict';
import { test } from 'node:test';
import { tipoDeGuia } from '../src/guias.ts';
import { compararMarcas, duvidasEntreMarcas, marcaDoTitulo, tamanhoDoTitulo } from '../src/marcas.ts';
import type { Oferta } from '../src/types.ts';

const oferta = (n: number, titulo: string, extra: Partial<Oferta> = {}) => ({
  oferta: { loja: 'shopee', idProduto: String(n), titulo, preco: 200, link: `https://x/${n}`, nota: 4.9, vendas: 1000, ...extra } as Oferta,
  vistoEm: Date.UTC(2026, 11, 25),
});

test('marcas: a marca é do produto, e não do aparelho em que ele funciona', () => {
  assert.equal(marcaDoTitulo('Air Fryer Britânia 4,2L'), 'Britânia');
  assert.equal(marcaDoTitulo('Smartphone Redmi 15C 5G'), 'Xiaomi', 'Redmi é da Xiaomi');
  assert.equal(marcaDoTitulo('Fone Bluetooth para Samsung'), undefined);
  assert.equal(marcaDoTitulo('Headset Gamer USB P2 Xbox', 'headsets-gamer'), undefined);
  assert.equal(marcaDoTitulo('Console Xbox Series S', 'consoles-de-video-game'), 'Xbox');
});

test('marcas: o tamanho só aparece quando o anúncio tem um só', () => {
  assert.equal(tamanhoDoTitulo('Air Fryer Britânia 4,2L 1500W', 'air-fryers'), '4,2 L');
  assert.equal(tamanhoDoTitulo('Smartphone Samsung A17 128GB 4GB', 'celulares'), '128 GB', 'RAM não é o tamanho');
  assert.equal(tamanhoDoTitulo('Creatina Pura 1kg, 500g, 300g', 'creatinas'), undefined);
  assert.equal(tamanhoDoTitulo('Power Bank 20000mAh', 'power-banks'), tamanhoDoTitulo('Power Bank 20.000mah', 'power-banks'));
});

test('marcas: uma linha por marca, e a dúvida compara tamanhos iguais só com números vistos', () => {
  const lista = compararMarcas([
    oferta(1, 'Air Fryer Mondial 3,5L', { preco: 250, vendas: 9000 }),
    oferta(2, 'Air Fryer Mondial 5L', { vendas: 10 }),
    oferta(3, 'Air Fryer Elgin 3,5 Litros', { preco: 200, vendas: 2000 }),
    oferta(4, 'Air Fryer Philco 11L', { preco: 900 }),
    oferta(5, 'Air Fryer sem marca 3,5L', { vendas: 99999 }),
    oferta(6, 'Forro para Air Fryer Philco', { vendas: 99999 }),
  ], 'air-fryers');
  assert.deepEqual(lista.map((m) => m.marca), ['Mondial', 'Elgin', 'Philco']);
  const duvidas = duvidasEntreMarcas(lista);
  assert.equal(duvidas.length, 1, 'a de 11 L custa muito mais: não é comparação justa');
  assert.match(duvidas[0]!.pergunta, /Mondial ou Elgin\?/);
  assert.match(duvidas[0]!.resposta, /Elgin custa R\$\s50,00 a menos.*nota de quem comprou é igual \(4,9\).*Mondial vendeu mais.*Os dois têm 3,5 L\./);
  assert.deepEqual(compararMarcas([oferta(1, 'Air Fryer Mondial 3,5L')], 'air-fryers'), [], 'uma marca só não tem comparação');
});

test('guias: acessório, brinquedo e outro aparelho não entram', () => {
  for (const t of ['Celular Infantil Musical Telefone', 'Kit 2 Capinha Para iPhone Transparente', 'Microfone Lapela Sem Fio Celular', 'Monitor De Pressão Arterial De Pulso', 'Baba Eletrônica Com Monitor Visão Noturna', 'Webcam Full Hd Pc Notebook', 'Resident Evil 4 Standard Edition PlayStation 5', 'Smart Air Tag Rastreador para iPhone'])
    assert.ok(!['celulares', 'monitores', 'notebooks', 'consoles-de-video-game'].includes(tipoDeGuia(t)?.slug ?? ''), t);
  assert.equal(tipoDeGuia('Console PlayStation 5 Slim Digital 825GB')?.slug, 'consoles-de-video-game');
  assert.equal(tipoDeGuia('Monitor Gamer LG 27 Polegadas')?.slug, 'monitores');
});
