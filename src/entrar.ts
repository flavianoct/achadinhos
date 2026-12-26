/**
 * Páginas para anúncio (Meta Ads): entrar.html leva ao canal geral, e entrar-<assunto>.html leva ao canal daquele assunto.
 * Um objetivo só por página: seguir o canal. Por isso não têm menu, busca nem link de loja.
 * Os produtos mostrados passam por uma escolha rígida feita aqui, no robô: a Meta analisa a página junto com o anúncio, e a lista
 * do que fica de fora nunca vai para o código da página.
 */
import { NICHOS, normalizar } from './categoria.ts';
import type { Config } from './config.ts';
import { scriptDoContador } from './contador.ts';
import { type OpcaoDeGrupo, opcoesDeGrupo } from './grupos-do-site.ts';
import { FONTES, ICONE, estiloDaMarca, nomeDaMarca, simbolo } from './marca.ts';
import { formatarPreco } from './mensagem.ts';
import { tituloDoProduto } from './blog.ts';
import { semRepetidos } from './parecidos.ts';
import type { OfertaAvaliada } from './types.ts';

const NICHOS_NO_ANUNCIO = ['casa', 'tech', 'ferramentas', 'pet', 'impressao3d'];
const FORA_DO_ANUNCIO = new RegExp(`\\b(?:${[
  'calcinhas?', 'cuecas?', 'lingerie', 'sutias?', 'biquinis?', 'intim[ao]s?', 'sensua(?:l|is)', 'sexy', 'erotic[ao]s?', 'adult[ao]s?', 'corpo', 'corporal', 'depila\\w*', 'barbeador\\w*',
  'clarea\\w*', 'emagre\\w*', 'massag\\w*', 'dor', 'dores', 'saude', 'pressao', 'glic\\w*', 'termometro', 'clorexidina', 'antipulgas?', 'remedio', 'medicament\\w*', 'suplement\\w*', 'vitaminas?',
  'vapes?', 'cigarr\\w*', 'tabaco', 'narguil\\w*', 'isqueiros?', 'cervej\\w*', 'vinhos?', 'whisky', 'facas?', 'canivetes?', 'armas?', 'airsoft', 'espi[ao]\\w*',
  'replica', 'primeira linha', 'origina(?:l|is)', 'apple', 'iphone', 'airpods', 'airdots', 'alaxe', 'echo (?:dot|pop|show)', 'jbl', 'boombox', 'beats', 'dyson', 'stanley', 'sanitari[ao]s?', 'higienic[ao]s?',
].join('|')})\\b`);
/** Cartão de memória e pen drive: há muita cópia com nome de marca, e o robô não tem como conferir. */
const MEMORIA = /\b(?:cart(?:ao|oes) (?:de )?memoria|(?:micro ?)?sd(?:xc|hc| card)|micro ?sd|pen ?drives?|flash drive)\b/;
/** Relógio inteligente só entra com marca própria no nome: os sem marca costumam imitar o visual de outro. */
const RELOGIO = /\b(?:smart ?watch(?:es)?|smart ?band|relogios? (?:inteligentes?|smart\w*|digita(?:l|is))|watch)\b/;
const RELOGIO_DE_MARCA = /\b(?:amazfit|huawei|haylou|garmin|xiaomi|redmi|mibro|samsung|casio|technos|mondaine)\b/;
const PRODUTOS = 6;

/** O produto pode aparecer numa página de anúncio? Recebe o título do anúncio da loja. */
export function podeNoAnuncio(titulo: string): boolean {
  const t = normalizar(titulo);
  return !FORA_DO_ANUNCIO.test(t) && !MEMORIA.test(t) && (!RELOGIO.test(t) || RELOGIO_DE_MARCA.test(t));
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export const arquivoDeEntrada = (nicho: string): string => (nicho === 'geral' ? 'entrar.html' : `entrar-${nicho}.html`);

/** Canal primeiro (não lota e não mostra o número de quem segue); sem canal, o Telegram; por último, o grupo. */
function linkPrincipal(o: OpcaoDeGrupo): OpcaoDeGrupo['links'][number] {
  return o.links.find((l) => l.tipo === 'canal') ?? o.links.find((l) => l.tipo === 'telegram') ?? o.links[0]!;
}

/** Produtos de hoje que podem aparecer numa página de anúncio, um de cada assunto por vez. */
export function produtosDoAnuncio(nicho: string, deHoje: OfertaAvaliada[]): OfertaAvaliada[] {
  const nichos = NICHOS_NO_ANUNCIO.filter((n) => (nicho === 'geral' ? n !== 'impressao3d' : n === nicho));
  const filas = nichos.map((n) => deHoje.filter((o) => o.categoria === n && /^https:/.test(o.imagem ?? '') && podeNoAnuncio(o.titulo)).slice(0, 30));
  const misturados = Array.from({ length: 30 }, (_, i) => filas.map((f) => f[i])).flat().filter((o): o is OfertaAvaliada => Boolean(o));
  return semRepetidos(misturados).slice(0, PRODUTOS);
}

const TEXTOS = {
  canal: { botao: 'Seguir o canal grátis', onde: 'no WhatsApp', passos: ['Toque no botão verde', 'O WhatsApp abre no nosso canal', 'Toque em “Seguir” e ative o sininho'], numero: 'Não. Num canal, os outros seguidores não veem o seu número.' },
  telegram: { botao: 'Entrar no canal grátis', onde: 'no Telegram', passos: ['Toque no botão', 'O Telegram abre no nosso canal', 'Toque em “Entrar”'], numero: 'Não. Num canal, os outros inscritos não veem o seu número.' },
  grupo: { botao: 'Entrar no grupo grátis', onde: 'no WhatsApp', passos: ['Toque no botão verde', 'O WhatsApp abre o convite', 'Toque em “Entrar no grupo”'], numero: 'Sim. Num grupo, os outros participantes podem ver o seu número. Se preferir, siga o canal geral.' },
} as const;

const ESTILO = `:root{color-scheme:light;--fundo:#0E0E10;--texto:#121214;--suave:#5A5A65;--cor:#FFD60A}
${estiloDaMarca()}
*{box-sizing:border-box}html{scroll-behavior:smooth}body{margin:0;background:#F3F3F5;color:var(--texto);font:17px/1.5 Barlow,system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
header{display:flex;justify-content:center;align-items:center;gap:6px;padding:12px;background:#0E0E10;color:#fff;font-size:1.6rem}
main{max-width:560px;margin:0 auto;padding:0 16px}
.abertura{margin:0 -16px;padding:28px 20px 32px;background:var(--cor);text-align:center;clip-path:polygon(0 0,100% 0,100% calc(100% - 20px),0 100%)}
h1,h2{font-family:"Barlow Condensed","Arial Narrow",Impact,sans-serif;font-style:italic;font-weight:900;text-transform:uppercase;line-height:1;text-wrap:balance}
h1{font-size:clamp(2.2rem,9.5vw,3rem);margin:0 0 10px}h2{font-size:1.7rem;margin:36px 0 14px}
.abertura p{margin:0 auto 18px;max-width:34ch}
.botao{display:flex;align-items:center;justify-content:center;gap:10px;min-height:60px;padding:0 20px;border-radius:16px;background:#0A7A33;color:#fff;font-weight:800;font-size:1.2rem;text-decoration:none;box-shadow:0 10px 24px rgba(10,122,51,.35);transition:transform .15s}
.botao:active{transform:scale(.98)}.botao:focus-visible,a:focus-visible,summary:focus-visible{outline:3px solid #121214;outline-offset:3px}
.abertura .garantia{margin:14px auto 0;font-size:.95rem;font-weight:600}
.produtos{list-style:none;margin:0;padding:0;display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px}
.produtos li{background:#fff;border:1px solid #E2E2E8;border-radius:16px;padding:8px;font-size:.82rem;line-height:1.25;display:flex;flex-direction:column;gap:6px}
.produtos img{width:100%;height:96px;object-fit:contain}.produtos span{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.produtos b{align-self:flex-start;margin-top:auto;font:italic 900 1.15rem/1 "Barlow Condensed","Arial Narrow",Impact,sans-serif;background:radial-gradient(circle at 10px 50%,#fff 2.5px,transparent 3px),var(--cor);padding:6px 8px 6px 18px;clip-path:polygon(8px 0,100% 0,100% 100%,8px 100%,0 50%);white-space:nowrap}
.nota{color:var(--suave);font-size:.85rem;margin:10px 0 0}
.passos{list-style:none;margin:0;padding:0;display:grid;gap:10px;counter-reset:p}.passos li{counter-increment:p;display:flex;align-items:center;gap:12px;font-weight:600}
.passos li::before{content:counter(p);flex:none;display:grid;place-items:center;width:36px;height:36px;border-radius:50%;background:#0E0E10;color:var(--cor);font-weight:800}
.assuntos{list-style:none;margin:0;padding:0;display:grid;gap:10px}.assuntos a{display:flex;align-items:center;gap:12px;min-height:60px;padding:8px 16px;background:#fff;border:1px solid #E2E2E8;border-radius:16px;color:inherit;text-decoration:none}
.assuntos h3{margin:0;font-size:1.05rem;line-height:1.2}.assuntos small{color:var(--suave);font-size:.85rem}.assuntos a>span:first-child{font-size:1.6rem}.assuntos a::after{content:"›";margin-left:auto;font-size:1.6rem;color:var(--suave)}
details{background:#fff;border:1px solid #E2E2E8;border-radius:16px;margin:0 0 10px}summary{padding:16px;font-weight:700;cursor:pointer}details p{margin:0;padding:0 16px 16px;color:var(--suave)}
footer{max-width:560px;margin:36px auto 0;padding:20px 16px 110px;border-top:1px solid #E2E2E8;color:var(--suave);font-size:.85rem}footer a{color:inherit}
.fixo{position:fixed;left:0;right:0;bottom:0;padding:10px 16px calc(10px + env(safe-area-inset-bottom));background:#fff;border-top:1px solid #E2E2E8;transform:translateY(110%);transition:transform .2s}.fixo.aparece{transform:none}.fixo:not(.aparece){visibility:hidden}.fixo .botao{max-width:528px;margin:0 auto;min-height:54px;box-shadow:none}
@media (prefers-reduced-motion:reduce){*{transition:none!important;scroll-behavior:auto!important}}`;

function pagina(config: Config, o: OpcaoDeGrupo, todas: OpcaoDeGrupo[], deHoje: OfertaAvaliada[], imagem?: string): string {
  const b = config.blog;
  const alvo = linkPrincipal(o);
  const t = TEXTOS[alvo.tipo];
  const geral = o.nicho === 'geral';
  const titulo = geral ? `Ofertas do dia ${t.onde}` : `Ofertas de ${o.nome} ${t.onde}`;
  const frase = geral ? 'Casa, tecnologia, ferramentas, pet e muito mais, com preço e link da loja.' : `${o.frase} Com preço e link da loja.`;
  const botao = (texto: string) => `<a class="botao" href="${esc(alvo.link)}" rel="nofollow noopener">${texto}</a>`;
  const produtos = produtosDoAnuncio(o.nicho, deHoje);
  const outros = todas.filter((x) => x !== o);
  const nome = (x: OpcaoDeGrupo) => (x.nicho === 'geral' ? 'De tudo um pouco' : x.nome);
  const tipo = { canal: 'Canal do WhatsApp', telegram: 'Canal do Telegram', grupo: 'Grupo do WhatsApp' } as const;
  const endereco = `${b.url}/${arquivoDeEntrada(o.nicho)}`;
  return `<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(`${titulo} | ${b.nome}`)}</title>
<meta name="description" content="${esc(`${frase} Grátis, e você sai quando quiser.`)}">
<meta name="robots" content="noindex,follow">
<meta name="theme-color" content="#0E0E10">
<link rel="icon" href="${ICONE}">
<meta property="og:type" content="website">
<meta property="og:title" content="${esc(titulo)}">
<meta property="og:description" content="${esc(frase)}">
<meta property="og:url" content="${esc(endereco)}">
${imagem ? `<meta property="og:image" content="${esc(imagem)}">` : ''}
${FONTES}
<style>${ESTILO}</style>
</head>
<body>
<header>${simbolo(32)}${nomeDaMarca(esc(b.nome))}</header>
<main>
  <div class="abertura" id="abertura">
    <h1>${esc(titulo)}</h1>
    <p>${esc(frase)}</p>
    ${botao(t.botao)}
    <p class="garantia">É grátis. Saia quando quiser.</p>
  </div>
  ${produtos.length >= 3 ? `<h2>O que saiu hoje</h2>
  <ul class="produtos">${produtos.slice(0, produtos.length >= 6 ? 6 : 3).map((p) => `<li><img src="${esc(p.imagem!)}" alt="" width="120" height="96" loading="lazy" referrerpolicy="no-referrer"><span>${esc(tituloDoProduto(p.titulo, 40))}</span><b>${formatarPreco(p.preco)}</b></li>`).join('')}</ul>
  <p class="nota">Preços vistos hoje. Eles podem mudar a qualquer momento.</p>` : ''}
  <h2>Como entrar</h2>
  <ol class="passos">${t.passos.map((p) => `<li>${p}</li>`).join('')}</ol>
  ${outros.length ? `<h2>${geral ? 'Prefere só um assunto?' : 'Prefere outro assunto?'}</h2>
  <ul class="assuntos">${outros.map((x) => { const l = linkPrincipal(x); return `<li><a href="${esc(l.link)}" rel="nofollow noopener"><span aria-hidden="true">${esc(x.emoji)}</span><span><h3>${esc(nome(x))}</h3><small>${tipo[l.tipo]}</small></span></a></li>`; }).join('')}</ul>` : ''}
  <h2>Dúvidas</h2>
  <details><summary>Preciso pagar alguma coisa?</summary><p>Não. Seguir é grátis. Você só paga se decidir comprar um produto, direto na loja.</p></details>
  <details><summary>Vão ver o meu número?</summary><p>${t.numero}</p></details>
  <details><summary>Quem vende os produtos?</summary><p>As lojas parceiras, como Shopee e Mercado Livre. Nós achamos a oferta e mandamos o link.</p></details>
</main>
<footer>
  <p>O ${esc(b.nome)} participa de programas de afiliados: ao comprar pelos nossos links, podemos receber uma comissão, sem custo extra para você.</p>
  <p>Este site não é do WhatsApp nem da Meta. <a href="privacidade.html">Privacidade</a> · <a href="sobre.html">Quem somos</a></p>
</footer>
<div class="fixo" id="fixo">${botao(t.botao)}</div>
<script>(function(){var a=document.querySelector('#abertura .botao'),f=document.getElementById('fixo');if(window.IntersectionObserver)new IntersectionObserver(function(e){f.classList.toggle('aparece',!e[0].isIntersecting)}).observe(a)})();</script>
${scriptDoContador(b.contador, b.url)}</body>
</html>
`;
}

/** Uma página por assunto que tem canal ou grupo aberto. */
export function paginasDeEntrada(config: Config, deHoje: OfertaAvaliada[], imagem?: string): Array<{ arquivo: string; html: string }> {
  if (!config.blog.url) return [];
  const opcoes = opcoesDeGrupo(config).filter((o) => o.nicho === 'geral' || NICHOS[o.nicho]);
  return opcoes.map((o) => ({ arquivo: arquivoDeEntrada(o.nicho), html: pagina(config, o, opcoes, deHoje, imagem) }));
}
