// Diagnóstico de um nicho (padrão: impressao3d): coleta de verdade nas fontes do nicho e mostra, oferta por oferta, a categoria que o
// classificador deu e por que o filtro aprovou ou barrou. Usa o banco real (cópia do ramo "dados") para o histórico de preço e vendas.
// Não grava nada no banco de verdade. Com TESTE_TELEGRAM=1, manda a melhor oferta encontrada (ou um aviso, se nenhuma passou) para o
// canal do Telegram do nicho (ROTAS_TELEGRAM), para conferir que o bot consegue postar lá.
// Uso: NICHO=impressao3d DB=copia.db node testar-nicho.mjs
import { lerArquivoEnv, lerConfig } from './src/config.ts';
import { Banco } from './src/db.ts';
import { avaliar, comissaoBaixa } from './src/filtro.ts';
import { pontosMinimosDoNicho } from './src/rotas.ts';
import { FonteShopee, BUSCAS_POR_NICHO } from './src/fontes/shopee.ts';
import { coletarCanais } from './src/fontes/telegram-canais.ts';
import { categorizar } from './src/categoria.ts';

const nicho = process.env.NICHO || 'impressao3d';
const env = { ...(lerArquivoEnv('ajustes.env') ?? {}), ...process.env };
const config = lerConfig(env);
const banco = new Banco(process.env.DB || ':memory:');
const agora = new Date();
const canaisDoNicho = (process.env.CANAIS || 'bambu_lab_br').split(',').map((c) => c.trim()).filter(Boolean);

const ofertas = [];
if (config.shopee.appId) {
  const termos = BUSCAS_POR_NICHO[nicho] ?? [];
  const fonte = new FonteShopee({ appId: config.shopee.appId, secret: config.shopee.secret, palavras: termos, buscasPorRodada: termos.length, paginas: 1 });
  try {
    const lidas = await fonte.coletar();
    console.log(`Shopee: ${termos.length} buscas, ${lidas.length} produtos.`);
    ofertas.push(...lidas);
  } catch (e) {
    console.log(`Shopee falhou: ${e.message}`);
  }
} else console.log('Shopee: sem SHOPEE_APP_ID/SHOPEE_SECRET.');

// Diagnóstico da busca da Shopee: para alguns termos, quantos itens cada ordenação devolve e quantos são mesmo do nicho.
if (config.shopee.appId && process.env.SHOPEE_ORDENS !== '0') {
  const fonte = new FonteShopee({ appId: config.shopee.appId, secret: config.shopee.secret });
  const termos = (BUSCAS_POR_NICHO[nicho] ?? []).slice(0, 6);
  console.log('\n--- busca da Shopee por ordenação (itens / do nicho) ---');
  for (const termo of termos) {
    const partes = [];
    for (const sort of [1, 2, 5]) {
      try {
        const d = await fonte.consultar(`{ productOfferV2(keyword: ${JSON.stringify(termo)}, sortType: ${sort}, page: 1, limit: 50) { nodes { productName } } }`);
        const nomes = (d?.productOfferV2?.nodes ?? []).map((n) => n.productName ?? '');
        partes.push(`sort ${sort}: ${nomes.length}/${nomes.filter((t) => categorizar(t) === nicho).length}${nomes[0] ? ` (1º: ${nomes[0].slice(0, 40)})` : ''}`);
      } catch (e) {
        partes.push(`sort ${sort}: erro ${e.message.slice(0, 40)}`);
      }
    }
    console.log(`${termo.padEnd(24)} ${partes.join(' | ')}`);
  }
}

const canais = await coletarCanais({ canais: canaisDoNicho, afiliados: { mercadolivre: { mattWord: env.ML_MATT_WORD || 'MEU_WORD', mattTool: env.ML_MATT_TOOL || 'MEU_TOOL' } }, maximo: 30, idadeMaximaMin: 24 * 60 });
console.log(`Canais ${canaisDoNicho.join(', ')}: ${canais.lidos} itens do ML, ${canais.ofertas.length} prontos${canais.erro ? ` | erro: ${canais.erro}` : ''}.`);
ofertas.push(...canais.ofertas);

const motivos = new Map();
const doNicho = [];
const outros = new Map();
for (const o of ofertas) {
  const cat = categorizar(o.titulo);
  if (cat !== nicho) {
    outros.set(cat, [...(outros.get(cat) ?? []), o.titulo]);
    continue;
  }
  const r = avaliar(o, banco, config, agora);
  let motivo;
  if (!r.aprovada) motivo = r.motivo.split(':')[0];
  else if (comissaoBaixa(r.oferta, config)) motivo = 'comissão abaixo do mínimo (vira "fraca")';
  else if (r.oferta.pontos < pontosMinimosDoNicho(nicho, config)) motivo = `pontos abaixo de ${pontosMinimosDoNicho(nicho, config)} (vira "fraca")`;
  else motivo = 'APROVADA';
  motivos.set(motivo, (motivos.get(motivo) ?? 0) + 1);
  doNicho.push({ o, r, motivo });
}

console.log(`\n===== ${ofertas.length} ofertas lidas, ${doNicho.length} classificadas como ${nicho} =====`);
for (const [m, n] of [...motivos].sort((a, b) => b[1] - a[1])) console.log(`${String(n).padStart(4)}  ${m}`);
console.log(`\nFora do nicho: ${[...outros].map(([c, l]) => `${c}=${l.length}`).join(', ') || 'nenhuma'}`);
for (const [c, l] of outros) for (const t of l.slice(0, 4)) console.log(`   [${c}] ${t.slice(0, 90)}`);

console.log('\n--- ofertas do nicho (loja | preço | desconto | vendas | nota | comissão | pontos | resultado) ---');
doNicho.sort((a, b) => (b.r.oferta?.pontos ?? 0) - (a.r.oferta?.pontos ?? 0));
for (const { o, r, motivo } of doNicho) {
  const desc = o.desconto ?? (o.precoOriginal ? Math.round((1 - o.preco / o.precoOriginal) * 100) : 0);
  console.log(`${o.loja.padEnd(12)} R$ ${o.preco.toFixed(2).padStart(8)} | ${String(desc).padStart(2)}% | ${String(o.vendas ?? '-').padStart(6)} vendas | nota ${o.nota ?? '-'} | ${o.comissao ? Math.round(o.comissao * 100) + '%' : '-'} | ${r.oferta ? r.oferta.pontos.toFixed(0) : '-'} | ${motivo}\n    ${o.titulo.slice(0, 100)}`);
}

if (process.env.TESTE_TELEGRAM === '1') {
  const canal = config.rotas.porCategoria[nicho];
  if (!canal || !config.telegram.token) console.log('\nTeste do Telegram: sem canal do nicho ou sem token.');
  else {
    const melhor = doNicho.find((d) => d.r.oferta)?.o;
    const texto = melhor
      ? `🖨️ Teste do canal de impressão 3D\n\n${melhor.titulo}\nR$ ${melhor.preco.toFixed(2)}\n${melhor.link}`
      : '🖨️ Teste do canal de impressão 3D: o robô consegue postar aqui. As ofertas começam a chegar nas próximas rodadas.';
    const resp = await fetch(`https://api.telegram.org/bot${config.telegram.token}/sendMessage`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ chat_id: canal, text: texto }),
    });
    const dados = await resp.json();
    console.log(`\nTeste do Telegram em ${canal}: ${dados.ok ? 'OK, mensagem enviada' : `FALHOU: ${dados.description}`}`);
  }
}
