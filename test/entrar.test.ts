import assert from 'node:assert/strict';
import { test } from 'node:test';
import { lerConfig } from '../src/config.ts';
import { paginasDeEntrada, produtosDoAnuncio, podeNoAnuncio } from '../src/entrar.ts';
import type { OfertaAvaliada } from '../src/types.ts';

const oferta = (titulo: string, categoria: string, i: number) => ({ loja: 'shopee', idProduto: String(i), titulo, categoria, preco: 50 + i, link: `https://s.shopee.com.br/${i}`, imagem: `https://cf.shopee.com.br/${i}`, pontos: 50, nota: 4.9, vendas: 900 }) as unknown as OfertaAvaliada;
const deHoje = [
  oferta('Varal de Chão para Calcinha', 'casa', 1), oferta('Massageador Elétrico Portátil', 'tech', 2), oferta('Creme Clareador de Axila', 'beleza', 3),
  oferta('Liquidificador Britânia 1100W', 'casa', 4), oferta('Fone Bluetooth QCY', 'tech', 5), oferta('Furadeira de Impacto Bosch', 'ferramentas', 6), oferta('Ração para Gatos 10kg', 'pet', 7),
];
const config = lerConfig({ TELEGRAM_BOT_TOKEN: '1:a', TELEGRAM_CHAT_ID: '@geral', BLOG_URL: 'https://matapreco.com.br', BLOG_NOME: 'Mata Preço', BLOG_CONTADOR: 'matapreco', BLOG_TELEGRAM: 'https://t.me/geral', WHATSAPP_ATIVO: '1',
  WHATSAPP_DESTINOS: 'https://chat.whatsapp.com/AAAAAAAAAAAAAAAAAAAAAA,https://whatsapp.com/channel/GERALGERAL12', WHATSAPP_ROTAS: 'pet=https://chat.whatsapp.com/BBBBBBBBBBBBBBBBBBBBBB,tech=https://whatsapp.com/channel/TECHTECH1234' });

test('página de anúncio: só mostra produto de assunto seguro para a Meta', () => {
  const nomes = produtosDoAnuncio('geral', deHoje).map((o) => o.titulo).join(' | ');
  assert.ok(nomes.includes('Liquidificador') && nomes.includes('Fone') && nomes.includes('Furadeira'));
  assert.doesNotMatch(nomes, /Calcinha|Massageador|Clareador/);
});

test('página de anúncio: o geral leva ao canal, e cada assunto tem a sua, sem link de loja nem lista de palavras barradas', () => {
  const paginas = new Map(paginasDeEntrada(config, deHoje).map((p) => [p.arquivo, p.html]));
  const botao = (arquivo: string) => /id="abertura">[\s\S]*?class="botao" href="([^"]+)"/.exec(paginas.get(arquivo)!)?.[1];
  assert.equal(botao('entrar.html'), 'https://whatsapp.com/channel/GERALGERAL12');
  assert.equal(botao('entrar-tech.html'), 'https://whatsapp.com/channel/TECHTECH1234');
  assert.equal(botao('entrar-pet.html'), 'https://chat.whatsapp.com/BBBBBBBBBBBBBBBBBBBBBB');
  for (const html of paginas.values()) {
    assert.ok(html.includes('programas de afiliados') && html.includes('privacidade.html') && html.includes('goatcounter.com/count') && html.includes('noindex'));
    assert.doesNotMatch(html, /shopee\.com\.br\/\d"[^>]*rel|sponsored nofollow|lingerie|narguil|clarea/i);
  }
  assert.match(paginas.get('entrar.html')!, /não veem o seu número/);
  assert.match(paginas.get('entrar-pet.html')!, /podem ver o seu número/);
});

test('página de anúncio: relógio sem marca que imita outro, cartão de memória e pen drive ficam de fora', () => {
  for (const x of ['Smartwatch S10 Série 10 Relógio Inteligente', 'Relógio Inteligente Smartwatch T900 PRO MAX', 'Cartão De Memória 128GB SanDisk Ultra', 'Pen Drive 64GB Kingston', 'Pendrive 2TB', 'Speaker Alaxe Echo Dot 5 Pro Max', 'Caixa de Som Jbl Boombox 4']) assert.equal(podeNoAnuncio(x), false, x);
  for (const x of ['Smartwatch Amazfit Bip 6', 'Teclado Mecânico Gamer RGB', 'Mouse Sem Fio Recarregável', 'Caixa de Som Bluetooth', 'Relógio de Parede Decorativo']) assert.equal(podeNoAnuncio(x), true, x);
});
