import assert from 'node:assert/strict';
import { test } from 'node:test';
import { coletarCanais, extrairMensagensDoCanal, itensDoCanal, nomeDoCanal, textoDoHtml } from '../src/fontes/telegram-canais.ts';

const AFIL = { mercadolivre: { mattWord: 'meuword', mattTool: '123' } };
const AGORA = Date.parse('2026-12-19T12:00:00+00:00');

// Recorte no formato da página pública t.me/s/NOME.
const msg = (n: number, hora: string, corpo: string, foto = '') => `<div class="tgme_widget_message_wrap js-widget_message_wrap"><div class="tgme_widget_message text_not_supported_wrap js-widget_message" data-post="ofertas_teste/${n}" data-view="x">
${foto ? `<a class="tgme_widget_message_photo_wrap 123 js-message_photo" style="width:800px;background-image:url('${foto}')" href="https://t.me/ofertas_teste/${n}"></a>` : ''}
<div class="tgme_widget_message_text js-message_text" dir="auto">${corpo}</div>
<div class="tgme_widget_message_footer"><a class="tgme_widget_message_date" href="https://t.me/ofertas_teste/${n}"><time datetime="${hora}" class="time">12:00</time></a></div></div></div>`;
const PAGINA = `<html><body><section class="tgme_channel_history js-message_history">
${msg(1, '2026-12-19T11:50:00+00:00', '<i class="emoji" style="background-image:url(\'//x/e.png\')"><b>🔥</b></i> <b>Fone JBL Tune 520BT Bluetooth</b><br/>De R$ 299 por R$ 199,90<br/><br/><a href="https://meli.la/abc123" target="_blank" rel="noopener">https://meli.la/abc1…</a>', 'https://cdn4.telesco.pe/file/foto1.jpg')}
${msg(2, '2026-12-19T11:55:00+00:00', 'Lista: <a href="https://meli.la/aaa111">um</a> e <a href="https://meli.la/bbb222">dois</a> R$ 10')}
${msg(3, '2026-12-19T11:58:00+00:00', 'Panela Elétrica de Arroz Mondial 5 xícaras<br/>R$ 129,90<br/><a href="https://www.amazon.com.br/dp/B0ABC12345">amazon</a>')}
</section></body></html>`;

test('canais: nome do canal aceita @, t.me e t.me/s', () => {
  assert.equal(nomeDoCanal('@ofertas_teste'), 'ofertas_teste');
  assert.equal(nomeDoCanal('https://t.me/s/ofertas_teste?before=10'), 'ofertas_teste');
  assert.equal(nomeDoCanal('t.me/ofertas_teste'), 'ofertas_teste');
  assert.equal(nomeDoCanal('a b'), undefined);
});

test('canais: texto do HTML troca link encurtado pelo endereço de verdade e decodifica entidades', () => {
  assert.equal(textoDoHtml('A &amp; B<br/><a href="https://meli.la/x1">https://meli.la/…</a>'), 'A & B\n https://meli.la/x1');
});

test('canais: lê mensagens da página e só aceita UM produto do ML com preço claro', () => {
  const msgs = extrairMensagensDoCanal(PAGINA);
  assert.equal(msgs.length, 3);
  assert.equal(msgs[0]!.post, 'ofertas_teste/1');
  assert.equal(msgs[0]!.imagem, 'https://cdn4.telesco.pe/file/foto1.jpg');
  const itens = itensDoCanal(msgs, 'ofertas_teste');
  assert.equal(itens.length, 1, 'lista com 2 links e oferta da Amazon ficam de fora');
  assert.equal(itens[0]!.titulo, 'Fone JBL Tune 520BT Bluetooth');
  assert.equal(itens[0]!.preco, 199.9);
  assert.equal(itens[0]!.precoOriginal, 299);
  assert.equal(itens[0]!.link, 'https://meli.la/abc123');
  assert.equal(itens[0]!.criadoEm, Date.parse('2026-12-19T11:50:00+00:00'));
  assert.equal(itensDoCanal(msgs, 'x', ['jbl']).length, 0, 'palavra bloqueada');
});

test('canais (robô): coleta de ponta a ponta com o NOSSO código (rede simulada)', async () => {
  const vitrine = '<meta property="og:title" content="Fone JBL Tune 520BT Bluetooth - R$ 189,90"/><script>{"url":"www.mercadolivre.com.br\\u002Ffone-jbl-tune-520bt-bluetooth\\u002Fp\\u002FMLB1234567"}</script>';
  const pedidos: string[] = [];
  const fetchFalso = (async (url: string) => {
    const u = String(url);
    pedidos.push(u);
    if (u === 'https://t.me/s/ofertas_teste') return new Response(PAGINA, { status: 200 });
    if (u === 'https://t.me/s/sumido') return new Response('<html></html>', { status: 200 });
    if (u.startsWith('https://meli.la/abc123')) return new Response('', { status: 301, headers: { location: 'https://www.mercadolivre.com.br/social/outro?matt_word=outro&ref=x' } });
    if (u.includes('/social/outro')) return new Response(vitrine, { status: 200 });
    return new Response('', { status: 404 });
  }) as unknown as typeof fetch;
  const r = await coletarCanais({ canais: ['@ofertas_teste', 'sumido'], afiliados: AFIL, agora: AGORA, intervaloMs: 0 }, fetchFalso);
  assert.equal(r.ofertas.length, 1);
  const o = r.ofertas[0]!;
  assert.equal(o.idProduto, 'MLB1234567');
  assert.equal(o.preco, 189.9);
  assert.match(o.link, /matt_word=meuword/);
  assert.doesNotMatch(o.link, /outro/);
  assert.equal(o.imagem, 'https://cdn4.telesco.pe/file/foto1.jpg');
  assert.match(r.porCanal.find((c) => c.canal === 'sumido')!.erro!, /sem mensagens/);
  assert.ok(!pedidos.some((p) => p.includes('/MLB1234567')), 'a página do produto nunca é aberta');
});

test('canais (robô): sem código de afiliado ou sem canais não coleta; nenhum canal abrindo vira erro', async () => {
  const f = (async () => new Response('', { status: 403 })) as unknown as typeof fetch;
  assert.match((await coletarCanais({ canais: ['x1234'], afiliados: {} }, f)).erro!, /MATT/);
  assert.match((await coletarCanais({ canais: [], afiliados: AFIL }, f)).erro!, /TELEGRAM_CANAIS/);
  assert.match((await coletarCanais({ canais: ['canal_a'], afiliados: AFIL }, f)).erro!, /nenhum canal abriu.*403/);
});

test('canais (robô): frase de efeito no lugar do nome vale o produto da vitrine se o preço bater, com o nome oficial do ML', async () => {
  const pagina = msg(9, '2026-12-19T11:50:00+00:00', '2 LITROS PRA FACILITAR A LAVAGEM!<br/>Por R$ 59,59<br/><a href="https://meli.la/pulv99">https://meli.la/pulv99</a>');
  const vitrine = (preco: string) => `<meta property="og:title" content="Pulverizador de Espuma Elétrico 2L USB-C - R$ ${preco}"/><script>{"url":"www.mercadolivre.com.br\\u002Fpulverizador-de-espuma-eletrico-2l-usb-c\\u002Fp\\u002FMLB82389361"}</script>`;
  const rede = (preco: string) => (async (url: string) => {
    const u = String(url);
    if (u.startsWith('https://t.me/s/')) return new Response(pagina, { status: 200 });
    if (u.startsWith('https://meli.la/pulv99')) return new Response('', { status: 301, headers: { location: 'https://www.mercadolivre.com.br/social/outro?ref=x' } });
    if (u.includes('/social/outro')) return new Response(vitrine(preco), { status: 200 });
    return new Response('', { status: 404 });
  }) as unknown as typeof fetch;
  const r = await coletarCanais({ canais: ['ofertas_teste'], afiliados: AFIL, agora: AGORA, intervaloMs: 0 }, rede('59,59'));
  assert.equal(r.ofertas.length, 1);
  assert.equal(r.ofertas[0]!.titulo, 'Pulverizador de Espuma Elétrico 2L USB-C');
  assert.equal(r.ofertas[0]!.idProduto, 'MLB82389361');
  const longe = await coletarCanais({ canais: ['ofertas_teste'], afiliados: AFIL, agora: AGORA, intervaloMs: 0 }, rede('99,90'));
  assert.equal(longe.ofertas.length, 0, 'preço muito diferente: não confia');
});

test('canais: tira convite do canal e regra do cupom, e entende preço sem R$; oferta junto com outra loja segue fora', async () => {
  const { normalizarTextoDoCanal } = await import('../src/fontes/telegram-canais.ts');
  // @ts-ignore: módulo .mjs puro, sem tipos
  const { itemDaMensagem } = await import('../enviador/espelho.mjs');
  const item = (t: string) => itemDaMensagem(normalizarTextoDoCanal(t), { agora: 1 });
  const kotas = item('BEBER CORRENDO CANSA\n🥤 Copo Térmico Electrolux 560ml\n🔥 DE 111 | POR 57,85 no Pix\n⭐️Anúncio | ML\n🔗  https://meli.la/1q8SE4z\n🔗 Encaminhe pra um amigo:  https://promo.clubekotas.com.br/EntreNoClube');
  assert.equal(kotas.preco, 57.85);
  assert.equal(kotas.precoOriginal, 111);
  assert.equal(kotas.link, 'https://meli.la/1q8SE4z');
  const bambu = item('#MercadoLivre\nBambu Lab A1 Sem AMS\nPor: R$ 2.449\n(1x no crédito Mercado Pago)\n🏷 Cupom: MELIGARANTEHOJE\n10% OFF acima de R$ 199, máx de R$ 100\n🔗Link do produto:\n https://meli.la/1h7KsTw');
  assert.equal(bambu.preco, 2449);
  assert.equal(bambu.titulo, 'Bambu Lab A1 Sem AMS');
  assert.equal(item('Sofá Retrátil 2 lugares\nPOR 849,91\nhttps://meli.la/1q8SE4z\nhttps://link.amazon/B02lyi1WV'), undefined, 'ML e Amazon na mesma mensagem');
  assert.equal(item('Torradeira Tostapane 800w\nPOR 86,31 em até 3x\nhttps://meli.la/2dCAcQG').preco, 86.31);
});

test('canais: nome do ML sem entidades HTML', async () => {
  const { desescaparHtml } = await import('../src/fontes/espelho.ts');
  assert.equal(desescaparHtml('Monitor 27&quot; Aoc 21.5&#x27;&#x27; Preto &amp; Branco'), `Monitor 27" Aoc 21.5'' Preto & Branco`);
});

test('canais: preço "de" vem da vitrine do ML quando os números conversam', async () => {
  const { precoAnteriorDaVitrine } = await import('../src/fontes/espelho.ts');
  const html = '{"price":{"previous_price":{"value":599,"currency":"BRL"},"current_price":{"value":389.9}},"discount_label":{"text":"34% OFF"},"discount_pct":34} {"previous_price":{"value":100}}';
  assert.equal(precoAnteriorDaVitrine(html, 389.9), 599);
  assert.equal(precoAnteriorDaVitrine(html, 250), undefined, 'desconto calculado (58%) não bate com 34%');
  assert.equal(precoAnteriorDaVitrine(html, undefined), undefined);
  assert.equal(precoAnteriorDaVitrine('{"discount_pct":34}', 389.9), undefined);
});

test('canais (robô): oferta só com "por" ganha o "de" da vitrine', async () => {
  const pagina = msg(7, '2026-12-19T11:50:00+00:00', 'Fogão Cooktop gás Braslar 5 bocas Bivolt<br/>Por 389,90 no pix<br/><a href="https://meli.la/1q8SE4z">https://meli.la/1q8SE4z</a>');
  const vitrine = '<meta property="og:title" content="Fogão Cooktop Braslar 5 Bocas Bivolt - R$ 389,90"/><script>{"url":"www.mercadolivre.com.br\\u002Ffogao-cooktop-braslar-5-bocas-bivolt\\u002Fp\\u002FMLB23456789","price":{"previous_price":{"value":599}},"discount_pct":34}</script>';
  const rede = (async (url: string) => {
    const u = String(url);
    if (u.startsWith('https://t.me/s/')) return new Response(pagina, { status: 200 });
    if (u.startsWith('https://meli.la/1q8SE4z')) return new Response('', { status: 301, headers: { location: 'https://www.mercadolivre.com.br/social/outro?ref=x' } });
    if (u.includes('/social/outro')) return new Response(vitrine, { status: 200 });
    return new Response('', { status: 404 });
  }) as unknown as typeof fetch;
  const r = await coletarCanais({ canais: ['ofertas_teste'], afiliados: AFIL, agora: AGORA, intervaloMs: 0 }, rede);
  assert.equal(r.ofertas.length, 1);
  assert.equal(r.ofertas[0]!.precoOriginal, 599);
  assert.equal(r.ofertas[0]!.desconto, 35);
});

test('canais (robô): a foto do produto vem do ML (og:image em tamanho grande), mesmo se a mensagem não tem foto', async () => {
  const pagina = msg(7, '2026-12-19T11:50:00+00:00', '<b>Fone JBL Tune 520BT Bluetooth</b><br/>De R$ 299 por R$ 199,90<br/><a href="https://meli.la/semfoto">https://meli.la/semfoto</a>');
  const vitrine = '<meta property="og:title" content="Fone JBL Tune 520BT Bluetooth - R$ 189,90"/><meta property="og:image" content="https://http2.mlstatic.com/D_NQ_NP_924225-MLB112891519339_062026-P.webp"/><script>{"url":"www.mercadolivre.com.br\\u002Ffone-jbl-tune-520bt-bluetooth\\u002Fp\\u002FMLB1234567"}</script>';
  const rede = (async (url: string) => {
    const u = String(url);
    if (u === 'https://t.me/s/ofertas_teste') return new Response(`<html>${pagina}</html>`, { status: 200 });
    if (u.startsWith('https://meli.la/semfoto')) return new Response('', { status: 301, headers: { location: 'https://www.mercadolivre.com.br/social/outro?ref=x' } });
    if (u.includes('/social/outro')) return new Response(vitrine, { status: 200 });
    return new Response('', { status: 404 });
  }) as unknown as typeof fetch;
  const r = await coletarCanais({ canais: ['ofertas_teste'], afiliados: AFIL, agora: AGORA, intervaloMs: 0 }, rede);
  assert.equal(r.ofertas.length, 1);
  assert.equal(r.ofertas[0]!.imagem, 'https://http2.mlstatic.com/D_Q_NP_2X_924225-MLB112891519339_062026-AB.webp');
});

test('canais: sem foto na mensagem, usa a capa do vídeo ou a imagem da prévia do link', () => {
  const corpo = 'Fone JBL<br/>R$ 199,90<br/><a href="https://meli.la/abc123">x</a>';
  const video = msg(4, '2026-12-19T11:50:00+00:00', corpo).replace('<div class="tgme_widget_message_text', `<a class="tgme_widget_message_video_player"><i class="tgme_widget_message_video_thumb" style="background-image:url('https://cdn4.telesco.pe/file/capa.jpg')"></i></a><div class="tgme_widget_message_text`);
  const previa = msg(5, '2026-12-19T11:50:00+00:00', corpo).replace('<div class="tgme_widget_message_footer', `<a class="tgme_widget_message_link_preview" href="https://meli.la/abc123"><i class="link_preview_image" style="background-image:url('https://cdn4.telesco.pe/file/previa.jpg')"></i></a><div class="tgme_widget_message_footer`);
  const [v, p] = extrairMensagensDoCanal(`<html>${video}${previa}</html>`);
  assert.equal(v!.imagem, 'https://cdn4.telesco.pe/file/capa.jpg');
  assert.equal(p!.imagem, 'https://cdn4.telesco.pe/file/previa.jpg');
});
