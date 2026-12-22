import assert from 'node:assert/strict';
import { mkdtempSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { lerConfig } from '../src/config.ts';
import { Banco, diaDe } from '../src/db.ts';
import { publicarNoInstagram } from '../src/instagram.ts';
import { arquivoDoStoryDeDados, chaveDoStoryDeDados, chaveDoStoryPublicado, gravarStoryDeDados, storyDaVez, svgDoStoryDeDados, tipoDaVez, TIPOS_DE_STORY, type DadosDoStory } from '../src/stories.ts';

const base = { INSTAGRAM_ATIVO: '1', INSTAGRAM_TOKEN: 'tok', INSTAGRAM_USER_ID: '1789', BLOG_URL: 'https://fulano.github.io/achadinhos', HORA_INICIO: '8', HORA_FIM: '23', INSTAGRAM_STORIES_POR_DIA: '0', INSTAGRAM_FEED_POR_DIA: '0', INSTAGRAM_REELS_POR_DIA: '0', INSTAGRAM_CONVITE_STORIES: '0', INSTAGRAM_RESUMO_HORA: '0', INSTAGRAM_DATA_HORA: '0', INSTAGRAM_STORIES_DE_DADOS_HORAS: '10,14,17' };
const as = (h: number, m = 5) => new Date(`2026-12-22T${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:00-03:00`);
const oferta = (id: string, preco: number) => ({ loja: 'shopee', idProduto: id, titulo: `Caixa de Som ${id} & Cia`, preco, nota: 4.9, vendas: 2000, categoria: 'tech', link: `https://s.shopee.com.br/${id}`, imagem: `https://x.com/${id}.jpg` }) as any;
const analise = { dias: 3, desde: '2026-12-20', atual: 80, menor: 80, maior: 100, normal: 100, variacao: -0.2, repetido: false };
const serie = [{ dia: '2026-12-20', preco: 100 }, { dia: '2026-12-21', preco: 100 }, { dia: '2026-12-22', preco: 80 }];
const veredito = { tom: 'bom' as const, texto: 'CAIU DE VERDADE', motivo: '20% abaixo' };
const historico = { tipo: 'historico' as const, oferta: oferta('a', 80), serie, analise, veredito };
const exemplos: DadosDoStory[] = [
  { tipo: 'grafico', hora: 10, itens: [{ escolha: historico, codigo: 123 }] },
  { tipo: 'quedas', hora: 10, itens: [1, 2, 3].map((codigo) => ({ escolha: historico, codigo })) },
  { tipo: 'recibo', hora: 10, itens: [{ escolha: { ...historico, tipo: 'desconto', de: 200, anunciado: 0.6, real: 0.2 }, codigo: 123 }] },
  { tipo: 'duelo', hora: 10, itens: [{ escolha: { tipo: 'duelo', oferta: oferta('a', 80), rival: oferta('b', 90), rodadas: [{ nome: 'PREÇO', ganhou: 0 }, { nome: 'NOTA', ganhou: -1 }, { nome: 'VENDAS', ganhou: 1 }], placar: [2, 1], veredito }, codigo: 123 }] },
  { tipo: 'espera', hora: 10, itens: [{ escolha: { ...historico, analise: { ...analise, variacao: 0.2 } }, codigo: 123 }] },
];

test('rodízio: nenhum tipo se repete no dia e o dia seguinte é outro', () => {
  const dia = (d: string) => [0, 1, 2].map((n) => tipoDaVez(d, n, 3));
  for (const d of ['2026-12-22', '2026-12-23', '2026-12-31', '2027-01-01']) assert.equal(new Set(dia(d)).size, 3);
  assert.notDeepEqual(dia('2026-12-22'), dia('2026-12-23'));
  assert.equal(new Set(['2026-12-22', '2026-12-23'].flatMap(dia)).size, TIPOS_DE_STORY.length, 'em dois dias saem os cinco');
});

test('horários: um Story por hora marcada, com até 3 horas de tolerância; vazio desliga', () => {
  const c = lerConfig(base);
  assert.deepEqual([9, 10, 12, 13, 14, 17, 19, 20].map((h) => storyDaVez(c, as(h))), [undefined, 0, 0, undefined, 1, 2, 2, undefined]);
  assert.equal(storyDaVez(lerConfig({ ...base, INSTAGRAM_STORIES_DE_DADOS_HORAS: '' }), as(10)), undefined);
});

test('artes: os cinco tipos têm o aviso de publicidade, a hora da conferência e o texto escapado', () => {
  for (const d of exemplos) {
    const svg = svgDoStoryDeDados(d, ['data:image/png;base64,AA', 'data:image/png;base64,AA', 'data:image/png;base64,AA']);
    assert.match(svg, /Publi · link de afiliado · preço conferido às 10h/, d.tipo);
    assert.match(svg, /R\$/, d.tipo);
    assert.doesNotMatch(svg, /undefined|NaN| & /, d.tipo);
  }
});

test('publicação: sai uma vez no horário, e sem a imagem no ar não marca nada', async () => {
  const banco = new Banco(':memory:');
  const c = lerConfig(base);
  const enviados: string[] = [];
  let noAr = false;
  const cliente = { publicarStory: async (u: string) => (enviados.push(u), 'id') } as any;
  const f = (async () => new Response('', { status: noAr ? 200 : 404, headers: { 'content-type': 'image/png' } })) as typeof fetch;
  await publicarNoInstagram(banco, c, as(10), f, cliente);
  assert.equal(enviados.length, 0);
  assert.equal(banco.textoSalvo(chaveDoStoryPublicado(as(10), 0), 1, as(10)), undefined);
  noAr = true;
  await publicarNoInstagram(banco, c, as(10, 35), f, cliente);
  await publicarNoInstagram(banco, c, as(11), f, cliente);
  assert.deepEqual(enviados, [`https://fulano.github.io/achadinhos/social/${arquivoDoStoryDeDados(as(10), 0)}`]);
});

test('gravação: refaz a arte escolhida enquanto não publicou, e para depois', async () => {
  const banco = new Banco(':memory:');
  const pasta = mkdtempSync(join(tmpdir(), 'story-'));
  const c = lerConfig({ ...base, BLOG_PASTA: pasta });
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
  const f = (async () => new Response(png, { headers: { 'content-type': 'image/png' } })) as typeof fetch;
  assert.equal(await gravarStoryDeDados(banco, c, as(9), f), false, 'sem produtos não há pauta');
  banco.salvarTexto(chaveDoStoryDeDados(as(9), 0), JSON.stringify(exemplos[0]), as(9));
  assert.equal(await gravarStoryDeDados(banco, c, as(9), f), true);
  assert.ok(existsSync(join(pasta, 'social', `dados-${diaDe(as(9))}-0.png`)));
  banco.salvarTexto(chaveDoStoryPublicado(as(10), 0), 'x', as(10));
  assert.equal(await gravarStoryDeDados(banco, c, as(10, 30), f), false);
});
