import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { gerarBlog } from '../src/blog.ts';
import { lerConfig } from '../src/config.ts';
import { Banco } from '../src/db.ts';
import { opcoesDeGrupo } from '../src/grupos-do-site.ts';

const G = (c: string) => `https://chat.whatsapp.com/${c.repeat(12)}`;
const C = (c: string) => `https://whatsapp.com/channel/${c.repeat(12)}`;

test('grupos do site: geral primeiro, um cartão por nicho, cheio dá lugar ao próximo e pausado some', () => {
  const env = { WHATSAPP_DESTINOS: `${C('a')},${G('b')}`, WHATSAPP_ROTAS: `pet=${G('c')},pet=${G('d')},tech=${C('e')},moda=${G('f')},casa=${G('g')}`, WHATSAPP_CHEIOS: `${G('c')},${G('g')}`, WHATSAPP_PAUSADOS: G('f'), ROTAS_TELEGRAM: 'tech=@canaldetech' };
  const o = opcoesDeGrupo(lerConfig(env));
  assert.deepEqual(o.map((x) => x.nicho), ['geral', 'pet', 'tech'], 'moda pausada e casa sem vaga ficam de fora');
  assert.deepEqual(o[0]!.links.map((l) => l.link), [G('b'), C('a')]);
  assert.deepEqual(o[1]!.links.map((l) => l.link), [G('d')], 'o grupo cheio não recebe gente nova');
  assert.deepEqual(o[2]!.links.map((l) => l.link), [C('e'), 'https://t.me/canaldetech']);
  assert.deepEqual(opcoesDeGrupo(lerConfig({})), []);
});

test('grupos do site: nicho criado pelo dono aparece sozinho na página inicial e em grupos.html', async () => {
  const pasta = mkdtempSync(join(tmpdir(), 'grupos-'));
  const env = { BLOG_ATIVO: '1', BLOG_URL: 'https://matapreco.com.br', BLOG_PASTA: pasta, BLOG_IA: 'nenhuma', NICHOS_NOVOS: 'vinhos:Vinhos:🍷:vinho tinto;taca de vinho', WHATSAPP_ROTAS: `vinhos=${G('v')}` };
  try {
    await gerarBlog(new Banco(':memory:'), lerConfig(env), new Date('2026-12-24T15:00:00Z'));
    for (const f of ['index.html', 'grupos.html']) {
      const h = readFileSync(join(pasta, f), 'utf8');
      assert.ok(h.includes(G('v')) && h.includes('🍷') && h.includes('Vinhos'), f);
    }
    const pagina = readFileSync(join(pasta, 'grupos.html'), 'utf8');
    assert.ok(pagina.includes('<button type="button" data-n="vinhos">') && pagina.includes('data-t="grupo"') && pagina.includes('href="bio.html"'), 'escolha por assunto e por tipo, e o que saiu hoje');
    assert.ok(!pagina.includes('<button type="button" data-t="telegram">'), 'só oferece o tipo que existe');
    assert.match(readFileSync(join(pasta, 'sitemap.xml'), 'utf8'), /grupos\.html/);
  } finally {
    lerConfig({});
  }
});
