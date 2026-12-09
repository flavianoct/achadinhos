import assert from 'node:assert/strict';
import { test } from 'node:test';
import { destinosDoWhatsapp, lerConfig } from '../src/config.ts';
import { paginaDaBio } from '../src/bio.ts';
import { montarLegenda } from '../src/social.ts';
import type { OfertaAvaliada } from '../src/types.ts';

const config = lerConfig({ BLOG_URL: 'https://flavianoct.github.io/achadinhos', BLOG_TELEGRAM: 'https://t.me/topfera_achadinhos' });
const oferta: OfertaAvaliada = {
  loja: 'mercadolivre', idProduto: 'MLB1', titulo: 'Chaleira <b>Elétrica</b> 1,8L', preco: 34.41, precoOriginal: 80, desconto: 57,
  link: 'https://produto.mercadolivre.com.br/x?matt_word=topfera', imagem: 'https://img.exemplo/a.png', freteGratis: true, categoria: 'casa', pontos: 10,
};

test('bio: página leva botões do blog e do Telegram, ofertas com link de afiliado e aviso de publi', () => {
  const h = paginaDaBio([oferta], config, new Date('2026-10-03T15:00:00Z'));
  assert.match(h, /href="https:\/\/flavianoct\.github\.io\/achadinhos\/"/);
  assert.match(h, /href="https:\/\/t\.me\/topfera_achadinhos"/);
  assert.match(h, /matt_word=topfera/);
  assert.match(h, /ofertas chegam primeiro/);
  assert.equal(h.split('href="https://t.me/topfera_achadinhos"').length - 1, 3, 'Telegram no topo, no fim e na mensagem de busca sem resultado');
  assert.match(h, /Publi:/);
  assert.match(h, /noindex/);
  assert.ok(!h.includes('<b>Elétrica'), 'título é escapado');
});

test('bio: sem ofertas mostra aviso amigável e ignora links que não são https', () => {
  const h = paginaDaBio([], config, new Date());
  assert.match(h, /estão chegando/);
  const semBlog = paginaDaBio([], lerConfig({}), new Date());
  assert.ok(!semBlog.includes('ofertas chegam primeiro'));
});

test('config: BLOG_INSTAGRAM aceita @, nome ou endereço https e rejeita o resto', () => {
  assert.equal(lerConfig({ BLOG_INSTAGRAM: '@meu.perfil' }).blog.instagramLink, 'https://www.instagram.com/meu.perfil/');
  assert.equal(lerConfig({ BLOG_INSTAGRAM: 'meuperfil' }).blog.instagramLink, 'https://www.instagram.com/meuperfil/');
  assert.equal(lerConfig({ BLOG_INSTAGRAM: 'https://instagram.com/x/' }).blog.instagramLink, 'https://instagram.com/x/');
  assert.equal(lerConfig({ BLOG_INSTAGRAM: 'javascript:alert(1)' }).blog.instagramLink, '');
  assert.equal(lerConfig({}).blog.instagramLink, '');
});

test('bio: mostra todas as ofertas em páginas de 12, com busca sem acento sobre todas e botões de página', async () => {
  const muitas = Array.from({ length: 70 }, (_, i) => ({ ...oferta, idProduto: `MLB${i}`, titulo: i === 40 ? 'Tênis Corrida Masculino' : `Produto ${i}` }));
  const h = paginaDaBio(muitas, config, new Date());
  assert.equal(h.split('<li class="oferta').length - 1, 70, 'todas as ofertas entram na página');
  assert.equal(h.split('class="oferta extra"').length - 1, 58, 'sem JavaScript, só a 1ª página aparece');
  assert.match(h, /Todas as ofertas das últimas 24 horas <span class="total">\(70\)/);
  assert.match(h, /id="paginas"/);
  assert.match(h, /id="q" type="search"/);
  assert.match(h, /data-b="[^"]*tenis corrida masculino[^"]*"/, 'texto de busca sem acento');
  assert.match(h, /split\(\/\\s\+\/\)/, 'o JavaScript da página mantém as barras do regex');
  assert.match(h, /\\u0300-\\u036f/);
  assert.match(h, /id="nada"[^>]*>Não achei esse produto/);

  // Executa o script da página de verdade, com um DOM mínimo, para garantir a paginação e a busca.
  const js = [...h.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]!).find((x) => x.includes("getElementById('paginas')"))!;
  const classes = () => { const c = new Set<string>(); return { add: (x: string) => c.add(x), remove: (x: string) => c.delete(x), contains: (x: string) => c.has(x), toggle: (x: string, v: boolean) => (v ? c.add(x) : c.delete(x)) }; };
  const itens = [...h.matchAll(/<li class="oferta[^"]*" data-b="([^"]*)"/g)].map((m) => ({ b: m[1]!, classList: classes(), getAttribute(n: string) { return n === 'data-b' ? this.b : null; } }));
  const novo = (tag: string): any => ({ tag, textContent: '', attrs: {} as Record<string, string>, setAttribute(k: string, v: string) { this.attrs[k] = v; }, addEventListener(_: string, fn: () => void) { this.fn = fn; } });
  const nav = { hidden: true, filhos: [] as any[], set textContent(_: string) { this.filhos = []; }, appendChild(e: any) { this.filhos.push(e); } };
  const el: Record<string, any> = { q: { value: '', addEventListener(_: string, fn: () => void) { this.fn = fn; } }, lista: { children: itens }, busca: { hidden: true }, info: { textContent: '' }, nada: { classList: classes() }, paginas: nav };
  new Function('document', js)({ getElementById: (id: string) => el[id === 'n' ? '' : id], createElement: novo });
  const visiveis = () => itens.filter((i) => !i.classList.contains('escondido')).map((i) => i.b);
  assert.equal(visiveis().length, 12, '12 por página');
  assert.equal(visiveis()[0], 'produto 0 mercado livre');
  assert.equal(nav.hidden, false);
  assert.deepEqual(nav.filhos.filter((b) => b.tag === 'button').map((b) => b.textContent), ['‹', '1', '2', '3', '4', '5', '6', 'Próxima ›'], '70 ofertas = 6 páginas');
  assert.match(nav.filhos.at(-1).textContent, /Página 1 de 6 · ofertas 1 a 12 de 70/);
  nav.filhos.find((b) => b.textContent === 'Próxima ›').fn();
  assert.equal(visiveis()[0], 'produto 12 mercado livre', 'a próxima página mostra as seguintes');
  nav.filhos.find((b) => b.textContent === '6').fn();
  assert.equal(visiveis().length, 10, 'a última página tem o resto');
  assert.match(nav.filhos.at(-1).textContent, /Página 6 de 6 · ofertas 61 a 70 de 70/);
  el.q.value = 'TENIS';
  el.q.fn();
  assert.deepEqual(visiveis(), ['tenis corrida masculino mercado livre'], 'a busca procura em todas as páginas, sem acento');
  assert.equal(nav.hidden, true, 'um resultado só: sem botões de página');
  assert.equal(el.info.textContent, '1 oferta encontrada');
  el.q.value = 'geladeira';
  el.q.fn();
  assert.equal(el.nada.classList.contains('escondido'), false, 'sem resultado mostra a mensagem com o blog e o Telegram');
});
test('whatsapp: BLOG_WHATSAPP só aceita endereço https do WhatsApp; a bio mostra o botão e o blog os links', async () => {
  const canal = 'https://whatsapp.com/channel/0029VbDtCLD2UPBAGBZ4UO1W';
  assert.equal(lerConfig({ BLOG_WHATSAPP: canal }).blog.whatsappLink, canal);
  assert.equal(lerConfig({ BLOG_WHATSAPP: 'https://chat.whatsapp.com/ABC123' }).blog.whatsappLink, 'https://chat.whatsapp.com/ABC123');
  assert.equal(lerConfig({ BLOG_WHATSAPP: 'https://wa.me/5511999999999' }).blog.whatsappLink, 'https://wa.me/5511999999999');
  assert.equal(lerConfig({ BLOG_WHATSAPP: 'https://exemplo.com/channel/x' }).blog.whatsappLink, '');
  assert.equal(lerConfig({ BLOG_WHATSAPP: 'javascript:alert(1)' }).blog.whatsappLink, '');
  assert.equal(lerConfig({}).blog.whatsappLink, '');

  const comWhats = lerConfig({ BLOG_URL: 'https://flavianoct.github.io/achadinhos', BLOG_TELEGRAM: 'https://t.me/topfera_achadinhos', BLOG_WHATSAPP: canal });
  const h = paginaDaBio([oferta], comWhats, new Date());
  assert.match(h, new RegExp(`class="botao whatsapp" href="${canal}"`));
  assert.match(h, /WhatsApp<small>/);
  assert.ok(!paginaDaBio([oferta], config, new Date()).includes('WhatsApp<small>'), 'sem o valor, o botão não aparece');
});
test('whatsapp: WHATSAPP_DESTINOS aceita canal e grupo, limpa parâmetros do link, tira repetidos e descarta o que não é do WhatsApp', () => {
  const canal = 'https://whatsapp.com/channel/0029VbDtCLD2UPBAGBZ4UO1W';
  const grupo = 'https://chat.whatsapp.com/KRJ3OtHhmZ10XfReNMTIaw';
  assert.deepEqual(destinosDoWhatsapp(`${canal}, ${grupo}?s=cl&p=a&mlu=4&ilr=4&iam=2`), [canal, grupo]);
  assert.deepEqual(destinosDoWhatsapp(`${grupo} ${grupo}?x=1,${canal}`), [grupo, canal]);
  assert.deepEqual(destinosDoWhatsapp('https://exemplo.com/channel/0029VbDtCLD2UPBAGBZ4UO1W,javascript:alert(1),  ,@g.us'), []);
  assert.deepEqual(lerConfig({ WHATSAPP_DESTINOS: canal }).whatsapp.destinos, [canal]);
  assert.deepEqual(lerConfig({}).whatsapp.destinos, []);
});

test('instagram e bio avisam do WhatsApp: legenda com a linha, bio com os botões de canal e grupo', () => {
  const canal = 'https://whatsapp.com/channel/0029VbDtCLD2UPBAGBZ4UO1W';
  const grupo = 'https://chat.whatsapp.com/KRJ3OtHhmZ10XfReNMTIaw';
  const completo = lerConfig({ BLOG_URL: 'https://flavianoct.github.io/achadinhos', BLOG_TELEGRAM: 'https://t.me/topfera_achadinhos', BLOG_WHATSAPP: canal, WHATSAPP_DESTINOS: `${canal},${grupo}` });
  assert.match(montarLegenda(oferta, completo), /📲 No grupo Mata Preço chegam achados assim todo dia.*Entrar é grátis: link na bio/);
  assert.match(montarLegenda(oferta, completo), /O preço de agora está no grupo/);
  const semZap = montarLegenda(oferta, config);
  assert.ok(!/WhatsApp|grupo/i.test(semZap), 'sem WhatsApp configurado, a legenda não promete grupo');
  assert.match(semZap, /O preço de agora está no link da bio/);
  const h = paginaDaBio([oferta], completo, new Date());
  assert.match(h, new RegExp(`href="${canal}"[^>]*>WhatsApp<small>canal de ofertas`));
  assert.match(h, new RegExp(`href="${grupo}"[^>]*>Entrar no grupo do WhatsApp`));
  assert.ok(!paginaDaBio([oferta], lerConfig({ BLOG_WHATSAPP: canal }), new Date()).includes('Entrar no grupo'), 'sem grupo configurado não aparece o botão do grupo');
});

test('bio: a ordem é número, atalhos dos canais, busca e ofertas; o grupo e o blog ficam depois das ofertas', () => {
  const completo = lerConfig({ BLOG_URL: 'https://flavianoct.github.io/achadinhos', BLOG_TELEGRAM: 'https://t.me/topfera_achadinhos', BLOG_WHATSAPP: 'https://whatsapp.com/channel/abc', WHATSAPP_DESTINOS: 'https://chat.whatsapp.com/KRJ3OtHhmZ10XfReNMTIaw' });
  const h = paginaDaBio([oferta], completo, new Date(), [{ numero: 247, titulo: 'Fone', link: 'https://s.shopee.com.br/a' }]);
  const ordem = ['id="numero"', 'class="atalhos"', 'id="busca"', 'id="lista"', 'Entrar no grupo do WhatsApp', 'Ver o blog com guias'].map((x) => h.indexOf(x));
  assert.ok(ordem.every((p) => p > 0), String(ordem));
  assert.deepEqual(ordem, [...ordem].sort((a, b) => a - b));
});

test('bio: banner com a contagem e as ofertas de maior desconto (sem "de" inflado), e prévia do link apontando para ele', async () => {
  const { svgDoBannerDaBio } = await import('../src/moldes.ts');
  const svg = svgDoBannerDaBio([{ foto: 'data:image/jpeg;base64,AAAA', preco: 'R$ 69,99', de: 'R$ 299,00', desconto: 77 }, { preco: 'R$ 16,99' }], 137);
  assert.match(svg, /137 OFERTAS SAÍRAM NAS ÚLTIMAS 24 HORAS/);
  assert.match(svg, /-77%/);
  assert.equal(svg.split('<image ').length - 1, 1, 'só a oferta com foto leva imagem');
  assert.ok(!svgDoBannerDaBio([{ foto: 'javascript:x', preco: 'R$ 1,00' }], 1).includes('<image'), 'só data URI de imagem entra');
  assert.match(svgDoBannerDaBio([], 1), /1 OFERTA SAIU/);
  const h = paginaDaBio([oferta], config, new Date('2026-10-03T15:00:00Z'));
  assert.match(h, /<meta property="og:image" content="https:\/\/flavianoct\.github\.io\/achadinhos\/bio-ofertas\.png\?v=\d+">/);
});

test('bio: banner prefere ofertas das últimas horas, categorias diferentes, e não repete as dos últimos banners', async () => {
  const { escolherParaOBanner } = await import('../src/bio.ts');
  const agora = new Date('2026-12-08T20:00:00-03:00');
  const h = (horas: number) => agora.getTime() - horas * 3_600_000;
  const c = (id: string, categoria: string, desconto: number, horas: number) => ({ o: { ...oferta, idProduto: id, categoria, desconto, precoOriginal: 100, preco: 100 - desconto }, criadoEm: h(horas) });
  const lista = [c('A', 'casa', 70, 10), c('B', 'casa', 40, 1), c('C', 'casa', 35, 1), c('D', 'tech', 30, 2), c('E', 'pet', 20, 1), c('F', 'moda', 60, 12), c('G', 'beleza', 65, 11)];
  const ids = (r: Array<{ o: { idProduto: string } }>) => r.map((x) => x.o.idProduto);
  const desc = (o: OfertaAvaliada) => o.desconto ?? 0;
  assert.deepEqual(ids(escolherParaOBanner(lista, agora, desc)), ['B', 'D', 'E', 'C'], 'as recentes primeiro, uma por categoria, mesmo com desconto menor que as antigas');
  assert.deepEqual(ids(escolherParaOBanner(lista, agora, desc, ['mercadolivre:B', 'mercadolivre:D', 'mercadolivre:E'])), ['C', 'G', 'F', 'A'], 'as dos últimos banners ficam de fora; categoria repetida só no fim');
});
