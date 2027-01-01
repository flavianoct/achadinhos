import assert from 'node:assert/strict';
import { test } from 'node:test';
import { TIPOS_DE_GUIA } from '../src/guias.ts';
import { descricaoReforcada, REFORCOS, respostasRapidas, tituloReforcado } from '../src/reforco.ts';

const itens = [
  { titulo: 'Mouse Gamer A', preco: 50, nota: 4.9, vendas: 900, recente: true },
  { titulo: 'Mouse Gamer B', preco: 20, nota: 4.8, vendas: 300, recente: true },
  { titulo: 'Mouse Gamer Antigo', preco: 10, nota: 4.9, vendas: 100, recente: false },
  { titulo: 'Mouse Gamer Ruim', preco: 5, nota: 4.1, vendas: 50, recente: true },
];

test('reforço: as respostas usam os dados do guia, e preço antigo ou produto mal avaliado não vira recomendação', () => {
  const r = respostasRapidas('mouses-gamer', itens, ['Redragon', 'Logitech']);
  assert.match(r[0]!.resposta, /Mouse Gamer A.*nota 4,9/);
  assert.match(r[1]!.resposta, /Mouse Gamer B.*R\$\s20,00/);
  assert.match(r[2]!.resposta, /Redragon e Logitech/);
  assert.match(descricaoReforcada('mouses-gamer', itens, '2027')!, /^Mouse gamer a partir de R\$\s20,00: compare 4 opções de 2027/);
});

test('reforço: sem dados não inventa, e só vale para guias que existem', () => {
  assert.ok(respostasRapidas('mouses-gamer', [], ['Redragon']).every((p) => !/mais vendido|barato|marca/.test(p.pergunta)));
  assert.deepEqual(respostasRapidas('guia-que-nao-existe', itens, []), []);
  assert.equal(descricaoReforcada('guia-que-nao-existe', itens, '2027'), undefined);
  for (const slug of Object.keys(REFORCOS)) {
    assert.ok(TIPOS_DE_GUIA.some((t) => t.slug === slug), slug);
  }
  for (const t of TIPOS_DE_GUIA) {
    assert.ok(REFORCOS[t.slug], `${t.slug} sem nome no singular em src/reforco.ts`);
    assert.ok(tituloReforcado(t.slug, t.nome, '2027', 10).length <= 60, t.slug);
  }
});
