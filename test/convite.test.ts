import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { agendaDosConvites, convitesDeHoje, ehConviteDeCanal, horariosDosConvites, linkDoGrupo, linkDosGrupos, linksDosCanais, saudacaoDaHora, textoDoBlog, textoDoConvite } from '../src/convite.ts';
// @ts-ignore: módulo .mjs puro, sem tipos
import { textoParaDestino } from '../enviador/logica.mjs';
import { lerConfig } from '../src/config.ts';
import { Banco } from '../src/db.ts';
import { publicarControle } from '../src/exportar.ts';
import { atualizarRodape, montarMensagemWhatsapp, rodapeDoWhatsapp } from '../src/mensagem.ts';
import { Robo } from '../src/robo.ts';
import { Telegram } from '../src/telegram.ts';
import type { OfertaAvaliada } from '../src/types.ts';

const canal = 'https://whatsapp.com/channel/0029VbDtCLD2UPBAGBZ4UO1W';
const grupo = 'https://chat.whatsapp.com/KRJ3OtHhmZ10XfReNMTIaw';
const base = { BLOG_URL: 'https://flavianoct.github.io/achadinhos', BLOG_TELEGRAM: 'https://t.me/canal', BLOG_INSTAGRAM: '@perfil', BLOG_WHATSAPP: canal, WHATSAPP_DESTINOS: `${canal},${grupo}`, HORA_INICIO: '8', HORA_FIM: '23', CONVITE_ATIVO: '1' };
// Sem o site publicado não há página de grupos: vale o convite antigo, com os links dos canais.
const semSite = { ...base, BLOG_URL: '' };
const DIA = '2026-10-08';
const PAGINA = 'https://flavianoct.github.io/achadinhos/grupos.html';
const noMs = (hhmm: string) => Date.parse(`${DIA}T${hhmm}:00-03:00`);

test('convite: chamada curta com gatilho, as mesmas ofertas do grupo sem mostrar o número, e os DOIS canais', () => {
  const config = lerConfig(semSite);
  assert.deepEqual(linksDosCanais(config).map((l) => l.rotulo), ['Canal do WhatsApp', 'Canal do Telegram'], 'o grupo não entra: o convite é para quem não curte grupo');
  const texto = textoDoConvite(config, 2, 9);
  assert.match(texto, /^Bom dia! 🔎 Viu no Instagram e quer saber o preço\? Ele está no canal\.\nMesmas ofertas do grupo, sem mostrar o seu número e sem barulho\./);
  assert.ok(texto.includes(canal) && texto.includes('https://t.me/canal') && !texto.includes(grupo), 'os dois canais, sem o grupo');
  assert.match(texto, /\n👇 [^\n]+\n📢 Canal do WhatsApp: https:[^\n]+\n✈️ Canal do Telegram: https:/, 'uma chamada para agir logo acima dos links');
  assert.ok(texto.split("\n").length <= 7 && texto.length < 330, 'curto');
  assert.deepEqual([saudacaoDaHora(8), saudacaoDaHora(12), saudacaoDaHora(17), saudacaoDaHora(18), saudacaoDaHora(23)], ['Bom dia', 'Boa tarde', 'Boa tarde', 'Boa noite', 'Boa noite']);
  // Só um dos canais configurado: divulga esse; nenhum: sem texto.
  assert.ok(textoDoConvite(lerConfig({ BLOG_TELEGRAM: 'https://t.me/canal' }), 0, 9).includes('t.me/canal'));
  assert.ok(!textoDoConvite(lerConfig({ BLOG_TELEGRAM: 'https://t.me/canal' }), 0, 9).includes('WhatsApp'));
  assert.equal(textoDoConvite(lerConfig({}), 0, 9), '');
  // As 8 variantes dizem coisas diferentes, cada uma com seu gatilho, e todas são curtas.
  const todas = Array.from({ length: 8 }, (_, v) => textoDoConvite(config, v, 14));
  assert.equal(new Set(todas).size, 8);
  for (const t of todas) assert.match(t, /número|grupo/, 'toda mensagem fala para quem não curte grupo nem mostrar o número');
  for (const t of todas) assert.ok(t.length < 330);
});

test('convite: cada lugar convida só para os OUTROS canais (o Telegram não convida para o Telegram, o canal do WhatsApp não convida para si)', () => {
  const config = lerConfig(semSite);
  const rotulos = (lugar: 'telegram' | 'whatsapp-canal' | 'whatsapp-grupo') => linksDosCanais(config, lugar).map((l) => l.rotulo);
  assert.deepEqual(rotulos('telegram'), ['Canal do WhatsApp'], 'no Telegram: só o canal do WhatsApp');
  assert.deepEqual(rotulos('whatsapp-canal'), ['Canal do Telegram'], 'no canal do WhatsApp: só o Telegram');
  assert.deepEqual(rotulos('whatsapp-grupo'), ['Canal do WhatsApp', 'Canal do Telegram'], 'no grupo: os dois');
  const noTelegram = textoDoConvite(config, 0, 9, 'telegram');
  assert.ok(noTelegram.includes(canal) && !noTelegram.includes('t.me/canal'), 'o texto do Telegram leva ao WhatsApp e não ao Telegram');
  const noCanal = textoDoConvite(config, 0, 9, 'whatsapp-canal');
  assert.ok(noCanal.includes('https://t.me/canal') && !noCanal.includes(canal), 'o texto do canal do WhatsApp leva ao Telegram e não ao WhatsApp');
  const noGrupo = textoDoConvite(config, 0, 9, 'whatsapp-grupo');
  assert.ok(noGrupo.includes(canal) && noGrupo.includes('https://t.me/canal') && !noGrupo.includes(grupo), 'o do grupo leva aos dois canais, nunca ao próprio grupo');
  // Sem o link do outro canal não há o que divulgar naquele lugar.
  assert.equal(textoDoConvite(lerConfig({ BLOG_TELEGRAM: 'https://t.me/canal' }), 0, 9, 'telegram'), '', 'só o Telegram configurado: o Telegram não tem para onde convidar');
  assert.equal(textoDoConvite(lerConfig({ BLOG_WHATSAPP: canal }), 0, 9, 'whatsapp-canal'), '', 'só o canal do WhatsApp configurado: ele não tem para onde convidar');
});

test('enviador: o convite vai com o texto certo para cada destino (canal ou grupo); mensagem sem textos usa o texto de sempre', () => {
  const convite = { id: 'convite:x:0', texto: 'so Telegram', textos: { canal: 'so Telegram', grupo: 'os dois' } };
  assert.equal(textoParaDestino(convite, '120363171744447809@newsletter'), 'so Telegram');
  assert.equal(textoParaDestino(convite, '120363000000000000@g.us'), 'os dois');
  assert.equal(textoParaDestino({ id: 'a', texto: 'oferta' }, '1@g.us'), 'oferta');
  assert.equal(textoParaDestino({ id: 'b', texto: 'velho', textos: { canal: '', grupo: '' } }, '1@g.us'), 'velho', 'texto vazio cai no texto de sempre');
});

test('convite: os horários são sorteados por dia, espalhados no horário de postagem e sempre os mesmos para o mesmo dia', () => {
  const config = lerConfig(base);
  const a = horariosDosConvites(config, DIA);
  assert.equal(a.length, 3);
  assert.deepEqual(horariosDosConvites(config, DIA), a, 'o mesmo dia sorteia o mesmo');
  assert.notDeepEqual(horariosDosConvites(config, '2026-10-09'), horariosDosConvites(config, DIA).map((t) => t + 86_400_000), 'outro dia, outro sorteio');
  // Dentro do horário (9h às 22h), em ordem, e uma hora ou mais de distância entre vizinhos (uma faixa cada).
  for (const t of a) assert.ok(t >= noMs('09:00') && t <= noMs('22:00'), new Date(t).toISOString());
  assert.deepEqual([...a].sort((x, y) => x - y), a);
  for (let i = 1; i < a.length; i++) assert.ok(a[i]! - a[i - 1]! >= 3_600_000 / 2, 'espalhados');
  assert.equal(horariosDosConvites(lerConfig({ ...base, CONVITES_POR_DIA: '0' }), DIA).length, 0);
  assert.equal(horariosDosConvites(lerConfig({ ...base, CONVITES_POR_DIA: '50' }), DIA).length, 6, 'no máximo 6 por dia');
});

test('convite: só aparece na hora sorteada e até 3 horas depois; desligado não aparece; cada convite tem texto e id próprios', () => {
  const config = lerConfig(base);
  const [primeiro, segundo] = horariosDosConvites(config, DIA) as [number, number];
  assert.deepEqual(convitesDeHoje(config, new Date(primeiro - 60_000)), [], 'antes da hora');
  const naHora = convitesDeHoje(config, new Date(primeiro + 60_000));
  assert.deepEqual(naHora.map((c) => c.id), [`convite:${DIA}:0`]);
  assert.equal(naHora[0]!.criadoEm, primeiro);
  assert.deepEqual(convitesDeHoje(config, new Date(primeiro + 4 * 3_600_000)).filter((c) => c.numero === 0), [], 'depois da validade (3 horas)');
  const depois = convitesDeHoje(config, new Date(segundo + 60_000));
  assert.ok(depois.some((c) => c.numero === 1));
  assert.deepEqual(convitesDeHoje(lerConfig({ ...base, CONVITE_ATIVO: '0' }), new Date(primeiro + 60_000)), [], 'desligado');
  // Convites do mesmo dia usam variantes diferentes (nunca o mesmo texto duas vezes).
  const textos = horariosDosConvites(config, DIA).flatMap((t) => convitesDeHoje(config, new Date(t + 1000)).filter((c) => c.criadoEm === t).map((c) => c.textos.whatsappGrupo.replace(/^(Bom dia|Boa tarde|Boa noite)/, '')));
  assert.equal(new Set(textos).size, 3);
});

test('rodapé: cada oferta do WhatsApp termina com uma linha curta (Telegram e Instagram), depois do link da oferta', () => {
  const o: OfertaAvaliada = { loja: 'shopee', idProduto: '1', titulo: 'Produto', preco: 10, link: 'https://s.shopee.com.br/x', categoria: 'casa', pontos: 1 };
  const config = lerConfig(base);
  assert.equal(rodapeDoWhatsapp(config), '📲 Siga também: ✈️ t.me/canal · 📸 instagram.com/perfil');
  const msg = montarMensagemWhatsapp(o, rodapeDoWhatsapp(config));
  assert.ok(msg.trimEnd().endsWith('📸 instagram.com/perfil'), 'o rodapé fica no fim');
  assert.ok(msg.indexOf('https://s.shopee.com.br/x') < msg.indexOf('📲 Siga também:'), 'o link da oferta vem primeiro (a prévia do link usa o primeiro)');
  assert.equal(montarMensagemWhatsapp(o), montarMensagemWhatsapp(o, ''), 'sem rodapé a mensagem não muda');
  assert.equal(rodapeDoWhatsapp(lerConfig({ ...base, WHATSAPP_RODAPE: '0' })), '', 'desligável');
  assert.equal(rodapeDoWhatsapp(lerConfig({ HORA_INICIO: '8' })), '', 'sem Telegram nem Instagram configurados não acrescenta nada');
  assert.equal(rodapeDoWhatsapp(lerConfig({ BLOG_TELEGRAM: 'https://t.me/canal' })), '📲 Siga também: ✈️ t.me/canal', 'só o que existe');
});
test('rodapé: mensagem que já estava na fila com o rodapé antigo (várias linhas) sai com o novo', () => {
  const o: OfertaAvaliada = { loja: 'shopee', idProduto: '1', titulo: 'Produto', preco: 10, link: 'https://s.shopee.com.br/x', categoria: 'casa', pontos: 1 };
  const antiga = `${montarMensagemWhatsapp(o)}\n\nQuer seguir também?\n✈️ Telegram: t.me/canal\n📸 Instagram: instagram.com/perfil/`;
  assert.equal(atualizarRodape(antiga, lerConfig(base)), montarMensagemWhatsapp(o, rodapeDoWhatsapp(lerConfig(base))));
});
test('rodapé: mensagem que já estava na fila sai com o link novo do Instagram (a conta mudou de @)', () => {
  const o: OfertaAvaliada = { loja: 'shopee', idProduto: '1', titulo: 'Produto', preco: 10, link: 'https://s.shopee.com.br/x', categoria: 'casa', pontos: 1 };
  const antiga = montarMensagemWhatsapp(o, rodapeDoWhatsapp(lerConfig({ ...base, BLOG_INSTAGRAM: 'nome_antigo' })));
  const nova = lerConfig({ ...base, BLOG_INSTAGRAM: 'mataprecooficial' });
  const atualizada = atualizarRodape(antiga, nova);
  assert.equal(atualizada, montarMensagemWhatsapp(o, rodapeDoWhatsapp(nova)));
  assert.ok(atualizada.includes('instagram.com/mataprecooficial') && !atualizada.includes('nome_antigo'));
  assert.equal(atualizarRodape(antiga, lerConfig({ ...base, WHATSAPP_RODAPE: '0' })), montarMensagemWhatsapp(o), 'rodapé desligado: sai sem rodapé');
  assert.equal(atualizarRodape(montarMensagemWhatsapp(o), nova), montarMensagemWhatsapp(o), 'mensagem sem rodapé não muda');
});

test('convite: entra no whatsapp.json só na janela de cada convite e só com o WhatsApp ligado, em texto simples', () => {
  const ler = (dir: string) => JSON.parse(readFileSync(join(dir, 'whatsapp.json'), 'utf8')) as { mensagens: Array<{ id: string; texto: string; imagem?: string }> };
  const gerar = (extra: Record<string, string>, quando: Date) => {
    const dir = mkdtempSync(join(tmpdir(), 'convite-'));
    publicarControle(new Banco(':memory:'), lerConfig({ ...base, BLOG_PASTA: dir, ...extra }), { postados: 0 }, quando, 'dono/repo');
    return ler(dir);
  };
  const [primeiro, segundo] = horariosDosConvites(lerConfig(base), DIA) as [number, number];
  const naHora = gerar({}, new Date(primeiro + 60_000)).mensagens;
  assert.deepEqual(naHora.map((m) => m.id), [`convite:${DIA}:0`]);
  assert.equal(naHora[0]!.imagem, undefined, 'só texto');
  assert.ok(naHora[0]!.texto.endsWith(PAGINA), 'leva à página de escolha dos grupos');
  const textos = (naHora[0] as unknown as { textos: { canal: string; grupo: string } }).textos;
  assert.ok(textos.canal === naHora[0]!.texto && textos.grupo === textos.canal, 'o mesmo convite no canal e no grupo');
  assert.deepEqual(gerar({}, new Date(primeiro - 60_000)).mensagens, []);
  assert.deepEqual(gerar({ WHATSAPP_ATIVO: '0' }, new Date(primeiro + 60_000)).mensagens, []);
  // Perto do segundo convite, o primeiro ainda está na validade e o segundo já entrou: o enviador manda cada id uma vez só.
  assert.ok(gerar({}, new Date(segundo + 60_000)).mensagens.some((m) => m.id === `convite:${DIA}:1`));
});

test('convite: o Telegram recebe cada convite do dia uma vez só, em texto simples e sem prévia, levando à página dos grupos', async () => {
  const enviados: Array<{ chat_id: string; text: string; link_preview_options?: { is_disabled: boolean } }> = [];
  const f = (async (_url: string, init: any) => {
    enviados.push(JSON.parse(init.body));
    return new Response(JSON.stringify({ ok: true, result: {} }));
  }) as unknown as typeof fetch;
  const dir = mkdtempSync(join(tmpdir(), 'convite-robo-'));
  const robo = new Robo({
    caminhoEnv: join(dir, '.env'),
    modeloEnv: '',
    caminhoBanco: ':memory:',
    envBase: { ...base, TELEGRAM_BOT_TOKEN: '1:abc', TELEGRAM_CHAT_ID: '@canal', BLOG_PASTA: dir },
    criarFontes: () => [],
    criarPublicador: (c) => new Telegram(c.telegram.token, c.telegram.chatId, f),
    silencioso: true,
  });
  const [primeiro, segundo] = horariosDosConvites(robo.config, DIA) as [number, number];
  assert.deepEqual(await robo.postarConviteAgora(new Date(primeiro - 60_000)), { postou: false, motivo: 'fora do dia ou da hora do convite' });
  assert.equal((await robo.postarConviteAgora(new Date(primeiro + 60_000))).postou, true);
  assert.equal((await robo.postarConviteAgora(new Date(primeiro + 600_000))).motivo, 'já postado hoje', 'o mesmo convite nunca sai duas vezes');
  assert.equal(enviados.length, 1);
  assert.equal(enviados[0]!.chat_id, '@canal');
  assert.equal(enviados[0]!.link_preview_options?.is_disabled, true);
  assert.ok(enviados[0]!.text.endsWith(PAGINA), 'leva à página de escolha dos grupos');
  assert.ok(!enviados[0]!.text.includes('<a '), 'texto simples, sem formatação');
  // O segundo convite do dia sai na hora dele, com um texto diferente.
  assert.equal((await robo.postarConviteAgora(new Date(segundo + 60_000))).postou, true);
  assert.equal(enviados.length, 2);
  assert.notEqual(enviados[0]!.text.replace(/^[^,]+,/, ''), enviados[1]!.text.replace(/^[^,]+,/, ''));
  robo.fechar();
});


test('convite: leva também ao grupo de nicho (pet), com o nome e uma frase variada, e sem mudar o resto do convite', async () => {
  const { textoDoConvite, linhasDosNichos } = await import('../src/convite.ts');
  const c = lerConfig({ TELEGRAM_BOT_TOKEN: '1:a', TELEGRAM_CHAT_ID: '@x', BLOG_TELEGRAM: 'https://t.me/canal', BLOG_WHATSAPP: 'https://whatsapp.com/channel/ABC', WHATSAPP_ROTAS: 'pet=https://chat.whatsapp.com/KJi6FhpMfda0s0phA5W3Y3' });
  const frases = new Set<string>();
  for (let v = 0; v < 8; v++) {
    const t = textoDoConvite(c, v, 10, 'telegram');
    assert.ok(t.includes('https://chat.whatsapp.com/KJi6FhpMfda0s0phA5W3Y3') && /Grupo de Pet/.test(t) && /pet/i.test(t));
    assert.ok(t.includes('https://whatsapp.com/channel/ABC'), 'o canal do WhatsApp continua no convite do Telegram');
    assert.ok(!t.includes('https://t.me/canal'), 'o Telegram não convida para ele mesmo');
    frases.add(linhasDosNichos(c, v)[0]!);
  }
  assert.ok(frases.size >= 3, 'a frase do convite varia');
  const semGrupo = lerConfig({ TELEGRAM_BOT_TOKEN: '1:a', TELEGRAM_CHAT_ID: '@x', BLOG_TELEGRAM: 'https://t.me/canal', BLOG_WHATSAPP: 'https://whatsapp.com/channel/ABC' });
  assert.ok(!/Grupo de/.test(textoDoConvite(semGrupo, 0, 10, 'telegram')), 'sem grupo de nicho, o convite não muda');
});

test('convite do blog (CONVITE_TIPO=blog): "perdeu alguma oferta?" leva ao blog, igual em todo lugar, sem pedir para entrar em canal', () => {
  const config = lerConfig({ ...base, CONVITE_TIPO: 'blog', CONVITES_POR_DIA: '3' });
  const t = textoDoBlog(config, 0, 14);
  assert.match(t, /^Boa tarde! 🛒 Perdeu alguma oferta hoje\?/);
  assert.ok(t.includes('https://flavianoct.github.io/achadinhos') && !t.includes(canal) && !t.includes('t.me/canal'));
  const todas = Array.from({ length: 6 }, (_, v) => textoDoBlog(config, v, 9));
  assert.equal(new Set(todas).size, 6, 'seis frases diferentes');
  for (const x of todas) assert.ok(x.length < 260 && x.includes('flavianoct.github.io'));
  assert.equal(textoDoBlog(lerConfig({}), 0, 9), '', 'sem endereço do blog, sem texto');
  // Os convites do dia usam o texto do blog em todos os lugares; sem CONVITE_TIPO continua o convite aos canais.
  const horario = horariosDosConvites(config, DIA)[0]!;
  const [c] = convitesDeHoje(config, new Date(horario + 60_000));
  // No Telegram e no WhatsApp (canal e grupo) a mensagem leva à página do link da bio, com todas as ofertas das últimas 24 horas.
  assert.ok(c && c.textos.telegram === c.textos.whatsappGrupo && c.textos.whatsappGrupo === c.textos.whatsappCanal, 'o mesmo texto em todo lugar');
  assert.ok(c!.textos.telegram.includes('🌐 https://flavianoct.github.io/achadinhos/bio.html'), c!.textos.telegram);
  assert.ok(!/no blog/.test(c!.textos.telegram) && !c!.textos.telegram.includes('t.me/canal'));
  assert.equal(new Set(Array.from({ length: 6 }, (_, v) => textoDoBlog(config, v, 9, 'bio'))).size, 6, 'seis frases diferentes também na bio');
  assert.equal(c!.imagem, `https://flavianoct.github.io/achadinhos/bio-ofertas.png?v=${horario}`, 'leva o banner da bio, refeito a cada rodada');
  assert.equal(c!.blogUrl, 'https://flavianoct.github.io/achadinhos/bio.html', 'o botão do Telegram abre a página da bio');
  const [antigo] = convitesDeHoje(lerConfig(base), new Date(horario + 60_000));
  assert.ok(antigo && antigo.textos.whatsappGrupo.includes(PAGINA));
});

test('convite agora (Run workflow com convite_agora): entra na fila do WhatsApp com o link da bio, uma vez só, e sai depois de 3 horas', () => {
  const dir = mkdtempSync(join(tmpdir(), 'convite-agora-'));
  const banco = new Banco(':memory:');
  const config = lerConfig({ ...base, BLOG_PASTA: dir, CONVITE_ATIVO: '0' });
  const fila = () => (JSON.parse(readFileSync(join(dir, 'whatsapp.json'), 'utf8')).mensagens as Array<{ id: string; textos?: { grupo: string } }>).filter((m) => m.id.startsWith('convite:agora:'));
  const pedido = noMs('17:35');
  publicarControle(banco, config, { postados: 0 }, new Date(pedido), 'dono/repo', true);
  const [m] = fila();
  assert.ok(m && m.id === `convite:agora:${pedido}`, 'mesmo com CONVITE_ATIVO=0, o pedido entra');
  assert.match(m!.textos!.grupo, /^Boa tarde! /);
  assert.ok(m!.textos!.grupo.includes('🌐 https://flavianoct.github.io/achadinhos/bio.html'));
  // As rodadas seguintes (sem o pedido) mantêm o mesmo id: o enviador manda uma vez só.
  publicarControle(banco, config, { postados: 0 }, new Date(pedido + 30 * 60_000), 'dono/repo', false);
  assert.deepEqual(fila().map((x) => x.id), [`convite:agora:${pedido}`]);
  publicarControle(banco, config, { postados: 0 }, new Date(pedido + 3 * 3_600_000 + 60_000), 'dono/repo', false);
  assert.equal(fila().length, 0, 'depois de 3 horas sai da fila');
  publicarControle(new Banco(':memory:'), config, { postados: 0 }, new Date(pedido), 'dono/repo', false);
  assert.equal(fila().length, 0, 'sem o pedido, nada');
});

test('whatsapp: com INSTAGRAM_CODIGO_NA_BIO a mensagem leva o nº da oferta logo abaixo do título', () => {
  const o = { loja: 'shopee', idProduto: '1', titulo: 'Fone Bluetooth', preco: 50, link: 'https://s.shopee.com.br/x', categoria: 'tech', pontos: 1 } as OfertaAvaliada;
  const linhas = montarMensagemWhatsapp(o, '', 247).split('\n');
  assert.equal(linhas[0], '🔥 *Fone Bluetooth*', 'o título continua na 1ª linha (prévia do link)');
  assert.equal(linhas[1], '🏷️ Oferta nº 247 · Shopee');
  assert.ok(!montarMensagemWhatsapp(o).includes('Oferta nº') && montarMensagemWhatsapp(o).split('\n')[1] === '🏬 Shopee', 'sem número, só a loja');
  assert.match(montarMensagemWhatsapp({ ...o, precoOriginal: 80, desconto: 37 }), /^💰 De ~R\$ 80,00~ por \*R\$ 50,00\* \(-37%\)$/m, 'o preço numa linha, começando com 💰 (descrição da prévia)');
  assert.match(montarMensagemWhatsapp(o), /^🛒 \*Compre aqui:\* https:\/\/s\.shopee\.com\.br\/x$/m);
});

test('convite misto: alterna página da bio e convite à página de escolha dos grupos', () => {
  assert.deepEqual([0, 1, 2, 3, 4].filter((n) => ehConviteDeCanal(n, 5, 2)), [1, 3], '5 no dia, 2 de canal: bio, canais, bio, canais, bio');
  assert.deepEqual([0, 1, 2].filter((n) => ehConviteDeCanal(n, 3, 1)), [1]);
  assert.deepEqual([0].filter((n) => ehConviteDeCanal(n, 1, 2)), [], 'com 1 só, é a bio');
  const config = lerConfig({ ...base, CONVITE_TIPO: 'misto', CONVITES_POR_DIA: '3', CONVITES_CANAL_POR_DIA: '1' });
  assert.equal(linkDoGrupo(config), grupo);
  const horarios = horariosDosConvites(config, DIA);
  const convites = horarios.map((h) => convitesDeHoje(config, new Date(h + 60_000)).at(-1)!);
  assert.ok(convites[0]!.textos.telegram.includes('/bio.html') && convites[2]!.textos.telegram.includes('/bio.html'), '1º e 3º levam à bio');
  const canais = convites[1]!;
  assert.ok(!canais.textos.telegram.includes('/bio.html') && !canais.imagem, '2º convida para os canais, só texto');
  for (const t of Object.values(canais.textos)) assert.ok(t.endsWith(PAGINA) && !t.includes(grupo) && !t.includes(canal), 'um link só');
});

test('convite: agenda fixa (CONVITES_BIO_HORAS / CONVITES_CANAL_HORAS) espalha a bio pelo dia e cada um sai uma vez', () => {
  const config = lerConfig({ ...base, CONVITE_TIPO: 'misto', CONVITES_POR_DIA: '3', CONVITES_BIO_HORAS: '9,12,15,18,21', CONVITES_CANAL_HORAS: '14,20' });
  const agenda = agendaDosConvites(config, DIA);
  const hora = (t: number) => Number(new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', hour: '2-digit', hourCycle: 'h23' }).format(new Date(t)));
  assert.deepEqual(agenda.map((a) => `${hora(a.criadoEm)}:${a.tipo}`), ['9:blog', '12:blog', '14:canal', '15:blog', '18:blog', '20:canal', '21:blog'], 'a lista vale mais que CONVITES_POR_DIA');
  for (const a of agenda) assert.ok(new Date(a.criadoEm).getUTCMinutes() < 40, 'até 40 min depois da hora cheia');
  assert.deepEqual(agendaDosConvites(config, DIA), agenda, 'o mesmo dia sorteia os mesmos minutos');
  // Na hora de cada um, o convite do tipo certo está na lista do dia.
  for (const [i, a] of agenda.entries()) {
    const c = convitesDeHoje(config, new Date(a.criadoEm + 60_000)).find((x) => x.numero === i)!;
    assert.ok(c, `convite ${i} na hora`);
    assert.equal(Boolean(c.imagem), a.tipo === 'blog', 'o da bio leva banner; o dos canais, não');
    assert.ok(c.textos.whatsappGrupo.includes(a.tipo === 'blog' ? '/bio.html' : PAGINA));
  }
  // Sem a lista, o jeito antigo (sorteio em faixas).
  assert.equal(agendaDosConvites(lerConfig({ ...base, CONVITE_TIPO: 'misto', CONVITES_POR_DIA: '5', CONVITES_CANAL_POR_DIA: '2' }), DIA).length, 5);
});

test('convite curto: com o site no ar, uma frase e só o link da página de escolha dos grupos', () => {
  const c = lerConfig({ BLOG_URL: 'https://matapreco.com.br', BLOG_TELEGRAM: 'https://t.me/meucanal', WHATSAPP_DESTINOS: 'https://chat.whatsapp.com/AAAAAAAAAAAA', WHATSAPP_ROTAS: 'pet=https://chat.whatsapp.com/BBBBBBBBBBBB' });
  assert.equal(linkDosGrupos(c), 'https://matapreco.com.br/grupos.html');
  for (const lugar of ['telegram', 'whatsapp-canal', 'whatsapp-grupo'] as const) for (let v = 0; v < 11; v++) {
    const texto = textoDoConvite(c, v, 20, lugar);
    assert.match(texto, /^Boa noite! /);
    assert.deepEqual(texto.match(/https:\/\/\S+/g), ['https://matapreco.com.br/grupos.html']);
    assert.ok(texto.length < 160, texto);
  }
});
