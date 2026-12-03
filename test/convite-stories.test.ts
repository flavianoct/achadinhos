import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { lerConfig } from '../src/config.ts';
import { Banco } from '../src/db.ts';
import { Instagram, publicarNoInstagram } from '../src/instagram.ts';
import { svgDoConviteAosCanais } from '../src/moldes.ts';
import { arquivoDoConviteDoStory, canaisDoStory, conviteDaVez, dadosDoConviteDoStory, gravarConviteDoStory } from '../src/vitrine.ts';

const WHATS = 'https://whatsapp.com/channel/0029VbDtCLD2UPBAGBZ4UO1W';
const base = { INSTAGRAM_ATIVO: '1', INSTAGRAM_TOKEN: 'tok', INSTAGRAM_USER_ID: '1789', BLOG_URL: 'https://fulano.github.io/achadinhos', HORA_INICIO: '8', HORA_FIM: '23', TELEGRAM_CHAT_ID: '@matapreco', BLOG_WHATSAPP: WHATS, INSTAGRAM_RESUMO_HORA: '0', INSTAGRAM_DATA_HORA: '0' };
/** Hora de Brasília (UTC-3) em 03/12/2026. */
const as = (h: number, m = 0) => new Date(Date.UTC(2026, 11, 3, h + 3, m));

test('convite nos Stories: padrão 12h e 20h, no máximo 2 por dia, e 0 desliga', () => {
  assert.deepEqual(lerConfig(base).instagram.conviteHoras, [12, 20]);
  assert.deepEqual(lerConfig({ ...base, INSTAGRAM_CONVITE_STORIES_HORAS: '9,14,19' }).instagram.conviteHoras, [9, 14]);
  assert.deepEqual(lerConfig({ ...base, INSTAGRAM_CONVITE_STORIES: '0' }).instagram.conviteHoras, []);
  const c = lerConfig(base);
  assert.equal(conviteDaVez(c, as(11)), undefined);
  assert.equal(conviteDaVez(c, as(12, 30)), 0);
  assert.equal(conviteDaVez(c, as(15)), undefined, 'passou da tolerância de 3 horas');
  assert.equal(conviteDaVez(c, as(21)), 1);
});

test('convite nos Stories: mostra só os canais configurados, sem inventar link', () => {
  assert.deepEqual(canaisDoStory(lerConfig(base)).map((c) => [c.tipo, c.detalhe]), [['telegram', 'ou procure @matapreco'], ['whatsapp', 'sem mostrar o seu número']]);
  // Telegram com ID numérico e sem BLOG_TELEGRAM: não há link público, só o WhatsApp.
  assert.deepEqual(canaisDoStory(lerConfig({ ...base, TELEGRAM_CHAT_ID: '-100123' })).map((c) => c.tipo), ['whatsapp']);
  assert.equal(dadosDoConviteDoStory(lerConfig({ ...base, TELEGRAM_CHAT_ID: '-100123', BLOG_WHATSAPP: '' }), as(12), 0), undefined, 'sem canal, sem Story');
  // Os dois do dia têm gatilhos diferentes.
  const c = lerConfig(base);
  assert.notEqual(dadosDoConviteDoStory(c, as(12), 0)!.gatilho, dadosDoConviteDoStory(c, as(20), 1)!.gatilho);
  const svg = svgDoConviteAosCanais(dadosDoConviteDoStory(c, as(12), 0)!);
  assert.match(svg, /Canal no Telegram/);
  assert.match(svg, /Canal no WhatsApp/);
  assert.match(svg, /TOQUE NO LINK DA BIO/);
  assert.doesNotMatch(svg, /R\$/);
});

test('convite nos Stories: grava a arte uma hora antes e publica uma vez por horário, fora da cota dos Stories de produto', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'convite-'));
  const cfg = lerConfig({ ...base, BLOG_PASTA: dir, INSTAGRAM_STORIES_POR_DIA: '0' });
  assert.equal(await gravarConviteDoStory(cfg, as(10)), false, 'cedo demais');
  assert.equal(await gravarConviteDoStory(cfg, as(11, 10)), true, 'uma hora antes');
  const arquivo = join(dir, 'social', arquivoDoConviteDoStory(as(12), 0));
  assert.ok(existsSync(arquivo));
  const png = readFileSync(arquivo);
  assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [1080, 1920]);

  const banco = new Banco(':memory:');
  const stories: string[] = [];
  const f = (async (url: string, init: any = {}) => {
    const u = String(url);
    const corpo = new URLSearchParams(init.body ? String(init.body) : '');
    if ((init.method ?? 'GET') === 'HEAD') return new Response(null, { status: 200 });
    if (corpo.get('media_type') === 'STORIES') stories.push(corpo.get('image_url')!);
    if (u.includes('/media_publish')) return new Response(JSON.stringify({ id: 'p' }));
    if (u.endsWith('/media')) return new Response(JSON.stringify({ id: 'c' }));
    return new Response(JSON.stringify({ status_code: 'FINISHED' }));
  }) as unknown as typeof fetch;
  const cliente = new Instagram('tok', '1789', f, 0);
  await publicarNoInstagram(banco, cfg, as(11), f, cliente);
  assert.equal(stories.length, 0, 'antes da hora não publica');
  await publicarNoInstagram(banco, cfg, as(12, 5), f, cliente);
  await publicarNoInstagram(banco, cfg, as(13), f, cliente);
  assert.deepEqual(stories, [`https://fulano.github.io/achadinhos/social/${arquivoDoConviteDoStory(as(12), 0)}`], 'uma vez só, mesmo com a cota de produto zerada');
  await publicarNoInstagram(banco, cfg, as(20, 15), f, cliente);
  assert.equal(stories.length, 2);
  assert.match(stories[1]!, /convite-2026-12-03-1\.png$/);
  // Desligado: nada.
  const desligado: string[] = [];
  stories.length = 0;
  await publicarNoInstagram(new Banco(':memory:'), lerConfig({ ...base, BLOG_PASTA: dir, INSTAGRAM_CONVITE_STORIES: '0' }), as(12, 5), f, cliente);
  assert.deepEqual(stories.filter((s) => s.includes('convite-')), desligado);
});
