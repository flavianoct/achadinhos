// Abre links curtos do ML (sem o nome do produto) e segue os redirecionamentos um a um,
// conferindo se matt_word e matt_tool chegam até o endereço final. Não posta nada.
const NAV = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36';
const links = [
  'https://www.mercadolivre.com.br/p/MLB67278068?matt_word=topfera&matt_tool=25960771',
  'https://www.mercadolivre.com.br/p/MLB67322355?matt_word=topfera&matt_tool=25960771',
  'https://www.mercadolivre.com.br/up/MLBU3787539971?matt_word=topfera&matt_tool=25960771',
  'https://produto.mercadolivre.com.br/MLB-5186467460?matt_word=topfera&matt_tool=25960771',
];
let falhas = 0;
for (const inicio of links) {
  console.log(`\n${inicio}`);
  let url = inicio;
  let ok = false;
  for (let i = 0; i < 8; i++) {
    const r = await fetch(url, { redirect: 'manual', headers: { 'user-agent': NAV, 'accept-language': 'pt-BR' } });
    const loc = r.headers.get('location');
    console.log(`  ${r.status}${loc ? ` -> ${loc}` : ''}`);
    if (!loc || r.status < 300 || r.status >= 400) {
      const html = r.status === 200 ? await r.text() : '';
      const titulo = /<title>([^<]*)/i.exec(html)?.[1]?.trim();
      const tem = url.includes('matt_word=topfera') && url.includes('matt_tool=25960771');
      ok = r.status === 200 && tem;
      console.log(`  final: ${url}\n  título: ${titulo ?? '-'}\n  afiliado no endereço final: ${tem ? 'SIM' : 'NÃO'}`);
      break;
    }
    url = new URL(loc, url).toString();
  }
  if (!ok) falhas++;
}
console.log(`\n${links.length - falhas}/${links.length} links curtos chegaram ao produto com o código de afiliado.`);
