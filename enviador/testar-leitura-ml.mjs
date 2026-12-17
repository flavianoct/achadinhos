// Teste único: a VPS (IP fora do GitHub) consegue ler as ofertas do Mercado Livre e do Promobit?
// Não posta nada, não grava nada e não mexe no enviador. Só abre as páginas e conta as ofertas.
// Usa o mesmo extrator do robô (src/fontes/mercadolivre.ts e src/fontes/promobit.ts).
//
// Na VPS:  cd ~/achadinhos && git pull --ff-only && node --experimental-strip-types --disable-warning=ExperimentalWarning enviador/testar-leitura-ml.mjs
const { extrairCartoesML, converterCartaoML } = await import('../src/fontes/mercadolivre.ts');
const { extrairOfertasPromobit, coletarPromobit } = await import('../src/fontes/promobit.ts');

const NAVEGADOR = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36';
const CABECALHOS = { 'user-agent': NAVEGADOR, 'accept-language': 'pt-BR,pt;q=0.9', accept: 'text/html,application/xhtml+xml' };
const pausa = (ms) => new Promise((r) => setTimeout(r, ms));
const resultado = {};

/** Abre a página seguindo os redirecionamentos um a um, para ver se algum vai para a verificação de conta. */
async function abrir(url) {
  const saltos = [];
  let atual = url;
  for (let i = 0; i < 6; i++) {
    const r = await fetch(atual, { headers: CABECALHOS, redirect: 'manual', signal: AbortSignal.timeout(20_000) });
    saltos.push(`${r.status} ${atual}`);
    const proximo = r.headers.get('location');
    if (r.status >= 300 && r.status < 400 && proximo) {
      atual = new URL(proximo, atual).toString();
      continue;
    }
    return { status: r.status, final: atual, saltos, html: await r.text() };
  }
  return { status: 0, final: atual, saltos, html: '' };
}

const verificacao = (t) => /account-verification|\/gz\/|captcha|Verifica[çc][ãa]o de seguran[çc]a|challenge-platform/i.test(t);

async function testarML(url) {
  try {
    const p = await abrir(url);
    const barrado = p.saltos.some(verificacao) || verificacao(p.final);
    const cartoes = extrairCartoesML(p.html);
    const ofertas = cartoes.map((c) => converterCartaoML(c, 'teste', 'teste')).filter(Boolean);
    console.log(`\n[Mercado Livre] ${url}`);
    for (const s of p.saltos) console.log(`  ${s}`);
    console.log(`  Verificação de conta: ${barrado ? 'SIM (barrado)' : 'não'} | cartões: ${cartoes.length} | ofertas com preço: ${ofertas.length}`);
    for (const o of ofertas.slice(0, 3)) console.log(`  - ${o.titulo.slice(0, 60)} | R$ ${o.preco.toFixed(2)}${o.desconto ? ` (-${o.desconto}%)` : ''}`);
    return ofertas.length;
  } catch (e) {
    console.log(`\n[Mercado Livre] ${url}\n  ERRO: ${e.message}${e.cause?.code ? ` (${e.cause.code})` : ""}`);
    return 0;
  }
}

async function testarPromobit() {
  const url = 'https://www.promobit.com.br/promocoes/loja/mercado-livre/';
  console.log(`\n[Promobit] ${url}`);
  try {
    const p = await abrir(url);
    for (const s of p.saltos) console.log(`  ${s}`);
    const lista = extrairOfertasPromobit(p.html, ['mercadolivre']);
    console.log(`  Bloqueio de segurança: ${verificacao(p.html) && !lista ? 'SIM' : 'não'} | ofertas de ML na listagem: ${lista ? lista.length : 'página sem dados'}`);
    resultado.promobitListagem = lista?.length ?? 0;
  } catch (e) {
    console.log(`  ERRO: ${e.message}${e.cause?.code ? ` (${e.cause.code})` : ""}`);
    resultado.promobitListagem = 0;
  }
  // O que travou no GitHub foi o /Redirect/to/ de cada oferta: abre 3, como o robô faria (códigos de afiliado de mentira).
  await pausa(1500);
  const c = await coletarPromobit({ afiliados: { mercadolivre: { mattWord: 'teste', mattTool: 'teste' } }, maximo: 3 });
  console.log(`  Abrindo 3 ofertas até o produto: ${c.ofertas.length} viraram oferta pronta, ${c.semLink} sem link${c.erro ? ` | erro: ${c.erro}` : ''}`);
  for (const o of c.ofertas) console.log(`  - ${o.titulo.slice(0, 60)} | R$ ${o.preco.toFixed(2)}`);
  resultado.promobitProntas = c.ofertas.length;
}

console.log(`Teste de leitura do ML pela VPS — ${new Date().toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' })} — Node ${process.versions.node}`);
resultado.ml = await testarML('https://www.mercadolivre.com.br/ofertas');
await pausa(2000);
resultado.ml += await testarML('https://www.mercadolivre.com.br/ofertas?page=2');
await pausa(2000);
await testarPromobit();

console.log('\n===== RESUMO =====');
console.log(`Mercado Livre /ofertas: ${resultado.ml > 0 ? `OK, ${resultado.ml} ofertas` : 'FALHOU (0 ofertas)'}`);
console.log(`Promobit listagem: ${resultado.promobitListagem > 0 ? `OK, ${resultado.promobitListagem} ofertas de ML` : 'FALHOU'}`);
console.log(`Promobit até o produto: ${resultado.promobitProntas > 0 ? `OK, ${resultado.promobitProntas} de 3` : 'FALHOU'}`);
