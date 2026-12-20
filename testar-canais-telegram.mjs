// Teste de verdade da fonte "canais do Telegram": lê a página pública t.me/s/NOME de cada canal e mostra, por canal, quantas
// mensagens têm UM produto do ML com preço claro, e as ofertas que chegariam ao robô (com o link já trocado). Não posta nada e não
// grava nada. Do ML, só abre a vitrine de afiliado de quem divulgou (destino do link curto) para saber qual é o produto.
// Os códigos de afiliado aqui são de mentira (MEU_WORD / MEU_TOOL), só para mostrar onde entram.
// Uso: node testar-canais-telegram.mjs canal1,canal2   (ou a variável CANAIS)
import { coletarCanais } from './src/fontes/telegram-canais.ts';

const PADRAO = 'cupomorg,cupons_desconto,pelando,gatry,ofertasdodia,promocoesdodia,achadinhosml,achadinhosdomercadolivre';
const canais = (process.argv[2] || process.env.CANAIS || PADRAO).split(',').map((c) => c.trim()).filter(Boolean);
const inicio = Date.now();
const r = await coletarCanais({ canais, afiliados: { mercadolivre: { mattWord: 'MEU_WORD', mattTool: 'MEU_TOOL' } }, maximo: 15, idadeMaximaMin: Number(process.env.IDADE_MIN || 24 * 60) });
console.log(`===== ${canais.length} canais, ${r.lidos} itens do ML recentes, ${r.ofertas.length} prontas, ${r.semProduto} sem produto, ${((Date.now() - inicio) / 1000).toFixed(1)} s${r.erro ? ` | erro: ${r.erro}` : ''}\n`);
for (const c of r.porCanal) console.log(`${c.itens ? '✅' : '  '} ${c.canal.padEnd(28)} ${String(c.mensagens).padStart(3)} mensagens, ${String(c.itens).padStart(3)} com UM produto do ML${c.erro ? ` | ${c.erro}` : ''}`);
for (const o of r.ofertas) {
  const de = o.precoOriginal ? ` (de R$ ${o.precoOriginal.toFixed(2)}, -${o.desconto}%)` : '';
  console.log(`\n- [${o.idProduto}] ${o.titulo}\n  R$ ${o.preco.toFixed(2)}${de}\n  foto: ${o.imagem ?? '-'}\n  link: ${o.link}`);
}
console.log('\n--- conferência (mensagem | página do ML | link) ---');
for (const c of r.conferencia) console.log(`* ${c.mensagem}\n  ML: ${c.ml ?? '-'}\n  -> ${c.link ? new URL(c.link).pathname : 'DESCARTADA'}`);
const ruins = r.ofertas.filter((o) => !o.link.includes('matt_word=MEU_WORD') || /matt_word=(?!MEU_WORD)/.test(o.link));
if (ruins.length) {
  console.log(`\nFALHOU: ${ruins.length} ofertas com link errado.`);
  process.exit(1);
}
console.log(r.ofertas.length ? `\nOK: ${r.ofertas.length} ofertas do ML com o link de afiliado certo.` : '\nNenhuma oferta pronta com esses canais (veja a lista acima).');

if (process.env.DETALHE) {
  const { extrairMensagensDoCanal, itensDoCanal } = await import('./src/fontes/telegram-canais.ts');
  for (const canal of canais) {
    const html = await (await fetch(`https://t.me/s/${canal}`)).text();
    const itens = itensDoCanal(extrairMensagensDoCanal(html), canal);
    console.log(`\n--- ${canal}: itens ---`);
    for (const i of itens) console.log(`${new Date(i.criadoEm).toISOString()} R$ ${i.preco} ${i.link} | ${i.titulo.slice(0, 60)}`);
    // Mensagens que falam do ML ou têm link, mas não viraram item: mostra o texto para ver o formato.
    console.log(`--- ${canal}: outras mensagens com link (até 8) ---`);
    let n = 0;
    for (const m of extrairMensagensDoCanal(html)) {
      if (itens.some((i) => i.criadoEm === m.criadoEm) || !/https?:\/\//.test(m.texto)) continue;
      if (n++ >= 8) break;
      console.log(`[${new Date(m.criadoEm).toISOString()}] ${m.texto.replace(/\n+/g, ' ⏎ ').slice(0, 400)}`);
    }
    const botoes = [...html.matchAll(/tgme_widget_message_inline_button[^>]*href="([^"]+)"/g)].map((x) => x[1]);
    if (botoes.length) console.log(`botões: ${botoes.slice(0, 5).join(' ')}`);
  }
}

if (process.env.VITRINE) {
  // Diagnóstico: o que a vitrine /social/ do ML traz de preço (para achar o preço "de").
  const { expandirLink } = await import('./src/fontes/promobit.ts');
  for (const link of process.env.VITRINE.split(',')) {
    const final = await expandirLink(link);
    const html = await (await fetch(final, { headers: { 'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36', 'accept-language': 'pt-BR' } })).text();
    console.log(`\n=== ${link} -> ${final} (${html.length} bytes)`);
    const og = /og:title"\s*content="([^"]+)"/.exec(html)?.[1];
    console.log(`og:title: ${og}`);
    for (const re of [/"original_price"\s*:\s*[^,}]+/g, /"previous_price"[^}]{0,120}/g, /"price"\s*:\s*\{[^}]{0,200}/g, /"discount[^"]*"\s*:\s*[^,}]{0,60}/g, /andes-money-amount--previous[^>]*aria-label="[^"]+"/g, /aria-label="Antes:[^"]+"/g]) {
      const ms = [...html.matchAll(re)].map((m) => m[0]).slice(0, 6);
      console.log(`${re.source.slice(0, 40)}: ${ms.length ? ms.join(' || ') : '-'}`);
    }
  }
}
