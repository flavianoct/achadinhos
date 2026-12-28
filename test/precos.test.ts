import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { gerarBlog, naVez } from '../src/blog.ts';
import { lerConfig } from '../src/config.ts';
import { Banco } from '../src/db.ts';
import { arquivoDaPagina, atualizarPaginasDePreco, identidadeDoTitulo, respostaDoPreco, vaiParaABusca } from '../src/precos.ts';
import type { Oferta } from '../src/types.ts';

const AGORA = new Date('2026-12-24T15:00:00-03:00');
const dia = (n: number) => new Date(AGORA.getTime() - n * 86_400_000);
const oferta = (mais: Partial<Oferta> = {}): Oferta => ({ loja: 'shopee', idProduto: '1-222333', titulo: 'Fritadeira Air Fryer Mondial AF-30 3,5L Preta', preco: 200, link: 'https://s.shopee.com.br/abc', imagem: 'https://cf.shopee.com.br/file/a', nota: 4.9, vendas: 2000, categoria: 'casa', ...mais }) as Oferta;

function comHistorico(banco: Banco, o: Oferta, dias: number, preco: (n: number) => number, ate = 0): void {
  const db = (banco as unknown as { db: { prepare(s: string): { run(...a: unknown[]): void } } }).db;
  for (let n = dias - 1 + ate; n >= ate; n--) db.prepare('INSERT OR REPLACE INTO precos (loja, id_produto, dia, preco) VALUES (?, ?, ?, ?)').run(o.loja, o.idProduto, dia(n).toISOString().slice(0, 10), preco(n));
  banco.guardarParaGuia('air-fryers', o, dia(ate));
}

test('marca e modelo no nome vêm antes na fila das páginas', () => {
  assert.equal(identidadeDoTitulo('Fritadeira Air Fryer Mondial Family AF-30'), 2);
  assert.equal(identidadeDoTitulo('Ventilador Mondial 30cm 220V'), 1);
  assert.equal(identidadeDoTitulo('Fone de Ouvido Sem Fio Bluetooth'), 0);
  assert.equal(identidadeDoTitulo('Cabo para Samsung'), 0);
});

test('página de preço: nasce com 15 dias de histórico, mantém o endereço e responde com os números registrados', () => {
  const banco = new Banco(':memory:');
  comHistorico(banco, oferta(), 40, (n) => (n === 0 ? 160 : 200));
  comHistorico(banco, oferta({ idProduto: '9', titulo: 'Fritadeira Air Fryer Philco PFR15' }), 10, () => 300);
  const [p, ...resto] = atualizarPaginasDePreco(banco, 50, AGORA);
  assert.equal(resto.length, 0, 'com 10 dias ainda não ganha página');
  assert.equal(p!.arquivo, arquivoDaPagina(p!.nome, '1-222333'));
  const r = respostaDoPreco(p!, '2026-12-24')!;
  assert.equal(r.tom, 'bom');
  assert.match(r.texto, /20% abaixo do preço normal \(R\$\s?200,00\) nos 40 dias/);
  comHistorico(banco, oferta({ titulo: 'PROMOÇÃO Air Fryer Mondial Nova' }), 40, () => 200);
  assert.equal(atualizarPaginasDePreco(banco, 50, AGORA)[0]!.arquivo, p!.arquivo, 'o anúncio mudou de nome, o endereço não');
  assert.deepEqual(atualizarPaginasDePreco(banco, 0, AGORA), []);
});

test('produto sem marca também ganha página; nome repetido e imitação com nome do original, não', () => {
  const banco = new Banco(':memory:');
  comHistorico(banco, oferta({ idProduto: 'g1', titulo: 'Fone De Ouvido Sem Fio Bluetooth 5.3' }), 20, () => 30);
  comHistorico(banco, oferta({ idProduto: 'g2', titulo: 'Fone Bluetooth 5.3 De Ouvido Sem Fio' }), 18, () => 31);
  comHistorico(banco, oferta({ idProduto: 'g3', titulo: 'Fone Airpods Pro 3 Sem Fio' }), 40, () => 25);
  const paginas = atualizarPaginasDePreco(banco, 50, AGORA);
  assert.deepEqual(paginas.map((p) => p.oferta.idProduto), ['g1']);
  assert.equal(vaiParaABusca(paginas[0]!, '2026-12-24'), true);
});

test('produto que sumiu há semanas sai da busca e nunca diz "hoje"', () => {
  const banco = new Banco(':memory:');
  comHistorico(banco, oferta(), 40, () => 200, 10);
  const [p] = atualizarPaginasDePreco(banco, 50, AGORA);
  assert.doesNotMatch(respostaDoPreco(p!, '2026-12-24')!.texto, /Hoje/);
  assert.equal(vaiParaABusca(p!, '2026-12-24'), true);
  assert.equal(vaiParaABusca(p!, '2027-01-10'), false);
});

test('blog: páginas de preço no mapa; post do dia vencido e busca interna ficam fora da busca', async () => {
  const pasta = mkdtempSync(join(tmpdir(), 'precos-'));
  const banco = new Banco(':memory:');
  comHistorico(banco, oferta(), 40, (n) => (n === 0 ? 160 : 200));
  for (const [arquivo, n] of [['post-velho-casa.html', 45], ['post-novo-casa.html', 2]] as const)
    banco.salvarPost({ arquivo, dia: dia(n).toISOString().slice(0, 10), tema: 'casa', titulo: 'Top 3', dados: JSON.stringify({ itens: [], intro: 'Olá.', temIA: false }), atualizadoEm: dia(n).getTime() });
  await gerarBlog(banco, lerConfig({ BLOG_ATIVO: '1', BLOG_URL: 'https://matapreco.com.br', BLOG_PASTA: pasta, BLOG_IA: 'nenhuma', INSTAGRAM_CODIGO_NA_BIO: '1' }), AGORA);
  assert.ok(banco.ofertasNumeradas().some((o) => o.link === oferta().link), 'produto da página Preços também tem número');
  const ler = (a: string) => readFileSync(join(pasta, a), 'utf8');
  const mapa = ler('sitemap.xml');
  const arquivo = /preco-[a-z0-9-]+\.html/.exec(mapa)![0];
  const html = ler(arquivo);
  assert.match(html, /Está barato agora\?/);
  assert.match(html, /grafico-grande/);
  assert.match(html, /"@type":"Product"/);
  assert.match(html, /content="index,follow/);
  assert.match(html, new RegExp(`canonical" href="https://matapreco.com.br/${arquivo}"`));
  assert.match(ler('precos.html'), new RegExp(arquivo));
  assert.match(ler('precos.html'), /20% abaixo do normal[\s\S]*Normal R\$\s?200,00 · menor R\$\s?160,00[\s\S]*nota 4,9/);
  assert.match(ler('precos.html'), /id="q-precos"/);
  assert.match(ler('llms.txt'), new RegExp(`${arquivo}\\): R\\$\\s?160,00 em 24/12/2026 \\(normal R\\$\\s?200,00`));
  assert.match(ler('post-velho-casa.html'), /content="noindex,follow"/);
  for (const f of ['index.html', 'precos.html']) assert.doesNotMatch(ler(f), /<img[^>]*alt=""/, `${f}: toda foto de produto tem descrição`);
  assert.match(ler('post-novo-casa.html'), /content="index,follow/);
  assert.ok(mapa.includes('post-novo-casa') && !mapa.includes('post-velho-casa') && !mapa.includes('busca.html'));
});

test('abertura do site: a cada meia hora outro produto abre o rodízio, sem perder nenhum', () => {
  const t0 = new Date('2026-12-28T15:00:00Z');
  const abre = [0, 1, 2, 3].map((n) => naVez(['a', 'b', 'c'], new Date(t0.getTime() + n * 18e5)));
  assert.equal(new Set(abre.slice(0, 3).map((l) => l[0])).size, 3);
  assert.deepEqual(abre[3], abre[0]);
  for (const l of abre) assert.deepEqual([...l].sort(), ['a', 'b', 'c']);
  assert.deepEqual(naVez([], t0), []);
});
