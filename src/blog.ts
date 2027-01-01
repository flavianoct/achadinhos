import { categoriaAtual, NICHOS } from './categoria.ts';
import { mesmoTipoDeProduto, semRepetidos } from './parecidos.ts';
import { scriptDoContador } from './contador.ts';
import { paginasDeEntrada } from './entrar.ts';
import { chaveDoIndexNow, llmsTxt } from './seo.ts';
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Config } from './config.ts';
import { diaDe, horasDeHoje, type Banco, type PostSalvo } from './db.ts';
import { lerAchadosDaAmazon, linkDoAchado, type AchadoDaAmazon } from './amazon.ts';
import { explicacaoDoCriterio } from './dicas.ts';
import { tituloParaArte } from './social.ts';
import { chaveDoProduto, escolherParaGuia, perguntasDoGuia, tipoDeGuia, TIPOS_DE_GUIA, type PerguntaFrequente, type ProdutoDoGuia, type TipoDeGuia } from './guias.ts';
import { descricaoReforcada, REFORCOS, respostasRapidas } from './reforco.ts';
import { opcoesDeGrupo, type OpcaoDeGrupo } from './grupos-do-site.ts';
import { formatarPreco, formatarVendas } from './mensagem.ts';
import { analisarPreco } from './dados.ts';
import { parteDoProduto, partesDoNicho } from './partes.ts';
import { marcaDoTitulo, compararMarcas, duvidasEntreMarcas, type ProdutoDaMarca } from './marcas.ts';
import { atualizarPaginasDePreco, perguntasDoPreco, respostaDoPreco, identidadeDoTitulo, vaiParaABusca, type PaginaDePreco } from './precos.ts';
import type { OfertaAvaliada } from './types.ts';
import { ESTILO_DA_BARRA, barraDoCelular } from './barra.ts';
import { FONTES, ICONE, estiloDaMarca, nomeDaMarca, simbolo, simboloNoQuadro } from './marca.ts';

type Fetch = typeof fetch;
type Esperar = (ms: number) => Promise<void>;

/** Quantos produtos do dia são lidos do banco para montar os posts de hoje (depois saem os repetidos). */
const MAXIMO_DO_DIA = 5000;
const DIAS_DO_GRAFICO = 30;
/** Post do dia mais velho que isso sai da busca do Google (o preço venceu); continua no ar para quem tem o link. */
export const DIAS_DO_POST_NA_BUSCA = 7;
/** O texto de um produto é reaproveitado por este tempo antes de ser reescrito. */
const DIAS_DO_TEXTO_DE_PRODUTO = 14;
const DIAS_DO_TEXTO_DE_POST = 400;
/** Produto visto há mais que isso não entra no guia (o preço pode ter mudado muito). */
const DIAS_DE_VALIDADE_NO_GUIA = 14;
/** Produto que já está no guia continua elegível por mais tempo, para a lista não mudar quando a promoção dele acaba. */
const DIAS_DOS_VETERANOS_NO_GUIA = 30;
/** O texto de abertura e de fechamento de um guia é reescrito neste intervalo. */
const DIAS_DO_TEXTO_DE_GUIA = 30;
/** Tema do post geral do dia (os outros temas são as categorias). */
const TEMA_GERAL = 'todas';

const NOME_DA_CATEGORIA: Record<string, string> = {
  tech: 'Tecnologia',
  casa: 'Casa e Cozinha',
  games: 'Games',
  beleza: 'Beleza',
  moda: 'Moda',
  esporte: 'Esporte e Fitness',
  pet: 'Pet',
  bebe: 'Bebê e Infantil',
  ferramentas: 'Ferramentas',
  impressao3d: 'Impressão 3D',
  geral: 'Variedades',
};

const NOME_DA_LOJA: Record<string, string> = { shopee: 'Shopee', mercadolivre: 'Mercado Livre', amazon: 'Amazon' };

export interface ResultadoDoBlog {
  gerou: boolean;
  pasta: string;
  /** Todos os arquivos HTML gravados nesta rodada. */
  paginas: string[];
  /** Endereço público e data de alteração de cada página do mapa do site (para avisar o IndexNow). */
  enderecos?: Array<{ url: string; alteradoEm: number }>;
  /** Guias "Melhores X" no ar. */
  guias?: number;
  /** Posts criados ou atualizados hoje. */
  postsDeHoje: number;
  /** Posts no ar, contando os dos dias anteriores. */
  postsNoAr: number;
  produtos: number;
  /** Quantos textos a IA escreveu nesta rodada (os já escritos antes são reaproveitados). */
  textosDeIA: number;
  /** Modelo usado, quando a IA está ligada e respondeu. */
  modeloDeIA?: string;
  avisos: string[];
  publicacao?: string;
}

/** Um produto dentro de um post, com tudo o que a página precisa (o post antigo não consulta mais nada). */
interface ItemDoPost extends OfertaAvaliada {
  grafico: Array<{ dia: string; preco: number }>;
  texto?: string;
  /** Só nos guias: selos calculados dos dados e a data em que o preço foi visto. */
  destaques?: string[];
  vistoEm?: number;
  /** Só nos guias: preço em relação à mediana da lista, em %. */
  precoVsMediana?: number;
}

interface DadosDoGuia {
  itens: ItemDoPost[];
  intro: string;
  fim?: string;
  temIA: boolean;
  ano: string;
  /** O melhor de cada marca, para a comparação lado a lado. */
  marcas?: ProdutoDaMarca[];
}

interface Guia {
  arquivo: string;
  tipo: TipoDeGuia;
  titulo: string;
  atualizadoEm: number;
  dados: DadosDoGuia;
}

interface DadosDoPost {
  itens: ItemDoPost[];
  intro: string;
  fim?: string;
  temIA: boolean;
}

interface Post {
  arquivo: string;
  dia: string;
  tema: string;
  titulo: string;
  atualizadoEm: number;
  dados: DadosDoPost;
}

/** Tamanho da lista: Top 10, Top 5 ou Top 3. Com menos de 3 produtos, o post não é criado. */
export function tamanhoDoTop(total: number): number {
  if (total >= 10) return 10;
  if (total >= 5) return 5;
  if (total >= 3) return 3;
  return 0;
}

function esc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function urlSegura(url: string | undefined): string | undefined {
  return url && /^https:\/\//i.test(url) ? url : undefined;
}

function dataEHora(ms: number): string {
  return new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short' }).format(new Date(ms)).replace(',', ' às');
}

/** "2026-10-03" → "03/10/2026". */
function dataBr(dia: string): string {
  const [a, m, d] = dia.split('-');
  return `${d}/${m}/${a}`;
}

function nomeDoTema(tema: string): string {
  return tema === TEMA_GERAL ? 'Ofertas do dia' : (NOME_DA_CATEGORIA[tema] ?? tema);
}

function listarLojas(itens: OfertaAvaliada[]): string {
  const nomes = [...new Set(itens.map((i) => NOME_DA_LOJA[i.loja] ?? i.loja))];
  if (nomes.length <= 1) return nomes[0] ?? '';
  return `${nomes.slice(0, -1).join(', ')} e ${nomes[nomes.length - 1]}`;
}

const idDe = (o: OfertaAvaliada) => `${o.loja}:${o.idProduto}`;

function introPadrao(tema: string, itens: OfertaAvaliada[]): string {
  const assunto = tema === TEMA_GERAL ? 'várias categorias' : nomeDoTema(tema);
  return `Selecionamos ${itens.length} ofertas de ${assunto} encontradas neste dia em ${listarLojas(itens)}. A escolha leva em conta o desconto, a avaliação de quem comprou e o nosso próprio histórico de preços.`;
}

function encurtar(s: string, max: number): string {
  const t = s.replace(/\s+/g, ' ').trim();
  return t.length <= max ? t : `${t.slice(0, max - 1).trimEnd()}…`;
}

/** Texto curto sem reticências: corta no fim de uma frase e, se não houver, numa palavra. */
function resumir(s: string, max: number): string {
  const t = s.replace(/\s+/g, ' ').trim();
  if (t.length <= max) return t;
  const corte = t.slice(0, max);
  const fimDeFrase = Math.max(corte.lastIndexOf('. '), corte.lastIndexOf('! '), corte.lastIndexOf('? '));
  if (fimDeFrase >= max * 0.55) return corte.slice(0, fimDeFrase + 1);
  const espaco = corte.lastIndexOf(' ');
  return (espaco > max * 0.5 ? corte.slice(0, espaco) : corte).replace(/[\s,;:\-–|(]+$/, '');
}

/** A primeira frase do texto (para o resumo em cartões); se for longa demais, corta numa palavra. */
function primeiraFrase(s: string, max: number): string {
  const limpo = s.replace(/\s+/g, ' ').trim();
  const fim = limpo.search(/[.!?](\s|$)/);
  if (fim >= 30 && fim + 1 <= max) return limpo.slice(0, fim + 1);
  return resumir(limpo, max);
}

/** Descrição para buscadores e redes sociais: até 155 caracteres (o que o Google costuma mostrar), sem reticências. */
function descricaoSeo(s: string): string {
  return resumir(s, 155);
}

/** Nome do produto para listas e tabelas: curto, sem reticências, sem terminar em palavra de ligação. */
export function tituloDoProduto(titulo: string, largura = 40): string {
  return tituloParaArte(titulo, largura).join(' ');
}

/** Gráfico pequeno com o preço de cada dia. Só aparece com pelo menos 3 dias de histórico. */
export function graficoDePreco(pontos: Array<{ dia: string; preco: number }>): string {
  if (pontos.length < 3) return '';
  const L = 132;
  const A = 36;
  const margem = 3;
  const precos = pontos.map((p) => p.preco);
  const min = Math.min(...precos);
  const max = Math.max(...precos);
  const faixa = max - min || 1;
  const coords = pontos.map((p, i) => {
    const x = margem + (i / (pontos.length - 1)) * (L - 2 * margem);
    const y = max === min ? A / 2 : margem + ((max - p.preco) / faixa) * (A - 2 * margem);
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });
  const [ux, uy] = coords[coords.length - 1].split(',');
  const descricao = `Histórico de ${pontos.length} dias: de ${formatarPreco(min)} a ${formatarPreco(max)}`;
  return `<figure class="grafico"><svg viewBox="0 0 ${L} ${A}" width="${L}" height="${A}" role="img" aria-label="${esc(descricao)}"><polyline points="${coords.join(' ')}" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/><circle cx="${ux}" cy="${uy}" r="3" fill="currentColor"/></svg><figcaption>${esc(descricao)}</figcaption></figure>`;
}

// ───────────── páginas ─────────────

interface Site {
  /** Endereço da imagem padrão de pré-visualização (redes sociais), quando foi possível criá-la. */
  imagemPadrao?: string;
  config: Config;
  posts: Post[];
  hoje: string;
  agora: Date;
  /** Temas que têm pelo menos um post no ar, na ordem do menu. */
  temas: string[];
  guias: Guia[];
  /** Achados da Amazon escolhidos à mão (amazon.json). */
  amazon: AchadoDaAmazon[];
  /** Páginas fixas de preço por produto. */
  precos: PaginaDePreco[];
  /** Tudo o que foi visto hoje: a página de cada assunto separa em partes (roupa feminina, masculina, calçado...). */
  deHoje?: OfertaAvaliada[];
}

/** O post do dia ainda interessa a quem pesquisa? */
function postNaBusca(post: Post, agora: Date): boolean {
  return post.dia >= diaMenos(agora, DIAS_DO_POST_NA_BUSCA);
}

const ICONE_DO_SITE = ICONE;
const LOGO = simbolo(34);

type Trilha = Array<[string, string?]>;

/** Endereços dos perfis oficiais da marca (Telegram e Instagram), só os seguros. */
function redesDaMarca(b: Config['blog']): string[] {
  return [b.telegramLink, b.instagramLink, b.whatsappLink].filter((u) => u && urlSegura(u));
}

/** Muda sempre que o CSS muda, para o navegador não usar uma cópia antiga guardada. */
let VERSAO_DO_ESTILO = '1';

/** Em qualquer página: mostra "Oferta nº X" antes do botão de cada produto. Os números vêm dentro da própria página (ver `comNumeros`), sem baixar a lista toda. */
const SCRIPT_DOS_NUMEROS = `(function(){
  var links=[].slice.call(document.querySelectorAll('a[rel~="sponsored"]'));
  var guardados=document.getElementById('numeros-da-pagina');
  if(!links.length||!guardados)return;
  try{
    var porLink=JSON.parse(guardados.textContent),feitos=[];
    links.forEach(function(a){
      var n=porLink[a.getAttribute('href')],pai=a.parentNode;
      if(!n||feitos.indexOf(pai)>=0)return;
      feitos.push(pai);
      var s=document.createElement('span');
      s.textContent='Oferta nº '+n;
      s.setAttribute('style','display:inline-block;width:fit-content;align-self:flex-start;justify-self:start;margin:0 8px 8px 0;padding:3px 10px;border-radius:99px;background:#EDEDF1;color:#3A3A42;font-weight:700;font-size:13px');
      pai.insertBefore(s,a);
    });
  }catch(e){}
})();`;

/** Põe na página o número de cada produto que ela mostra: {link da loja: número}. */
export function comNumeros(html: string, numeroDoLink: (link: string) => number | undefined): string {
  const numeros: Record<string, number> = {};
  for (const [a] of html.matchAll(/<a [^>]*sponsored[^>]*>/g)) {
    const link = /href="([^"]+)"/.exec(a)?.[1]?.replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
    const numero = link && !(link in numeros) ? numeroDoLink(link) : undefined;
    if (link && numero) numeros[link] = numero;
  }
  if (!Object.keys(numeros).length) return html;
  return html.replace('</head>', () => `<script type="application/json" id="numeros-da-pagina">${JSON.stringify(numeros).replace(/</g, '\\u003c')}</script>\n</head>`);
}

/** Os assuntos com desenho e cor própria: o mesmo menu em todas as páginas de lista. */
function menuDeAssuntos(site: Site, atual?: string): string {
  const temas = site.temas.filter((t) => t !== TEMA_GERAL);
  if (!temas.length) return '';
  return `<nav class="assuntos${atual ? ' faixa' : ''}" aria-label="Assuntos">${temas.map((t) => `<a href="categoria-${t}.html" data-c="${t}"${t === atual ? ' aria-current="page"' : ''}><span aria-hidden="true">${esc(NICHOS[t]?.emoji ?? '🛒')}</span>${esc(nomeDoTema(t))}</a>`).join('')}</nav>`;
}

/**
 * Busca e botões que filtram na hora uma lista da própria página (guias e vitrine da inicial). A caixa tem data-filtro com o id da lista;
 * cada item leva data-c (assunto) e data-t (texto). Sem JavaScript, a lista aparece inteira e a caixa fica escondida.
 */
const SCRIPT_DO_FILTRO = `(function(){
function norm(t){return String(t||'').toLowerCase().normalize('NFD').replace(/[\\u0300-\\u036f]/g,'')}
[].forEach.call(document.querySelectorAll('[data-filtro]'),function(caixa){
  var alvo=document.getElementById(caixa.dataset.filtro);if(!alvo)return;
  var itens=[].slice.call(alvo.querySelectorAll('li[data-c]')),botoes=[].slice.call(caixa.querySelectorAll('button[data-c]')),q=caixa.querySelector('input'),info=caixa.querySelector('[role=status]'),max=Number(caixa.dataset.max)||1e9,cat='';
  function mostrar(){
    var termos=norm(q&&q.value).split(/\\s+/).filter(Boolean),n=0;
    itens.forEach(function(li){var ok=(!cat||li.dataset.c===cat)&&termos.every(function(p){return norm(li.dataset.t).indexOf(p)>=0});if(ok)n++;li.hidden=!ok||n>max});
    [].forEach.call(alvo.querySelectorAll('section'),function(s){s.hidden=!s.querySelector('li[data-c]:not([hidden])')});
    botoes.forEach(function(b){b.setAttribute('aria-pressed',String(b.dataset.c===cat))});
    if(info)info.textContent=n?n+(n===1?' resultado':' resultados'):'Nada encontrado. Tente outra palavra.';
  }
  botoes.forEach(function(b){b.addEventListener('click',function(){cat=b.dataset.c;mostrar()})});
  if(q)q.addEventListener('input',mostrar);
  caixa.hidden=false;mostrar();
});
})();`;

function moldura(site: Site, p: { arquivo: string; titulo: string; tituloSeo?: string; descricao: string; corpo: string; imagem?: string; tipo?: string; dadosEstruturados?: unknown; rodapeExtra?: string; trilha?: Trilha; largo?: boolean; foraDaBusca?: boolean }): string {
  const b = site.config.blog;
  const endereco = (arquivo: string) => (b.url ? `${b.url}/${arquivo === 'index.html' ? '' : arquivo}` : '');
  const canonica = endereco(p.arquivo);
  const itensDoMenu: Array<[string, string]> = [['index.html', 'Início'], ...(site.guias.length ? [['guias.html', 'Guias'] as [string, string]] : []), ...(site.precos.length ? [['precos.html', 'Preços'] as [string, string]] : []), ...(opcoesDeGrupo(site.config).length ? [['grupos.html', 'Grupos'] as [string, string]] : []), ...site.temas.map((t): [string, string] => [`categoria-${t}.html`, nomeDoTema(t)]), ...(site.amazon.length ? [['amazon.html', 'Amazon'] as [string, string]] : [])];
  const nav = itensDoMenu.map(([arquivo, rotulo]) => `<a href="${arquivo}"${arquivo === p.arquivo ? ' aria-current="page"' : ''}>${esc(rotulo)}</a>`).join('');
  // O título da aba e dos resultados de busca fica em até 62 caracteres (o Google corta perto de 60): o nome do site só vai se couber.
  const tituloBase = p.tituloSeo ?? p.titulo;
  const tituloCompleto = p.arquivo === 'index.html' ? `${b.nome} — ${p.titulo}` : `${tituloBase} | ${b.nome}`.length <= 62 ? `${tituloBase} | ${b.nome}` : tituloBase;
  const descricao = descricaoSeo(p.descricao);
  const imagem = p.imagem ?? site.imagemPadrao;

  // Dados estruturados: o que a página trouxe + trilha de navegação (+ identidade do site, na página inicial).
  const grafo: unknown[] = [...(((p.dadosEstruturados as { '@graph'?: unknown[] } | undefined)?.['@graph']) ?? [])];
  if (b.url && p.trilha?.length) {
    const passos: Trilha = [['Início', 'index.html'], ...p.trilha];
    grafo.push({ '@type': 'BreadcrumbList', itemListElement: passos.map(([nome, arquivo], i) => ({ '@type': 'ListItem', position: i + 1, name: nome, item: arquivo ? endereco(arquivo) : canonica })) });
  }
  if (b.url && p.arquivo === 'index.html') {
    grafo.push({ '@type': 'WebSite', '@id': `${b.url}/#site`, url: `${b.url}/`, name: b.nome, inLanguage: 'pt-BR' });
    grafo.push({ '@type': 'Organization', '@id': `${b.url}/#org`, name: b.nome, url: `${b.url}/`, logo: ICONE_DO_SITE, ...(redesDaMarca(b).length ? { sameAs: redesDaMarca(b) } : {}) });
  }
  const ld = grafo.length ? { '@context': 'https://schema.org', '@graph': grafo } : undefined;
  const migalhas = p.trilha?.length
    ? `<nav class="trilha" aria-label="Você está em"><a href="index.html">Início</a>${p.trilha.map(([nome, arquivo]) => ` <span aria-hidden="true">›</span> ${arquivo ? `<a href="${arquivo}">${esc(nome)}</a>` : `<span aria-current="page">${esc(encurtar(nome, 60))}</span>`}`).join('')}</nav>\n`
    : '';
  return `<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(tituloCompleto)}</title>
<meta name="description" content="${esc(descricao)}">
<meta name="robots" content="${p.arquivo === '404.html' ? 'noindex' : p.foraDaBusca ? 'noindex,follow' : 'index,follow,max-image-preview:large'}">
${site.config.pinterest.verificacao ? `<meta name="p:domain_verify" content="${esc(site.config.pinterest.verificacao)}">\n` : ''}
<meta name="theme-color" content="#0E0E10">
<meta name="color-scheme" content="light">
<link rel="icon" href="${ICONE_DO_SITE}">
${canonica ? `<link rel="canonical" href="${esc(canonica)}">` : ''}
<meta property="og:site_name" content="${esc(b.nome)}">
<meta property="og:locale" content="pt_BR">
<meta property="og:type" content="${p.tipo ?? 'website'}">
<meta property="og:title" content="${esc(tituloBase)}">
<meta property="og:description" content="${esc(descricao)}">
${canonica ? `<meta property="og:url" content="${esc(canonica)}">` : ''}
${imagem ? `<meta property="og:image" content="${esc(imagem)}">` : ''}
<meta name="twitter:card" content="${imagem ? 'summary_large_image' : 'summary'}">
<meta name="twitter:title" content="${esc(tituloBase)}">
<meta name="twitter:description" content="${esc(descricao)}">
${imagem ? `<meta name="twitter:image" content="${esc(imagem)}">` : ''}
${b.url ? `<link rel="alternate" type="application/rss+xml" title="${esc(b.nome)}" href="${esc(`${b.url}/feed.xml`)}">` : ''}
<link rel="preconnect" href="https://http2.mlstatic.com" crossorigin>
${FONTES}
<link rel="stylesheet" href="estilo.css?v=${VERSAO_DO_ESTILO}">
${ld ? `<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, '\\u003c')}</script>` : ''}
</head>
<body${p.arquivo === 'index.html' ? ' class="inicio"' : ''}>
<a class="pular" href="#conteudo">Pular para o conteúdo</a>
<header class="topo">
  <div class="topo-miolo">
    <a class="marca" href="index.html">${LOGO}${nomeDaMarca(esc(b.nome))}</a>
    <nav aria-label="Seções">${nav}</nav>
    <form class="busca" action="busca.html" method="get" role="search"><input type="search" name="q" placeholder="Produto ou nº" aria-label="Buscar ofertas" autocomplete="off"><button type="submit" aria-label="Buscar">🔍</button></form>
  </div>
</header>
<main id="conteudo"${p.largo ? ' class="largo"' : ''}>
${migalhas}${p.corpo}
  ${b.telegramLink && urlSegura(b.telegramLink) ? `<aside class="chamada"><div><strong>Receba as melhores ofertas na hora</strong><span>Nosso canal do Telegram avisa quando um bom preço aparece.${b.instagramLink && urlSegura(b.instagramLink) ? ` Ou <a href="${esc(b.instagramLink)}" target="_blank" rel="noopener me">siga no Instagram</a>.` : ''}${b.whatsappLink && urlSegura(b.whatsappLink) ? ` Também no <a href="${esc(b.whatsappLink)}" target="_blank" rel="noopener me">WhatsApp</a>.` : ''}</span></div><a class="botao" href="${esc(b.telegramLink)}" target="_blank" rel="noopener">Entrar no canal</a></aside>` : ''}
</main>
<footer class="rodape">
  <div class="rodape-miolo">
    <div class="rodape-marca">
      <p class="rodape-nome">${LOGO}${nomeDaMarca(esc(b.nome))}</p>
      <p>Guias de compra e ofertas das lojas parceiras, com nota, vendas e histórico de preço, atualizados a cada 30 minutos.</p>
    </div>
    <div>
      <p class="rodape-titulo">Navegue</p>
      <p class="rodape-links"><a href="index.html">Início</a> <a href="guias.html">Guias de compra</a>${site.precos.length ? ' <a href="precos.html">Histórico de preços</a>' : ''}${opcoesDeGrupo(site.config).length ? ' <a href="grupos.html">Grupos de ofertas</a>' : ''}${site.amazon.length ? ' <a href="amazon.html">Achadinhos da Amazon</a>' : ''}${b.url ? ' <a href="feed.xml">RSS</a>' : ''}</p>
    </div>
    <div>
      <p class="rodape-titulo">Transparência</p>
      <p class="rodape-links"><a href="sobre.html">Como escolhemos</a> <a href="privacidade.html">Privacidade e afiliados</a>${b.telegramLink && urlSegura(b.telegramLink) ? ` <a href="${esc(b.telegramLink)}" target="_blank" rel="noopener">Canal no Telegram</a>` : ''}${b.instagramLink && urlSegura(b.instagramLink) ? ` <a href="${esc(b.instagramLink)}" target="_blank" rel="noopener me">Siga no Instagram</a>` : ''}${b.whatsappLink && urlSegura(b.whatsappLink) ? ` <a href="${esc(b.whatsappLink)}" target="_blank" rel="noopener me">Canal no WhatsApp</a>` : ''}</p>
    </div>
    <div class="rodape-aviso">
      <p><strong>Aviso:</strong> este site participa de programas de afiliados. Ao comprar pelos links, podemos receber uma comissão, sem custo extra para você.</p>
      ${p.rodapeExtra ?? ''}
    </div>
  </div>
</footer>
${barraDoCelular(site.config, p.arquivo, { precos: site.precos.length > 0, guias: site.guias.length > 0 })}
<script>${SCRIPT_DOS_NUMEROS}</script>
${p.corpo.includes('data-filtro=') ? `<script>${SCRIPT_DO_FILTRO}</script>\n` : ''}${scriptDoContador(b.contador, b.url)}</body>
</html>
`;
}

/** O gráfico fica só em Preços: nas outras páginas o cartão leva até ele. */
function historicoDe(site: Site, o: OfertaAvaliada): string | undefined {
  return site.precos.find((p) => idDe(p.oferta) === idDe(o))?.arquivo;
}

function cartaoDoProduto(o: ItemDoPost, posicao: number, paginaDePreco?: string): string {
  const loja = NOME_DA_LOJA[o.loja] ?? o.loja;
  const imagem = urlSegura(o.imagem);
  const selos: string[] = [];
  if (o.desconto && o.desconto > 0) selos.push(`<span class="selo destaque">-${Math.round(o.desconto)}%</span>`);
  for (const d of o.destaques ?? []) selos.push(`<span class="selo destaque">${esc(d)}</span>`);
  if (o.menorPrecoEmDias) selos.push(`<span class="selo">Menor preço em ${o.menorPrecoEmDias} dias</span>`);
  if (o.freteGratis) selos.push('<span class="selo">Frete grátis</span>');

  const nota = o.nota && o.nota > 0 ? o.nota.toFixed(1).replace('.', ',') : '';
  const avaliacao = [
    nota ? `<span class="estrelas" role="img" aria-label="Nota ${nota} de 5"><svg viewBox="0 0 20 20" width="15" height="15" aria-hidden="true"><path d="M10 1.5l2.6 5.5 6 .8-4.4 4.2 1.1 6L10 15l-5.3 3 1.1-6L1.4 7.8l6-.8z" fill="currentColor"/></svg><b>${nota}</b></span>` : '',
    o.vendas && o.vendas > 0 ? `<span>${formatarVendas(o.vendas)} vendidos</span>` : '',
  ].filter(Boolean);
  const social: string[] = [];
  if (o.precoVsMediana !== undefined && Math.abs(o.precoVsMediana) >= 3) social.push(`preço ${Math.abs(o.precoVsMediana)}% ${o.precoVsMediana < 0 ? 'abaixo' : 'acima'} da mediana da lista`);
  social.push(loja);

  const de =o.precoOriginal && o.precoOriginal > o.preco ? `<s>${formatarPreco(o.precoOriginal)}</s> ` : '';
  return `<li class="cartao${posicao === 1 ? ' primeiro' : ''}">
  <span class="posicao">${posicao}</span>
  ${imagem ? `<img src="${esc(imagem)}" alt="${esc(encurtar(o.titulo, 110))}" width="140" height="140" loading="${posicao <= 2 ? 'eager' : 'lazy'}" decoding="async" referrerpolicy="no-referrer">` : '<div class="semimagem" aria-hidden="true"></div>'}
  <div class="corpo">
    <h2>${esc(o.titulo)}</h2>
    ${avaliacao.length ? `<p class="avaliacao">${avaliacao.join('')}</p>` : ''}
    <p class="preco">${de}<strong>${formatarPreco(o.preco)}</strong></p>
    ${selos.length ? `<p class="selos">${selos.join(' ')}</p>` : ''}
    <p class="social">${esc(social.join(' · '))}${o.vistoEm ? ` · preço visto em ${esc(dataBr(diaDe(new Date(o.vistoEm))))}` : ''}</p>
    ${o.texto ? `<p class="analise">${esc(o.texto)}</p>` : ''}
    ${paginaDePreco ? `<p class="social"><a href="${paginaDePreco}">Ver o histórico de preço deste produto</a></p>` : ''}
    <a class="botao" href="${esc(o.link)}" target="_blank" rel="sponsored nofollow noopener">Ver oferta ${o.loja === 'mercadolivre' ? 'no' : 'na'} ${esc(loja)}</a>
  </div>
</li>`;
}

function paginaDoPost(site: Site, post: Post): string {
  const d = post.dados;
  const atualizado = dataEHora(post.atualizadoEm);
  const antigo = post.dia !== site.hoje;
  const maisNovo = site.posts.find((p) => p.tema === post.tema); // a lista vem do mais novo para o mais antigo
  const aviso = antigo
    ? `<p class="antigo">Este post é de ${dataBr(post.dia)}. Os preços e a disponibilidade podem ter mudado. ${maisNovo && maisNovo.arquivo !== post.arquivo ? `<a href="${maisNovo.arquivo}">Veja o post mais recente de ${esc(nomeDoTema(post.tema))}</a>.` : '<a href="index.html">Veja as ofertas mais recentes</a>.'}</p>`
    : '';
  const descricao = `${post.titulo}: ${d.itens.slice(0, 3).map((i) => tituloDoProduto(i.titulo, 36)).join('; ')}.`;
  const b = site.config.blog;
  const dadosEstruturados = {
    '@context': 'https://schema.org',
    '@graph': [
      { '@type': 'BlogPosting', headline: post.titulo, datePublished: `${post.dia}T00:00:00-03:00`, dateModified: new Date(post.atualizadoEm).toISOString(), author: { '@type': 'Organization', name: b.nome } },
      { '@type': 'ItemList', name: post.titulo, numberOfItems: d.itens.length, itemListElement: d.itens.map((o, i) => ({ '@type': 'ListItem', position: i + 1, name: o.titulo, url: o.link })) },
    ],
  };
  const corpo = `  <article>
  <h1>${esc(post.titulo)}</h1>
  <p class="data"><a href="categoria-${post.tema}.html">${esc(nomeDoTema(post.tema))}</a> · Atualizado em <time datetime="${new Date(post.atualizadoEm).toISOString()}">${esc(atualizado)}</time></p>
  ${aviso}
  <p class="intro">${esc(d.intro)}</p>
  <ol class="lista">
${d.itens.map((o, i) => cartaoDoProduto(o, i + 1, historicoDe(site, o))).join('\n')}
  </ol>
  ${d.fim ? `<section class="fim"><h2>Como escolher</h2><p>${esc(d.fim)}</p></section>` : ''}
  </article>`;
  const rodapeExtra = `<p>Preços conferidos em ${esc(atualizado)}. Eles podem mudar a qualquer momento; vale o preço mostrado na loja.</p>${d.temIA ? '\n  <p>Os textos desta página são escritos por inteligência artificial a partir do nome e dos dados de cada produto. Confira os detalhes na página da loja antes de comprar.</p>' : ''}`;
  return moldura(site, { arquivo: post.arquivo, titulo: post.titulo, descricao, corpo, imagem: urlSegura(d.itens[0]?.imagem), tipo: 'article', dadosEstruturados, rodapeExtra, foraDaBusca: !postNaBusca(post, site.agora), trilha: [[nomeDoTema(post.tema), `categoria-${post.tema}.html`], [post.titulo]] });
}

function anoDe(agora: Date): string {
  return diaDe(agora).slice(0, 4);
}

function tituloDoGuia(tipo: TipoDeGuia, n: number, ano: string): string {
  return `Melhores ${tipo.nome} de ${ano}: top ${n} comparados`;
}

function tabelaComparativa(itens: ItemDoPost[]): string {
  const linhas = itens.map((o, i) => {
    const nota = o.nota && o.nota > 0 ? o.nota.toFixed(1).replace('.', ',') : '—';
    const vendas = o.vendas && o.vendas > 0 ? formatarVendas(o.vendas) : '—';
    const vsMedia = o.precoVsMediana === undefined ? '—' : o.precoVsMediana === 0 ? 'na média' : `${o.precoVsMediana > 0 ? '+' : '−'}${Math.abs(o.precoVsMediana)}%`;
    return `<tr><td>${i + 1}</td><td><a href="${esc(o.link)}" target="_blank" rel="sponsored nofollow noopener">${esc(tituloDoProduto(o.titulo, 32))}</a></td><td>${formatarPreco(o.preco)}</td><td>${vsMedia}</td><td>${nota}</td><td>${vendas}</td><td>${(o.destaques ?? []).length ? `<span class="etiquetas">${(o.destaques ?? []).map((d) => `<span class="etiqueta">${esc(d)}</span>`).join('')}</span>` : '—'}</td></tr>`;
  });
  return `<div class="tabela"><table>
<thead><tr><th>#</th><th>Produto</th><th>Preço</th><th>vs. média da lista</th><th>Nota</th><th>Vendidos</th><th>Destaque</th></tr></thead>
<tbody>
${linhas.join('\n')}
</tbody></table></div>`;
}

/** Os "campeões" do guia (custo-benefício, mais vendido, melhor avaliado...), para o leitor decidir em dez segundos. */
function melhoresEscolhas(itens: ItemDoPost[]): string {
  const rotulos = ['Melhor custo-benefício', 'Mais vendido', 'Melhor avaliado', 'Mais barato da lista'];
  // Um produto que ganha vários selos aparece uma vez só, com todos eles.
  const grupos: Array<{ item: ItemDoPost; selos: string[] }> = [];
  for (const rotulo of rotulos) {
    const o = itens.find((i) => (i.destaques ?? []).includes(rotulo));
    if (!o) continue;
    const grupo = grupos.find((g) => g.item === o);
    if (grupo) grupo.selos.push(rotulo);
    else grupos.push({ item: o, selos: [rotulo] });
  }
  if (grupos.length === 0) return '';
  const cartoes = grupos.map(({ item: o, selos }) => {
    const imagem = urlSegura(o.imagem);
    return `<li class="escolha">
    <span class="escolha-selos">${selos.map((r) => `<span class="escolha-rotulo">${esc(r)}</span>`).join('')}</span>
    ${imagem ? `<img src="${esc(imagem)}" alt="${esc(tituloDoProduto(o.titulo, 80))}" width="72" height="72" loading="lazy" decoding="async" referrerpolicy="no-referrer">` : ''}
    <a class="escolha-nome" href="${esc(o.link)}" target="_blank" rel="sponsored nofollow noopener">${esc(tituloDoProduto(o.titulo, 38))}</a>
    <span class="escolha-preco">${formatarPreco(o.preco)}</span>
  </li>`;
  });
  return `<h2 class="secao">Em resumo: nossas escolhas</h2>\n  <ul class="escolhas">\n  ${cartoes.join('\n  ')}\n  </ul>\n  `;
}

/** Há quanto tempo o robô viu o produto à venda para podermos dizer que ele está disponível. Mais velho que isso, não afirmamos nada. */
const DIAS_PARA_AFIRMAR_DISPONIBILIDADE = 2;

/** Só afirma "em estoque" (para o Google) se o robô viu o produto à venda nos últimos 2 dias. */
function vistoRecentemente(o: ItemDoPost, agora: Date): boolean {
  return Boolean(o.vistoEm) && agora.getTime() - (o.vistoEm as number) <= DIAS_PARA_AFIRMAR_DISPONIBILIDADE * 86_400_000;
}

function paginaDoGuia(site: Site, guia: Guia): string {
  const d = guia.dados;
  const b = site.config.blog;
  const atualizado = dataEHora(guia.atualizadoEm);
  const faq: PerguntaFrequente[] = perguntasDoGuia(guia.tipo, d.itens.length, d.ano);
  const slug = guia.tipo.slug;
  const paraReforco = d.itens.map((o) => ({ titulo: tituloDoProduto(o.titulo, 60), preco: o.preco, nota: o.nota, vendas: o.vendas, recente: vistoRecentemente(o, site.agora) }));
  const rapidas = respostasRapidas(slug, paraReforco, (d.marcas ?? []).map((m) => m.marca));
  // A introdução fica guardada: na virada do ano ela continuava dizendo "de 2026" embaixo do título de 2027.
  const intro = d.intro.replaceAll(`de ${Number(d.ano) - 1}`, `de ${d.ano}`);
  const outros = site.guias.filter((g) => g.arquivo !== guia.arquivo);
  const relacionados = [...outros.filter((g) => g.tipo.categoria === guia.tipo.categoria), ...outros.filter((g) => g.tipo.categoria !== guia.tipo.categoria)].slice(0, 6);
  const descricao = descricaoReforcada(slug, paraReforco, d.ano) ?? `Comparamos ${d.itens.length} ${guia.tipo.nome}: nota, vendas e preço de cada um, o que olhar antes de comprar e perguntas frequentes. Atualizado em ${dataBr(diaDe(new Date(guia.atualizadoEm)))}.`;
  const dadosEstruturados = {
    '@context': 'https://schema.org',
    '@graph': [
      { '@type': 'Article', headline: guia.titulo, description: descricao, inLanguage: 'pt-BR', datePublished: new Date(guia.atualizadoEm).toISOString(), dateModified: new Date(guia.atualizadoEm).toISOString(), ...(urlSegura(d.itens[0]?.imagem) ? { image: [urlSegura(d.itens[0]?.imagem)] } : {}), ...(b.url ? { mainEntityOfPage: `${b.url}/${guia.arquivo}` } : {}), author: { '@type': 'Organization', name: b.nome }, publisher: { '@type': 'Organization', name: b.nome } },
      {
        '@type': 'ItemList',
        name: guia.titulo,
        numberOfItems: d.itens.length,
        itemListElement: d.itens.map((o, i) => ({
          '@type': 'ListItem',
          position: i + 1,
          item: { '@type': 'Product', name: o.titulo, ...marcaParaOGoogle(o.titulo, guia.tipo.slug), description: descricaoParaOGoogle(o), ...(urlSegura(o.imagem) ? { image: urlSegura(o.imagem) } : {}), url: o.link, offers: { '@type': 'Offer', url: o.link, price: o.preco.toFixed(2), priceCurrency: 'BRL', ...(vistoRecentemente(o, site.agora) ? { availability: 'https://schema.org/InStock' } : {}), ...(NOME_DA_LOJA[o.loja] ? { seller: { '@type': 'Organization', name: NOME_DA_LOJA[o.loja] } } : {}) } },
        })),
      },
      { '@type': 'FAQPage', mainEntity: [...rapidas, ...faq].map((f) => ({ '@type': 'Question', name: f.pergunta, acceptedAnswer: { '@type': 'Answer', text: f.resposta } })) },
    ],
  };
  const corpo = `  <article>
  <h1>${esc(guia.titulo)}</h1>
  <p class="data"><a href="guias.html">Guias de compra</a> · <a href="sobre.html">Como escolhemos</a> · Atualizado em <time datetime="${new Date(guia.atualizadoEm).toISOString()}">${esc(atualizado)}</time> · ${d.itens.length} produtos comparados</p>
  <p class="intro">${esc(intro)}</p>
  ${melhoresEscolhas(d.itens)}${rapidas.length ? `<section class="faq"><h2>Respostas rápidas</h2>\n${rapidas.map((f) => `  <h3>${esc(f.pergunta)}</h3>\n  <p>${esc(f.resposta)}</p>`).join('\n')}\n  </section>\n  ` : ''}${marcaContraMarca(site, d.marcas ?? [])}${baratosAgora(site, d.itens)}<h2 class="secao">Comparativo rápido</h2>
  ${tabelaComparativa(d.itens)}
  <h2 class="secao">Os ${d.itens.length} melhores, em detalhe</h2>
  <ol class="lista">
${d.itens.map((o, i) => cartaoDoProduto(o, i + 1, historicoDe(site, o))).join('\n')}
  </ol>
  <section class="fim"><h2>O que observar antes de comprar</h2><ul>${guia.tipo.criterios.map((c, i) => `<li><strong>${esc(c)}</strong>${explicacaoDoCriterio(guia.tipo.slug, i) ? `: ${esc(explicacaoDoCriterio(guia.tipo.slug, i)!)}` : ''}</li>`).join('')}</ul>${d.fim ? `<p>${esc(d.fim)}</p>` : ''}</section>
  <section class="faq"><h2>Perguntas frequentes</h2>
${faq.map((f) => `  <h3>${esc(f.pergunta)}</h3>\n  <p>${esc(f.resposta)}</p>`).join('\n')}
  </section>
  ${relacionados.length ? `<section class="fim"><h2>Veja também</h2><ul>${relacionados.map((g) => `<li><a href="${g.arquivo}">${esc(g.titulo)}</a></li>`).join('')}</ul></section>` : ''}
  </article>`;
  const rodapeExtra = `<p>Preços vistos pelo nosso robô nas datas indicadas em cada produto. Eles mudam a qualquer momento; vale o preço mostrado na loja.</p>${d.temIA ? '\n  <p>Alguns textos desta página são escritos por inteligência artificial a partir do nome e dos dados de cada produto. Confira os detalhes na página da loja antes de comprar.</p>' : ''}`;
  return moldura(site, { arquivo: guia.arquivo, titulo: guia.titulo, tituloSeo: REFORCOS[slug]?.titulo(d.ano, d.itens.length) ?? `Melhores ${guia.tipo.nome} de ${d.ano} (Top ${d.itens.length})`, descricao, corpo, imagem: urlSegura(d.itens[0]?.imagem), tipo: 'article', dadosEstruturados, rodapeExtra, trilha: [['Guias', 'guias.html'], [guia.titulo]] });
}

/** O melhor de cada marca lado a lado e a resposta curta para "X ou Y?". */
function marcaContraMarca(site: Site, marcas: ProdutoDaMarca[]): string {
  if (marcas.length < 2) return '';
  // Três colunas só: no celular o preço precisa aparecer sem arrastar a tabela.
  const linhas = marcas.map((m) => {
    const o = m.oferta;
    const pagina = site.precos.find((p) => idDe(p.oferta) === idDe(o))?.arquivo;
    const dados = [m.tamanho, o.nota && o.nota > 0 ? `nota ${o.nota.toFixed(1).replace('.', ',')}` : '', o.vendas && o.vendas > 0 ? `${formatarVendas(o.vendas)} vendidos` : ''].filter(Boolean).join(' · ');
    return `<tr><td><strong>${esc(m.marca)}</strong></td><td><a href="${esc(o.link)}" target="_blank" rel="sponsored nofollow noopener">${esc(tituloDoProduto(o.titulo, 40))}</a>${dados ? `<br><small>${esc(dados)}</small>` : ''}${pagina ? `<br><small><a href="${pagina}">Histórico de preço</a></small>` : ''}</td><td><strong>${formatarPreco(o.preco)}</strong><br><small>em ${esc(dataBr(diaDe(new Date(m.vistoEm))).slice(0, 5))}</small></td></tr>`;
  });
  const duvidas = duvidasEntreMarcas(marcas);
  return `<h2 class="secao">Marca contra marca</h2>
  <p class="intro apoio">O melhor produto de cada marca, lado a lado, com o último preço que vimos.</p>
  <div class="tabela marcas"><table>
<thead><tr><th>Marca</th><th>Produto</th><th>Preço</th></tr></thead>
<tbody>
${linhas.join('\n')}
</tbody></table></div>
  ${duvidas.length ? `<section class="faq"><h2>Na dúvida entre duas marcas?</h2>\n${duvidas.map((d) => `  <h3>${esc(d.pergunta)}</h3>\n  <p>${esc(d.resposta)}</p>`).join('\n')}\n  </section>` : ''}
  `;
}

/** O que está mais barato que o normal agora, pelo histórico do robô: o dado do guia que nenhum outro site tem. */
function baratosAgora(site: Site, itens: ItemDoPost[]): string {
  const quedas = itens
    .map((o) => ({ o, a: analisarPreco(o.grafico ?? [], o, site.hoje) }))
    .filter((x) => x.a && x.a.variacao <= -0.05)
    .sort((x, y) => x.a!.variacao - y.a!.variacao)
    .slice(0, 4);
  if (!quedas.length) return '';
  const paginas = new Map(site.precos.map((p) => [idDe(p.oferta), p.arquivo]));
  return `<section class="fim"><h2>Mais baratos que o normal hoje</h2><ul>${quedas.map(({ o, a }) => {
    const nome = esc(tituloDoProduto(o.titulo));
    const arquivo = paginas.get(idDe(o));
    return `<li><strong>${arquivo ? `<a href="${arquivo}">${nome}</a>` : nome}</strong>: ${formatarPreco(o.preco)}, ${Math.round(-a!.variacao * 100)}% abaixo do preço normal (${formatarPreco(a!.normal)}) nos ${a!.dias} dias que registramos.</li>`;
  }).join('')}</ul></section>\n  `;
}

/** Gráfico grande da página de preço: os valores aparecem no eixo e o preço normal é a linha tracejada. */
function graficoGrande(p: PaginaDePreco): string {
  if (p.serie.length < 3) return '';
  const [L, A, esq, dir, topo, base] = [440, 230, 82, 10, 16, 32];
  const precos = p.serie.map((d) => d.preco);
  const [min, max] = [Math.min(...precos), Math.max(...precos)];
  const folga = (max - min || max * 0.1) * 0.12;
  const [lo, hi] = [min - folga, max + folga];
  const inicio = Date.parse(p.serie[0]!.dia);
  const total = Date.parse(p.vistoEm) - inicio || 1;
  const x = (dia: string) => esq + ((Date.parse(dia) - inicio) / total) * (L - esq - dir);
  const y = (v: number) => topo + ((hi - v) / (hi - lo)) * (A - topo - base);
  const pontos = p.serie.map((d) => `${x(d.dia).toFixed(1)},${y(d.preco).toFixed(1)}`);
  const [ux, uy] = pontos[pontos.length - 1]!.split(',');
  const eixo = (v: number) => `<text x="${esq - 10}" y="${(y(v) + 4).toFixed(1)}" text-anchor="end">${esc(formatarPreco(v))}</text><line x1="${esq}" x2="${L - dir}" y1="${y(v).toFixed(1)}" y2="${y(v).toFixed(1)}" class="grade"/>`;
  const normal = p.analise ? `<line x1="${esq}" x2="${L - dir}" y1="${y(p.analise.normal).toFixed(1)}" y2="${y(p.analise.normal).toFixed(1)}" class="normal"/>` : '';
  const legenda = `Preço por dia, de ${dataBr(p.serie[0]!.dia)} a ${dataBr(p.vistoEm)}`;
  return `<figure class="grafico-grande"><svg viewBox="0 0 ${L} ${A}" role="img" aria-label="${esc(`${legenda}: de ${formatarPreco(min)} a ${formatarPreco(max)}`)}">${eixo(max)}${max > min ? eixo(min) : ''}${normal}<polyline points="${pontos.join(' ')}" class="linha"/><circle cx="${ux}" cy="${uy}" r="5" class="ponto-final"/><text x="${esq}" y="${A - 8}">${esc(dataBr(p.serie[0]!.dia))}</text><text x="${L - dir}" y="${A - 8}" text-anchor="end">${esc(dataBr(p.vistoEm))}</text></svg><figcaption>${esc(legenda)}${normal ? '. Linha tracejada: preço normal (o do meio do período)' : ''}.</figcaption></figure>`;
}

/** Página fixa de um produto: a resposta primeiro ("está barato?"), depois o gráfico, os números e as alternativas. */
/** A marca, quando o título diz qual é. Sem marca reconhecida o campo não vai: nada é inventado. */
function marcaParaOGoogle(titulo: string, slug: string): { brand?: { '@type': 'Brand'; name: string } } {
  const marca = marcaDoTitulo(titulo, slug);
  return marca ? { brand: { '@type': 'Brand', name: marca } } : {};
}

/** Descrição do produto só com o que o anúncio e o robô sabem. Nota, frete e troca são da loja, não nossos: não são declarados. */
function descricaoParaOGoogle(o: { titulo: string; loja: string; preco: number }): string {
  return `${o.titulo}. Vendido na ${NOME_DA_LOJA[o.loja] ?? 'loja'}, visto por ${formatarPreco(o.preco)}.`;
}

function paginaDePreco(site: Site, p: PaginaDePreco, texto: string | undefined): string {
  const o = p.oferta;
  const loja = NOME_DA_LOJA[o.loja] ?? o.loja;
  const a = p.analise;
  const r = respostaDoPreco(p, site.hoje);
  const faq = perguntasDoPreco(p, site.hoje, loja);
  const guia = site.guias.find((g) => g.tipo.slug === p.tipo.slug);
  const irmas = site.precos.filter((q) => q.arquivo !== p.arquivo && q.tipo.slug === p.tipo.slug && vaiParaABusca(q, site.hoje)).slice(0, 6);
  const imagem = urlSegura(o.imagem);
  const canonica = site.config.blog.url ? `${site.config.blog.url}/${p.arquivo}` : undefined;
  const recente = p.vistoEm >= diaMenos(site.agora, DIAS_PARA_AFIRMAR_DISPONIBILIDADE);
  const descricao = a && r ? `${p.nome}: ${formatarPreco(a.atual)} em ${dataBr(p.vistoEm)}. Está barato? ${r.curta}. Menor preço registrado: ${formatarPreco(a.menor)}. Veja o gráfico.` : `${p.nome}: histórico de preço registrado dia a dia.`;
  const dadosEstruturados = {
    '@graph': [
      { '@type': 'Product', name: p.nome, ...(imagem ? { image: imagem } : {}), ...marcaParaOGoogle(o.titulo, p.tipo.slug), description: descricaoParaOGoogle(o), ...(canonica ? { url: canonica } : {}), offers: { '@type': 'Offer', url: o.link, price: o.preco.toFixed(2), priceCurrency: 'BRL', ...(recente ? { availability: 'https://schema.org/InStock' } : {}), seller: { '@type': 'Organization', name: loja } } },
      ...(faq.length ? [{ '@type': 'FAQPage', mainEntity: faq.map((f) => ({ '@type': 'Question', name: f.pergunta, acceptedAnswer: { '@type': 'Answer', text: f.resposta } })) }] : []),
    ],
  };
  const numeros = a ? `<dl class="numeros-do-preco"><div><dt>${p.vistoEm === site.hoje ? 'Hoje' : `Em ${dataBr(p.vistoEm)}`}</dt><dd>${formatarPreco(a.atual)}</dd></div><div><dt>Preço normal</dt><dd>${formatarPreco(a.normal)}</dd></div><div><dt>Menor registrado</dt><dd>${formatarPreco(a.menor)}</dd></div><div><dt>Maior registrado</dt><dd>${formatarPreco(a.maior)}</dd></div></dl>` : '';
  const dadosDaLoja = [o.nota && o.nota > 0 ? `nota ${o.nota.toFixed(1).replace('.', ',')} de 5` : '', o.vendas && o.vendas > 0 ? `${formatarVendas(o.vendas)} vendidos` : ''].filter(Boolean).join(' e ');
  const corpo = `  <article>
  <h1>${esc(p.nome)}: preço hoje e histórico</h1>
  <p class="data"><a href="precos.html">Histórico de preços</a> · ${guia ? `<a href="${guia.arquivo}">${esc(guia.titulo)}</a> · ` : ''}Preço visto em <time datetime="${p.vistoEm}">${dataBr(p.vistoEm)}</time></p>
  ${r ? `<section class="resposta ${r.tom}"><h2>Está barato agora? <span>${esc(r.curta)}</span></h2><p>${esc(r.texto)}</p></section>` : ''}
  <div class="produto-do-preco">${imagem ? `<img src="${esc(imagem)}" alt="${esc(p.nome)}" width="180" height="180" referrerpolicy="no-referrer">` : ''}<div><p class="preco"><strong>${formatarPreco(o.preco)}</strong></p><p class="social">${esc([loja, dadosDaLoja].filter(Boolean).join(' · '))}</p><a class="botao" href="${esc(o.link)}" target="_blank" rel="sponsored nofollow noopener">Conferir o preço ${o.loja === 'mercadolivre' ? 'no' : 'na'} ${esc(loja)}</a></div></div>
  <h2 class="secao">Histórico de preço</h2>
  ${numeros}
  ${graficoGrande(p)}
  ${texto ? `<section class="fim"><h2>Sobre o produto</h2><p>${esc(texto)}</p></section>` : ''}
  <section class="fim"><h2>O que olhar em ${esc(p.tipo.nome)}</h2><ul>${p.tipo.criterios.map((c, i) => `<li><strong>${esc(c)}</strong>${explicacaoDoCriterio(p.tipo.slug, i) ? `: ${esc(explicacaoDoCriterio(p.tipo.slug, i)!)}` : ''}</li>`).join('')}</ul>${guia ? `<p>Quer comparar? Veja <a href="${guia.arquivo}">${esc(guia.titulo)}</a>.</p>` : ''}</section>
  ${faq.length ? `<section class="faq"><h2>Perguntas frequentes</h2>\n${faq.map((f) => `  <h3>${esc(f.pergunta)}</h3>\n  <p>${esc(f.resposta)}</p>`).join('\n')}\n  </section>` : ''}
  ${irmas.length ? `<section class="fim"><h2>Mais preços de ${esc(p.tipo.nome)}</h2><ul>${irmas.map((q) => `<li><a href="${q.arquivo}">${esc(q.nome)}</a>: ${formatarPreco(q.oferta.preco)}</li>`).join('')}</ul></section>` : ''}
  </article>`;
  const rodapeExtra = `<p>Nome do anúncio: ${esc(o.titulo)}. O histórico é deste anúncio e pode mudar conforme a cor, o tamanho ou a voltagem. Vale o preço mostrado na loja.</p>${texto ? '\n  <p>O texto "Sobre o produto" é escrito por inteligência artificial a partir do nome e dos dados do anúncio.</p>' : ''}`;
  return moldura(site, { arquivo: p.arquivo, titulo: `${p.nome}: preço hoje e histórico`, tituloSeo: `${p.nome}: preço e histórico`, descricao, corpo, imagem, dadosEstruturados, rodapeExtra, foraDaBusca: !vaiParaABusca(p, site.hoje), trilha: [['Preços', 'precos.html'], [p.nome]] });
}

/** Busca, filtro por assunto e "ver mais" da página de preços. Sem JavaScript, a lista inteira aparece. */
const SCRIPT_DOS_PRECOS = `(function(){
  var q=document.getElementById('q-precos'),info=document.getElementById('info-precos'),so=document.getElementById('so-baratos'),caixa=document.getElementById('filtros-precos');
  var secoes=[].slice.call(document.querySelectorAll('.precos-secao')),chips=[].slice.call(caixa.querySelectorAll('[data-c]')),cat='',abertas={};
  function norm(t){return String(t).toLowerCase().normalize('NFD').replace(/[\\u0300-\\u036f]/g,'');}
  var itens=secoes.map(function(s){return [].slice.call(s.querySelectorAll('.resumo')).map(function(li){return {li:li,t:norm(li.getAttribute('data-t')),b:li.hasAttribute('data-barato')};});});
  function mostrar(){
    var termos=norm(q.value).split(/\\s+/).filter(Boolean),total=0;
    secoes.forEach(function(s,i){
      var c=s.getAttribute('data-c'),n=0,max=termos.length||cat||so.checked||abertas[c]?1e9:12;
      itens[i].forEach(function(x){
        var ok=(!cat||cat===c)&&(!so.checked||x.b)&&termos.every(function(p){return x.t.indexOf(p)>=0;});
        if(ok)n++;
        x.li.hidden=!ok||n>max;
      });
      s.hidden=!n;total+=n;
      var mais=s.querySelector('.ver-mais');mais.hidden=n<=max;mais.textContent='Ver os '+n+' produtos';
    });
    chips.forEach(function(b){b.setAttribute('aria-pressed',String(b.getAttribute('data-c')===cat));});
    info.textContent=total?total+(total===1?' produto':' produtos'):'Nada encontrado. Tente outra palavra.';
  }
  q.addEventListener('input',mostrar);so.addEventListener('change',mostrar);
  chips.forEach(function(b){b.addEventListener('click',function(){cat=b.getAttribute('data-c');mostrar();});});
  secoes.forEach(function(s){s.querySelector('.ver-mais').addEventListener('click',function(){abertas[s.getAttribute('data-c')]=1;mostrar();});});
  caixa.hidden=false;mostrar();
})();`;

/** A lista de Preços sem o mesmo produto duas vezes: entre anúncios do mesmo tipo fica o de melhor nota e vendas. */
function precosSemRepetir(precos: PaginaDePreco[]): PaginaDePreco[] {
  const linhas = precos.map((p) => ({ ...p.oferta, categoria: p.tipo.slug, pontos: 0, pagina: p }));
  const tipos = [...new Set(linhas.map((l) => l.categoria))];
  const ficam = new Set(tipos.flatMap((t) => semRepetidos(linhas.filter((l) => l.categoria === t))).map((l) => l.pagina));
  return precos.filter((p) => ficam.has(p));
}

function paginaDosPrecos(site: Site): string {
  // "Abaixo do normal" só vale para preço visto nos últimos dias; o resto mostra a data e vai para o fim.
  const recente = (p: PaginaDePreco) => p.vistoEm >= diaMenos(site.agora, 2);
  const item = (p: PaginaDePreco) => {
    const o = p.oferta;
    const a = p.analise;
    const r = respostaDoPreco(p, site.hoje);
    const imagem = urlSegura(o.imagem);
    const loja = NOME_DA_LOJA[o.loja] ?? o.loja;
    const diferenca = a ? Math.round(Math.abs(a.variacao) * 100) : 0;
    const selo = !a || !r ? '' : !recente(p) ? `Preço de ${dataBr(p.vistoEm)}` : r.tom === 'bom' ? `${diferenca}% abaixo do normal` : r.tom === 'ruim' ? `${diferenca}% acima do normal` : 'Preço de sempre';
    const loja2 = [loja, o.nota && o.nota > 0 ? `nota ${o.nota.toFixed(1).replace('.', ',')}` : '', o.vendas && o.vendas > 0 ? `${formatarVendas(o.vendas)} vendidos` : ''].filter(Boolean).join(' · ');
    return `<li class="resumo" data-t="${esc(`${o.titulo} ${p.tipo.nome}`)}"${r?.tom === 'bom' && recente(p) ? ' data-barato' : ''}>
  ${imagem ? `<img src="${esc(imagem)}" alt="${esc(p.nome)}" width="88" height="88" loading="lazy" referrerpolicy="no-referrer">` : ''}
  <div>
    <h3><a href="${p.arquivo}">${esc(p.nome)}</a></h3>
    ${selo ? `<p class="selo-preco ${recente(p) ? r!.tom : 'neutro'}">${selo}</p>` : ''}
    <p class="preco-atual">${formatarPreco(o.preco)}</p>
    ${a ? `<p class="data">Normal ${formatarPreco(a.normal)} · menor ${formatarPreco(a.menor)}</p>` : ''}
    <p class="data">${esc(loja2)}</p>
    ${graficoDePreco(p.serie)}
    <a class="botao claro" href="${esc(o.link)}" target="_blank" rel="sponsored nofollow noopener" aria-label="${esc(`Ver na ${loja}: ${p.nome}`)}">Ver ${o.loja === 'mercadolivre' ? 'no' : 'na'} ${esc(loja)}</a>
  </div>
</li>`;
  };
  // Primeiro o que está mais abaixo do preço normal; produto que o robô não vê há semanas não entra na lista.
  const lista = precosSemRepetir(site.precos.filter((p) => vaiParaABusca(p, site.hoje))).sort((x, y) => Number(recente(y)) - Number(recente(x)) || x.analise!.variacao - y.analise!.variacao);
  const categorias = [...new Set(lista.map((p) => p.tipo.categoria))].map((c) => ({ c, nome: NOME_DA_CATEGORIA[c] ?? c, itens: lista.filter((p) => p.tipo.categoria === c) })).sort((x, y) => y.itens.length - x.itens.length);
  const corpo = `  <h1>Histórico de preços: está barato agora?</h1>
  <p class="intro">Nosso robô anota o preço de ${lista.length} produtos. Antes de comprar, veja se o valor de hoje está abaixo do normal ou se vale esperar.</p>
  <div class="painel filtros-precos" id="filtros-precos" hidden>
    <h2>Que produto você quer conferir?</h2>
    <input type="search" id="q-precos" placeholder="Buscar produto (ex.: fone, air fryer, creatina)" aria-label="Buscar no histórico de preços" autocomplete="off">
    <div class="chips"><button type="button" data-c="">Todos</button>${categorias.map((k) => `<button type="button" data-c="${esc(k.c)}">${esc(NICHOS[k.c]?.emoji ?? '🛒')} ${esc(k.nome)} (${k.itens.length})</button>`).join('')}</div>
    <label><input type="checkbox" id="so-baratos"> Só o que está abaixo do preço normal</label>
    <p class="data" id="info-precos" role="status"></p>
  </div>
  ${categorias.map((k) => `<section class="precos-secao" data-c="${esc(k.c)}"><h2 class="secao">${esc(k.nome)}</h2>\n  <ul class="posts">\n${k.itens.map(item).join('\n')}\n  </ul>\n  <button type="button" class="botao claro ver-mais" hidden>Ver mais</button></section>`).join('\n  ')}
  <script>${SCRIPT_DOS_PRECOS}</script>`;
  return moldura(site, { arquivo: 'precos.html', titulo: 'Histórico de preços: está barato agora?', descricao: `Histórico de preço de ${lista.length} produtos: preço de hoje, preço normal e menor valor registrado, com busca, para saber se vale comprar agora.`, corpo, trilha: [['Preços']], largo: true });
}

function cartaoDeGuia(g: Guia): string {
  const imagem = urlSegura(g.dados.itens[0]?.imagem);
  return `<li class="resumo" data-c="${esc(g.tipo.categoria)}" data-t="${esc(`${g.titulo} ${NOME_DA_CATEGORIA[g.tipo.categoria] ?? ''}`)}">
  ${imagem ? `<img src="${esc(imagem)}" alt="${esc(tituloDoProduto(g.dados.itens[0]!.titulo, 80))}" width="88" height="88" loading="lazy" referrerpolicy="no-referrer">` : ''}
  <div>
    <h3><a href="${g.arquivo}">${esc(g.titulo)}</a></h3>
    <p class="data">${esc(NOME_DA_CATEGORIA[g.tipo.categoria] ?? g.tipo.categoria)} · ${g.dados.itens.length} produtos · atualizado em ${esc(dataBr(diaDe(new Date(g.atualizadoEm))))}</p>
  </div>
</li>`;
}

function paginaDosGuias(site: Site): string {
  const b = site.config.blog;
  const categorias = [...new Set(site.guias.map((g) => g.tipo.categoria))];
  const blocos = categorias.map((c) => `<section><h2 class="secao">${esc(NOME_DA_CATEGORIA[c] ?? c)}</h2>\n  <ul class="posts">\n${site.guias.filter((g) => g.tipo.categoria === c).map(cartaoDeGuia).join('\n')}\n  </ul></section>`);
  const corpo = `  <h1>Guias de compra</h1>
  <p class="intro">Comparativos dos melhores produtos de cada tipo, ordenados pela nota de quem comprou e pelo volume de vendas, com os preços atualizados automaticamente.</p>
  <div class="painel" data-filtro="lista-guias" hidden>
    <h2>O que você quer comprar?</h2>
    <input type="search" placeholder="Ex.: air fryer, fone, tênis" aria-label="Buscar nos guias" autocomplete="off">
    <div class="chips"><button type="button" data-c="">Todos</button>${categorias.map((c) => `<button type="button" data-c="${esc(c)}">${esc(NICHOS[c]?.emoji ?? '🛒')} ${esc(NOME_DA_CATEGORIA[c] ?? c)}</button>`).join('')}</div>
    <p class="data" role="status"></p>
  </div>
  <div id="lista-guias">${blocos.join('\n  ')}</div>`;
  return moldura(site, { arquivo: 'guias.html', titulo: 'Guias de compra: os melhores produtos comparados', tituloSeo: 'Guias de compra: melhores produtos comparados', descricao: `${site.guias.length} guias de compra do ${b.nome}: os melhores produtos de cada tipo comparados por nota, vendas e preço, com o que olhar antes de comprar.`, corpo, trilha: [['Guias']], largo: true });
}

function secaoDeGuiasDaHome(site: Site): string {
  const guiasDaHome = site.guias.filter((g, i) => site.guias.findIndex((x) => x.tipo.categoria === g.tipo.categoria) === i).slice(0, GUIAS_NA_HOME);
  if (guiasDaHome.length === 0) return '';
  return `<h2 class="secao">Guias de compra</h2>\n  <p class="apoio-da-secao">Na dúvida entre dois produtos? Aqui eles já estão comparados.</p>\n  <ul class="posts trilho">\n${guiasDaHome.map(cartaoDeGuia).join('\n')}\n  </ul>\n  <p><a href="guias.html">Ver todos os guias</a></p>\n  `;
}

function cartaoDeGrupo(o: OpcaoDeGrupo): string {
  const link = (l: OpcaoDeGrupo['links'][number], i: number) => `<a class="botao${i ? ' claro' : ''}" data-t="${l.tipo}" href="${esc(l.link)}" target="_blank" rel="nofollow noopener" aria-label="${esc(`${l.rotulo}: ${o.nome}`)}">${esc(l.rotulo)}</a>`;
  return `<li class="grupo" data-n="${esc(o.nicho)}">
    <span class="grupo-emoji" aria-hidden="true">${esc(o.emoji)}</span>
    <h3>${esc(o.nome)}</h3>
    <p>${esc(o.frase)}</p>
    <div class="grupo-acoes">${o.links.map(link).join('')}</div>
  </li>`;
}

/** Quantos produtos cabem em cada parte da página inicial. Ela é simples de propósito: o resto fica a um toque. */
const OFERTAS_NA_HOME = 12;
const BARATOS_NA_HOME = 4;
/** Quantas quedas de preço se revezam no cartão da abertura. */
const QUEDAS_NA_ABERTURA = 5;
const GUIAS_NA_HOME = 4;

/** As ofertas de hoje da página inicial: uma de cada assunto por vez, sem o mesmo tipo de produto duas vezes. */
function ofertasDaHome(site: Site): OfertaAvaliada[] {
  const temas = site.posts.filter((p) => p.dia === site.hoje && p.tema !== TEMA_GERAL).sort((x, y) => Number(x.tema === 'geral') - Number(y.tema === 'geral'));
  const fonte = temas.length ? temas : site.posts.filter((p) => p.dia === site.hoje);
  const filas = fonte.map((p) => p.dados.itens);
  const maior = Math.max(0, ...filas.map((f) => f.length));
  const intercaladas = Array.from({ length: maior }, (_, i) => filas.map((f) => f[i])).flat().filter((o): o is ItemDoPost => Boolean(o));
  return semRepetidos(intercaladas).slice(0, OFERTAS_NA_HOME);
}

function cartaoDaHome(o: OfertaAvaliada): string {
  const imagem = urlSegura(o.imagem);
  const loja = NOME_DA_LOJA[o.loja] ?? o.loja;
  const nome = tituloDoProduto(o.titulo, 60);
  const dados = [o.nota && o.nota > 0 ? `<span class="nota-do-cartao">★ ${o.nota.toFixed(1).replace('.', ',')}</span>` : '', o.vendas && o.vendas > 0 ? `${formatarVendas(o.vendas)} vendidos` : ''].filter(Boolean).join(' · ');
  return `<li class="resumo" data-c="${esc(o.categoria)}">
  ${o.desconto && o.desconto > 0 ? `<span class="queda">-${Math.round(o.desconto)}%</span>` : ''}
  ${imagem ? `<img src="${esc(imagem)}" alt="${esc(nome)}" width="150" height="150" loading="lazy" referrerpolicy="no-referrer">` : ''}
  <div>
    <h3>${esc(nome)}</h3>
    ${dados ? `<p class="data">${dados}</p>` : ''}
    <p class="preco-atual">${formatarPreco(o.preco)}</p>
    <a class="botao" href="${esc(o.link)}" target="_blank" rel="sponsored nofollow noopener" aria-label="${esc(`Ver na loja ${loja}: ${nome}`)}">Ver ${o.loja === 'mercadolivre' ? 'no' : 'na'} ${esc(loja)}</a>
  </div>
</li>`;
}

/** Poucos produtos abaixo do preço normal, um por assunto, sem repetir o que já está nas ofertas de hoje. */
function quedasDaHome(site: Site, jaMostradas: OfertaAvaliada[]): PaginaDePreco[] {
  const baratos = precosSemRepetir(site.precos.filter((p) => p.vistoEm >= diaMenos(site.agora, 2) && vaiParaABusca(p, site.hoje) && respostaDoPreco(p, site.hoje)?.tom === 'bom'))
    .filter((p) => !jaMostradas.some((o) => idDe(o) === idDe(p.oferta) || mesmoTipoDeProduto(o.titulo, p.oferta.titulo, o.categoria)))
    .sort((x, y) => x.analise!.variacao - y.analise!.variacao);
  const umPorAssunto = baratos.filter((p, i) => baratos.findIndex((q) => q.tipo.categoria === p.tipo.categoria) === i);
  const lista = [...umPorAssunto, ...baratos.filter((p) => !umPorAssunto.includes(p))].slice(0, BARATOS_NA_HOME + QUEDAS_NA_ABERTURA);
  // As quedas fortes vêm primeiro, porque são elas que vão para a abertura.
  const forte = (p: PaginaDePreco) => p.analise!.variacao <= -0.15;
  return [...lista.filter(forte), ...lista.filter((p) => !forte(p))];
}

/** A mesma queda ficava dias na abertura: a cada meia hora (uma rodada do robô) a fila começa num produto diferente. */
export function naVez<T>(lista: T[], agora: Date): T[] {
  const vez = lista.length ? Math.floor(agora.getTime() / 18e5) % lista.length : 0;
  return [...lista.slice(vez), ...lista.slice(0, vez)];
}

/** As quedas da abertura se revezam na tela. Sem JavaScript, ou para quem pediu menos movimento, fica a primeira. */
function rodizioDeQuedas(quedas: PaginaDePreco[]): string {
  if (quedas.length < 2) return quedaEmDestaque(quedas[0]!);
  const cartoes = quedas.map((q, i) => (i ? quedaEmDestaque(q).replace('class="destaque"', 'class="destaque" hidden').replace('fetchpriority="high"', 'loading="lazy"') : quedaEmDestaque(q)));
  return `<div class="rodizio">${cartoes.join('\n')}</div>
      <script>(function(){var r=document.querySelector('.rodizio'),c=r.children,i=0,p=false;if(matchMedia('(prefers-reduced-motion: reduce)').matches)return;['mouseenter','focusin'].forEach(function(e){r.addEventListener(e,function(){p=true})});['mouseleave','focusout'].forEach(function(e){r.addEventListener(e,function(){p=false})});setInterval(function(){if(p||document.hidden)return;c[i].hidden=true;i=(i+1)%c.length;c[i].hidden=false},6000)})()</script>`;
}

/** A maior queda do dia, na abertura: o preço normal e o de hoje em duas barras que crescem quando a página abre. */
function quedaEmDestaque(p: PaginaDePreco): string {
  const imagem = urlSegura(p.oferta.imagem);
  const { normal, variacao } = p.analise!;
  return `<a class="destaque" href="${p.arquivo}">
      <span class="queda">${Math.round(Math.abs(variacao) * 100)}% abaixo do normal</span>
      ${imagem ? `<img src="${esc(imagem)}" alt="${esc(p.nome)}" width="220" height="220" fetchpriority="high" referrerpolicy="no-referrer">` : ''}
      <span class="destaque-nome">${esc(p.nome)}</span>
      <span class="barras"><span>Normal <b>${formatarPreco(normal)}</b><i></i></span><span class="hoje">Hoje <b>${formatarPreco(p.oferta.preco)}</b><i style="width:${Math.max(12, Math.round((p.oferta.preco / normal) * 100))}%"></i></span></span>
      <span class="destaque-ir">Ver o histórico de preço</span>
    </a>`;
}

function baratosDaHome(lista: PaginaDePreco[]): string {
  if (lista.length < BARATOS_NA_HOME) return '';
  const item = (p: PaginaDePreco) => {
    const imagem = urlSegura(p.oferta.imagem);
    return `<li class="resumo" data-c="${esc(p.tipo.categoria)}" data-t="${esc(p.nome)}">
  ${imagem ? `<img src="${esc(imagem)}" alt="${esc(p.nome)}" width="150" height="150" loading="lazy" referrerpolicy="no-referrer">` : ''}
  <div>
    <p class="selo-preco bom">${Math.round(Math.abs(p.analise!.variacao) * 100)}% abaixo do normal</p>
    <h3><a href="${p.arquivo}">${esc(p.nome)}</a></h3>
    <p class="preco-atual">${formatarPreco(p.oferta.preco)}</p>
    <p class="data">Normal ${formatarPreco(p.analise!.normal)}</p>
  </div>
</li>`;
  };
  return `<h2 class="secao">Mais barato que o normal</h2>
  <p class="apoio-da-secao">Comparado com os preços que o nosso robô anotou.</p>
  <ul class="posts vitrine">${lista.map(item).join('\n')}</ul>
  <p><a href="precos.html">Ver o histórico de todos os produtos</a></p>
  `;
}

/** Na página inicial, logo abaixo do destaque: a pessoa escolhe o assunto e entra direto no grupo dele. */
function secaoDeGruposDaHome(site: Site): string {
  const opcoes = opcoesDeGrupo(site.config);
  if (!opcoes.length) return '';
  // Fechada, ocupa uma linha só; abre quando a pessoa toca.
  return `<details class="grupos">
    <summary><span class="grupos-titulo"><strong>Escolha o seu grupo</strong><span>${opcoes.map((o) => esc(o.nicho === 'geral' ? 'Todas' : o.nome)).join(' · ')}</span></span></summary>
    <p class="grupos-intro">Receba só o que interessa a você, de graça. <a href="grupos.html">Grupo ou canal: qual a diferença?</a></p>
    <ul class="grupos-lista">${opcoes.map(cartaoDeGrupo).join('\n')}</ul>
  </details>`;
}

/** Escolha em dois toques: o assunto e onde receber. Sem JavaScript, a página mostra todos os cartões. */
const SCRIPT_DOS_GRUPOS = `(function(){
var caixa=document.getElementById('escolha'),lista=document.getElementById('lista-grupos'),info=document.getElementById('info-grupos');if(!caixa||!lista)return;
var cartoes=[].slice.call(lista.children),nicho='',tipo='';
var pedido=new URLSearchParams(location.search).get('assunto')||'';
if(cartoes.some(function(c){return c.dataset.n===pedido}))nicho=pedido;
function marcar(){[].forEach.call(caixa.querySelectorAll('button'),function(b){b.setAttribute('aria-pressed',String('n' in b.dataset?b.dataset.n===nicho:b.dataset.t===tipo))})}
function mostrar(){
  var doAssunto=cartoes.filter(function(c){return !nicho||c.dataset.n===nicho});
  var tem=function(c){return !tipo||c.querySelector('a[data-t="'+tipo+'"]')};
  var certos=doAssunto.filter(tem),faltou=!certos.length;if(faltou)certos=doAssunto;
  cartoes.forEach(function(c){
    c.hidden=certos.indexOf(c)<0;var primeiro=true;
    [].forEach.call(c.querySelectorAll('a[data-t]'),function(a){a.hidden=!!tipo&&!faltou&&a.dataset.t!==tipo;if(!a.hidden){a.classList.toggle('claro',!primeiro);primeiro=false}});
  });
  info.textContent=faltou?'Esse assunto ainda não tem essa opção. Veja onde ele já está:':certos.length===1?'1 opção para você:':certos.length+' opções para você:';
  marcar();
}
caixa.addEventListener('click',function(e){var b=e.target.closest('button');if(!b)return;if('n' in b.dataset)nicho=b.dataset.n;else tipo=b.dataset.t;mostrar()});
caixa.hidden=false;mostrar();
})();`;

function paginaDosGrupos(site: Site): string {
  const b = site.config.blog;
  const opcoes = opcoesDeGrupo(site.config);
  const nomes = opcoes.filter((o) => o.nicho !== 'geral').map((o) => o.nome);
  const tipos = (Object.entries({ grupo: 'Grupo do WhatsApp', canal: 'Canal do WhatsApp', telegram: 'Telegram' }) as Array<[OpcaoDeGrupo['links'][number]['tipo'], string]>).filter(([t]) => opcoes.some((o) => o.links.some((l) => l.tipo === t)));
  const corpo = `  <h1>Grupos de ofertas: escolha o seu assunto</h1>
  <p class="intro">Diga o que você gosta de comprar e onde quer receber. É grátis, e dá para participar de mais de um.</p>
  <div class="painel escolha-grupo" id="escolha" hidden>
    <h2 id="passo-assunto"><span aria-hidden="true">1</span> Qual assunto?</h2>
    <div class="chips" role="group" aria-labelledby="passo-assunto"><button type="button" data-n="">Ver tudo</button>${opcoes.map((o) => `<button type="button" data-n="${esc(o.nicho)}">${esc(o.emoji)} ${esc(o.nicho === 'geral' ? 'De tudo um pouco' : o.nome)}</button>`).join('')}</div>
    <h2 id="passo-onde"><span aria-hidden="true">2</span> Onde quer receber?</h2>
    <div class="chips" role="group" aria-labelledby="passo-onde"><button type="button" data-t="">Tanto faz</button>${tipos.map(([t, nome]) => `<button type="button" data-t="${t}">${nome}</button>`).join('')}</div>
    <p class="data" id="info-grupos" role="status"></p>
  </div>
  <ul class="grupos-lista" id="lista-grupos">${opcoes.map(cartaoDeGrupo).join('\n')}</ul>
  <aside class="saiu-hoje"><div><strong>Perdeu alguma oferta hoje?</strong><span>Veja tudo o que já saiu hoje, com busca.</span></div><a class="botao" href="bio.html">Ver as ofertas de hoje</a></aside>
  <h2 class="secao">Grupo ou canal?</h2>
  <p><strong>Grupo do WhatsApp:</strong> as ofertas chegam como uma conversa. Os outros participantes podem ver o seu número.</p>
  <p><strong>Canal do WhatsApp ou do Telegram:</strong> você só acompanha as ofertas, e os outros seguidores não veem o seu número.</p>
  <p>Ao tocar no botão, o aplicativo abre com o convite. Se aparecer “Pedir para entrar”, envie o pedido e aguarde a aprovação. Você pode sair quando quiser.</p>
  <script>${SCRIPT_DOS_GRUPOS}</script>`;
  return moldura(site, { arquivo: 'grupos.html', titulo: 'Grupos de ofertas: escolha o seu assunto', tituloSeo: 'Grupos de ofertas no WhatsApp por assunto', descricao: `Entre grátis nos grupos e canais de ofertas do ${b.nome}${nomes.length ? `: ${nomes.join(', ')} e ofertas gerais` : ''}. Escolha o assunto e receba os achados do dia.`, corpo, trilha: [['Grupos']] });
}

function heroDaHome(site: Site, titulo: string, texto: string, quedas: PaginaDePreco[] = []): string {
  const b = site.config.blog;
  const produtos = new Set(site.guias.flatMap((g) => g.dados.itens.map(idDe))).size;
  const numeros = [site.guias.length ? `<li><strong>${site.guias.length}</strong><span>guias de compra</span></li>` : '', produtos ? `<li><strong>${produtos}</strong><span>produtos comparados</span></li>` : '', `<li><strong>30 min</strong><span>para atualizar</span></li>`].join('');
  const acoes = [b.url ? '<a class="botao" href="bio.html">Ofertas de hoje</a>' : site.guias.length ? '<a class="botao" href="guias.html">Ver guias de compra</a>' : '', opcoesDeGrupo(site.config).length ? '<a class="botao claro" href="grupos.html">Entrar num grupo</a>' : ''].join('');
  const assuntos = menuDeAssuntos(site);
  const atalhos = assuntos ? `\n  <h2 class="secao">O que você procura?</h2>\n  ${assuntos}` : '';
  return `<section class="hero">
    <div class="hero-texto">
      <h1>${esc(titulo)}</h1>
      <p>${esc(texto)}</p>
      <form class="busca grande" action="busca.html" method="get" role="search"><input type="search" name="q" placeholder="O que você quer comprar?" aria-label="Buscar ofertas" autocomplete="off"><button type="submit">Buscar</button></form>
      <div class="hero-acoes">${acoes}</div>
    </div>
    <div class="hero-painel">
      ${quedas.length ? rodizioDeQuedas(quedas) : `<ul class="hero-numeros">${numeros}</ul>`}
      <p class="vivo"><span class="ponto" aria-hidden="true"></span>Preços atualizados a cada 30 minutos</p>
    </div>
  </section>
  <p class="confianca">Ranking feito com dados reais de nota e vendas. <a href="sobre.html">Veja como escolhemos</a>.</p>${atalhos}`;
}

/** Começo do dia, antes de o robô achar ofertas suficientes: nada de mostrar as de ontem no lugar. */
const SEM_OFERTA_HOJE = '<p class="intro">As ofertas de hoje estão chegando. O robô procura a cada meia hora: volte daqui a pouco.</p>';

function paginaInicial(site: Site): string {
  const b = site.config.blog;
  if (site.posts.length === 0) {
    const guias = secaoDeGuiasDaHome(site);
    const intro = guias ? 'Comparativos dos melhores produtos de cada tipo, com nota, vendas e preço. As ofertas do dia chegam em breve.' : 'Os primeiros posts chegam em breve. O robô publica aqui as melhores ofertas de cada dia.';
    return moldura(site, { arquivo: 'index.html', titulo: 'guias de compra e ofertas do dia', descricao: `${b.nome}: guias de compra com os melhores produtos comparados por nota e vendas, e as ofertas do dia com histórico de preço.`, corpo: `  ${heroDaHome(site, b.nome, intro)}\n  ${secaoDeGruposDaHome(site)}\n  ${guias}`, largo: true });
  }
  const recentes = site.posts.filter((p) => p.dia === site.hoje);
  const ofertas = ofertasDaHome(site);
  const quedas = quedasDaHome(site, ofertas);
  // Com poucas quedas, a lista "Mais barato que o normal" tem preferência, e a abertura fica com o que sobrar (pelo menos uma).
  const naAbertura = Math.max(1, quedas.length - BARATOS_NA_HOME);
  // Cada assunto e cada produto aparece uma vez só: busca, assuntos, ofertas de hoje, quedas de preço, grupo e guias.
  const corpo = `  ${heroDaHome(site, 'Tá barato de verdade?', 'Ofertas do dia, histórico de preço e guias de compra para você conferir antes de comprar.', naVez(quedas.slice(0, naAbertura), site.agora))}
  <h2 class="secao">Ofertas de hoje</h2>
  ${ofertas.length ? `<ul class="posts vitrine">\n${ofertas.map(cartaoDaHome).join('\n')}\n</ul>\n  <p><a href="${b.url ? 'bio.html' : `categoria-${TEMA_GERAL}.html`}">Ver todas as ofertas de hoje</a></p>` : SEM_OFERTA_HOJE}
  ${baratosDaHome(quedas.slice(naAbertura))}${secaoDeGruposDaHome(site)}
  ${secaoDeGuiasDaHome(site)}`;
  return moldura(site, { arquivo: 'index.html', titulo: 'guias de compra e ofertas do dia', descricao: `${b.nome}: guias de compra com os melhores produtos comparados por nota e vendas, e as ofertas do dia com histórico de preço.`, corpo, imagem: urlSegura(recentes[0]?.dados.itens[0]?.imagem), largo: true });
}

/** Achados da Amazon escolhidos à mão. Sem preço: o contrato de Associados só permite preço pela API oficial. */
function paginaDaAmazon(site: Site): string {
  const b = site.config.blog;
  const cartoes = site.amazon
    .map((a) => {
      const link = linkDoAchado(a, site.config.amazon.tag);
      return `  <article class="achado">
    ${a.imagem ? `<img src="${esc(a.imagem)}" alt="${esc(a.titulo)}" width="320" height="320" loading="lazy" decoding="async" referrerpolicy="no-referrer">` : ''}
    <div class="achado-texto">
      <h2>${esc(a.titulo)}</h2>
      ${a.subtitulo ? `<p class="achado-sub">${esc(a.subtitulo)}</p>` : ''}
      <p>${esc(a.descricao)}</p>
      <a class="botao" href="${esc(link)}" target="_blank" rel="sponsored nofollow noopener">Ver na Amazon</a>
      <p class="achado-nota">Confira o preço atual no anúncio da Amazon.</p>
    </div>
  </article>`;
    })
    .join('\n');
  const corpo = `  <h1>Achadinhos da Amazon</h1>
  <p class="intro">Produtos que separamos na Amazon. Aqui não mostramos preço: ele muda toda hora, então vale conferir direto no anúncio antes de comprar.</p>
${cartoes}
  <p class="confianca">Como ${esc(b.nome)} participa do Programa de Associados da Amazon, podemos receber comissão pelas compras feitas pelos links desta página, sem custo extra para você. <a href="privacidade.html">Saiba mais</a>.</p>`;
  return moldura(site, { arquivo: 'amazon.html', titulo: 'Achadinhos da Amazon', descricao: `Produtos selecionados na Amazon pelo ${b.nome}, com explicação do que cada um oferece e link direto para conferir o preço no anúncio.`, corpo, trilha: [['Amazon']] });
}

function paginaSobre(site: Site): string {
  const b = site.config.blog;
  const telegram = b.telegramLink && urlSegura(b.telegramLink) ? `<p>Dúvidas, sugestões ou algum erro? Fale com a gente pelo <a href="${esc(b.telegramLink)}" target="_blank" rel="noopener">canal do Telegram</a>.</p>` : '';
  const corpo = `  <article class="texto">
  <h1>Como escolhemos os produtos</h1>
  <p class="intro">${esc(b.nome)} é um site de comparativos e ofertas mantido por um sistema automático. Aqui está, sem rodeios, como cada lista é montada.</p>
  <nav class="indice" aria-label="Nesta página"><a href="#origem">De onde vêm os produtos</a><a href="#ranking">Como montamos o ranking</a><a href="#selos">Os selos</a><a href="#limites">O que não fazemos</a><a href="#dinheiro">Como ganhamos dinheiro</a></nav>
  <section class="bloco" id="origem">
  <h2>De onde vêm os produtos</h2>
  <p>Todos os dias o sistema lê as ofertas publicadas nas lojas parceiras e guarda nome, preço, preço anterior, nota dos compradores e volume de vendas de cada produto. Os preços são os que o robô viu na data indicada em cada produto; eles podem mudar a qualquer momento.</p>
  </section>
  <section class="bloco" id="ranking">
  <h2>Como montamos o ranking</h2>
  <p>Só entram produtos com boa avaliação de quem comprou. A ordem usa a nota dos compradores, corrigida pelo volume de vendas (uma nota 5,0 com poucas vendas vale menos que uma 4,8 com milhares), e o próprio volume de vendas. Desconto e frete grátis não entram na ordem, porque mudam toda hora e não dizem se o produto é bom. Por isso um produto muito barato, mas mal avaliado, não aparece no topo.</p>
  <p>As listas têm 3, 5 ou 10 produtos, conforme quantos bons encontramos. Para a recomendação ser confiável, um produto só perde o lugar quando outro o supera por uma margem clara, ou quando deixa de aparecer nas lojas por semanas. Os preços são atualizados a cada rodada do robô.</p>
  </section>
  <section class="bloco" id="selos">
  <h2>O que significam os selos</h2>
  <ul>
    <li><strong>Melhor custo-benefício:</strong> a melhor pontuação (nota e vendas) em relação ao preço, comparado com o preço típico da lista. Não é necessariamente o primeiro colocado nem o mais barato.</li>
    <li><strong>Mais vendido:</strong> o produto com maior volume de vendas informado pela loja.</li>
    <li><strong>Melhor avaliado:</strong> a maior nota entre os compradores.</li>
    <li><strong>Mais barato da lista:</strong> o menor preço entre os comparados, que não é necessariamente o melhor produto.</li>
  </ul>
  </section>
  <section class="bloco destaque-bloco" id="limites">
  <h2>O que não fazemos</h2>
  <p>Não recebemos os aparelhos para teste: as comparações usam os dados públicos das lojas, não testes próprios. Alguns textos são escritos por inteligência artificial a partir do nome e dos dados de cada produto, e o sistema é instruído a não inventar especificações. Mesmo assim, confira as características na página da loja antes de comprar.</p>
  </section>
  <section class="bloco" id="dinheiro">
  <h2>Como ganhamos dinheiro</h2>
  <p>Os links para as lojas são links de afiliado: se você comprar depois de clicar, podemos receber uma pequena comissão da loja, sem nenhum custo extra para você. Isso não muda a posição dos produtos nas listas. Veja mais em <a href="privacidade.html">Privacidade e afiliados</a>.</p>
  ${telegram}
  </section>
  </article>`;
  return moldura(site, { arquivo: 'sobre.html', titulo: 'Como escolhemos os produtos', descricao: `Como o ${b.nome} escolhe e ordena os produtos: critérios do ranking, significado dos selos, origem dos dados e como o site ganha dinheiro.`, corpo, trilha: [['Como escolhemos']] });
}

function paginaPrivacidade(site: Site): string {
  const b = site.config.blog;
  const corpo = `  <article class="texto">
  <h1>Privacidade e afiliados</h1>
  <p class="intro">Resumo claro do que acontece com os seus dados e dos links deste site.</p>
  <nav class="indice" aria-label="Nesta página"><a href="#afiliados">Links de afiliado</a><a href="#dados">Dados pessoais</a><a href="#instagram">Instagram</a><a href="#exclusao">Exclusão de dados</a><a href="#imagens">Imagens e preços</a><a href="#ia">Inteligência artificial</a><a href="#contato">Contato</a></nav>
  <section class="bloco" id="afiliados">
  <h2>Links de afiliado</h2>
  <p>${esc(b.nome)} participa de programas de afiliados de lojas online. Quando você clica em um botão ou link de produto e compra, a loja pode nos pagar uma comissão. O preço para você é o mesmo. Esses links são marcados como patrocinados (<code>rel="sponsored"</code>).</p>
  </section>
  <section class="bloco" id="dados">
  <h2>Dados pessoais</h2>
  <p>Este site não tem cadastro, comentários nem formulários, e não coleta nome, e-mail ou telefone. Ele não usa cookies de publicidade.${b.contador ? ' Para saber quantas visitas recebemos, contamos as páginas abertas e os toques nos botões de loja e de grupo com o <a href="https://www.goatcounter.com/help/privacy" target="_blank" rel="noopener">GoatCounter</a>, sem cookies. Ele recebe a página, o site de onde você veio, o tipo de aparelho e navegador, o tamanho da tela e o país aproximado, e informa que não grava o seu endereço IP.' : ' Também não usa ferramentas de rastreamento.'} Ao abrir um link de loja, você passa a seguir as regras de privacidade dessa loja.</p>
  </section>
  <section class="bloco" id="instagram">
  <h2>Instagram: comentários e mensagens</h2>
  <p>No Instagram do ${esc(b.nome)}, quando alguém comenta um post pedindo o link de um produto (por exemplo, "QUERO" ou o número do produto), nosso sistema lê esse comentário e responde com uma mensagem privada (direct) contendo o link do produto e o aviso de que é link de afiliado. Para isso usamos a API oficial do Instagram, com as permissões de comentários e de mensagens, e somente na conta do ${esc(b.nome)}.</p>
  <p>O que lemos: o texto do comentário, o identificador do comentário e o nome de usuário público de quem comentou. O que guardamos: apenas o identificador do comentário, para não responder duas vezes, por até 30 dias. Não guardamos o texto das mensagens, não criamos perfis de pessoas, não vendemos nem compartilhamos esses dados com terceiros e não os usamos para publicidade.</p>
  </section>
  <section class="bloco" id="exclusao">
  <h2>Exclusão de dados</h2>
  <p>Para pedir que apaguemos qualquer dado seu ligado ao nosso Instagram, envie uma mensagem direta para o perfil ${b.instagramLink && urlSegura(b.instagramLink) ? `<a href="${esc(b.instagramLink)}" target="_blank" rel="noopener me">do ${esc(b.nome)} no Instagram</a>` : `do ${esc(b.nome)} no Instagram`} com o texto "apagar meus dados", ou escreva pelo canal de contato abaixo. Atendemos em até 7 dias. Como guardamos só o identificador do comentário e por no máximo 30 dias, os dados também deixam de existir sozinhos.</p>
  </section>
  <section class="bloco" id="imagens">
  <h2>Imagens e preços</h2>
  <p>As imagens e os preços pertencem às lojas e são exibidos para facilitar a comparação. O preço correto é sempre o que aparece na página da loja no momento da compra.</p>
  </section>
  <section class="bloco" id="ia">
  <h2>Inteligência artificial</h2>
  <p>Parte dos textos é escrita por inteligência artificial a partir dos dados públicos de cada produto. Eles não substituem a descrição oficial da loja.</p>
  </section>
  <section class="bloco" id="contato">
  <h2>Contato</h2>
  ${b.telegramLink && urlSegura(b.telegramLink) ? `<p>Pelo <a href="${esc(b.telegramLink)}" target="_blank" rel="noopener">canal do Telegram</a>.</p>` : '<p>Pelo canal do Telegram do site.</p>'}
  </section>
  </article>`;
  return moldura(site, { arquivo: 'privacidade.html', titulo: 'Privacidade e afiliados', descricao: `Como o ${b.nome} usa links de afiliado, imagens e preços das lojas, e o que acontece com os seus dados: sem cadastro e sem cookies de publicidade.`, corpo, trilha: [['Privacidade e afiliados']] });
}

/** Página 404 com saída clara: voltar ao início, ver os guias ou escolher uma categoria. */
/** Entradas do buscador: cada produto dos posts e guias (título, página onde está e endereço), sem repetir o mesmo título (o mesmo produto aparece em vários posts: vale o primeiro, que é o guia ou o post mais novo). */
export function indiceDeBusca(posts: Post[], guias: Guia[]): Array<{ t: string; p: string; u: string }> {
  const vistos = new Set<string>();
  const saida: Array<{ t: string; p: string; u: string }> = [];
  const add = (t: string, p: string, u: string) => {
    const chave = t.toLowerCase().replace(/\s+/g, ' ').trim();
    if (!t || vistos.has(chave)) return;
    vistos.add(chave);
    saida.push({ t, p, u });
  };
  for (const g of guias) {
    add(g.titulo, 'Guia de compra', g.arquivo);
    for (const o of g.dados.itens) add(o.titulo, g.titulo, g.arquivo);
  }
  for (const post of posts) for (const o of post.dados.itens) add(o.titulo, post.titulo, post.arquivo);
  return saida;
}

const SCRIPT_DA_BUSCA = `(function(){
  var campo=document.getElementById('q'),lista=document.getElementById('resultado-busca'),resumo=document.getElementById('resumo-busca'),dados=null,numeros={};
  function norm(t){return String(t).toLowerCase().normalize('NFD').replace(/[\\u0300-\\u036f]/g,'');}
  function mostrar(){
    var termos=norm(campo.value).split(/\\s+/).filter(Boolean);
    lista.textContent='';
    if(!dados){resumo.textContent='Carregando…';return;}
    if(!termos.length){resumo.textContent='Digite o que você procura.';return;}
    var so=/^\s*(?:oferta\s*)?(?:n[ºo.]*\s*)?([0-9]{3,7})\s*$/i.exec(campo.value);
    if(so&&numeros[so[1]]){
      var o=numeros[so[1]],li0=document.createElement('li'),a0=document.createElement('a'),p0=document.createElement('span');
      a0.href=o[1];a0.target='_blank';a0.rel='sponsored nofollow noopener';a0.textContent='Oferta nº '+so[1]+' · '+o[0];p0.className='suave';p0.textContent=o[2]?' · ver oferta · '+o[2]:' · ver oferta';
      li0.appendChild(a0);li0.appendChild(p0);lista.appendChild(li0);resumo.textContent='Achei a oferta nº '+so[1]+'.';return;
    }
    var achados=dados.filter(function(x){var alvo=norm(x.t+' '+x.p);return termos.every(function(t){return alvo.indexOf(t)>=0;});});
    resumo.textContent=achados.length?achados.length+(achados.length>40?' resultados (mostrando 40)':achados.length===1?' resultado':' resultados'):'Nada encontrado. Tente outra palavra.';
    achados.slice(0,40).forEach(function(x){
      var li=document.createElement('li'),a=document.createElement('a'),p=document.createElement('span');
      a.href=x.u;a.textContent=x.t;p.className='suave';p.textContent=' · '+x.p;
      li.appendChild(a);li.appendChild(p);lista.appendChild(li);
    });
  }
  campo.value=new URLSearchParams(location.search).get('q')||'';
  fetch('busca.json').then(function(r){return r.json();}).then(function(d){dados=d;mostrar();}).catch(function(){resumo.textContent='Não consegui carregar a busca agora.';});
  campo.addEventListener('input',mostrar);
  mostrar();
  fetch('numeros.json').then(function(r){return r.ok?r.json():{};}).then(function(d){numeros=d;if(dados)mostrar();}).catch(function(){});
})();`;

function paginaDeBusca(site: Site): string {
  const corpo = `  <section class="busca-pagina">
  <h1>Buscar ofertas</h1>
  <form class="busca grande" action="busca.html" method="get" role="search"><input id="q" type="search" name="q" placeholder="Nº da oferta ou produto (ex.: 247, fone)" aria-label="Buscar ofertas" autocomplete="off"><button type="submit">Buscar</button></form>
  <p id="resumo-busca" class="suave" role="status"></p>
  <ul id="resultado-busca" class="lista-busca"></ul>
  </section>
  <script>${SCRIPT_DA_BUSCA}</script>`;
  return moldura(site, { arquivo: 'busca.html', titulo: 'Buscar ofertas e produtos', descricao: `Busque produtos nas ofertas do dia e nos guias de compra do ${site.config.blog.nome}: digite o nome e veja onde ele está.`, corpo });
}

function pagina404(site: Site): string {
  const categorias = site.temas.filter((t) => t !== TEMA_GERAL);
  const atalhos = categorias.length ? `\n  <nav class="chips" aria-label="Categorias">${categorias.map((t) => `<a href="categoria-${t}.html">${esc(nomeDoTema(t))}</a>`).join('')}</nav>` : '';
  const corpo = `  <section class="erro404">
  <p class="numero" aria-hidden="true">404</p>
  <h1>Página não encontrada</h1>
  <p>Este endereço não existe ou o post saiu do ar: as ofertas antigas são removidas depois de um tempo. Os guias de compra e as ofertas de hoje continuam aqui.</p>
  <div class="hero-acoes"><a class="botao" href="index.html">Ir para o início</a>${site.guias.length ? '<a class="botao claro" href="guias.html">Ver guias de compra</a>' : ''}</div>${atalhos}
  </section>`;
  return moldura(site, { arquivo: '404.html', titulo: 'Página não encontrada', descricao: `Esta página não existe mais. Veja os guias de compra e as ofertas de hoje do ${site.config.blog.nome}.`, corpo });
}

/** Quantos produtos cada parte do assunto mostra. */
const PRODUTOS_POR_PARTE = 8;

/** As ofertas de hoje do assunto em partes (roupa feminina, masculina, calçados...), com atalhos no começo. Parte sem produto hoje não aparece. */
/** Acende, na faixa presa no topo, a parte que está na tela. Sem JavaScript, os links seguem funcionando. */
const SCRIPT_DAS_PARTES = `(function(){
var faixa=document.querySelector('.partes');if(!faixa||!window.IntersectionObserver)return;
var links={};[].forEach.call(faixa.querySelectorAll('a'),function(a){links[a.getAttribute('href').slice(1)]=a});
var o=new IntersectionObserver(function(es){es.forEach(function(e){if(!e.isIntersecting)return;
  for(var k in links)links[k].removeAttribute('aria-current');
  var a=links[e.target.id];a.setAttribute('aria-current','true');
  faixa.scrollTo({left:a.offsetLeft-faixa.offsetLeft-16});
})},{rootMargin:'-120px 0px -65% 0px'});
for(var k in links){var alvo=document.getElementById(k);if(alvo)o.observe(alvo)}
})();`;

function ofertasEmPartes(nicho: string, ofertas: OfertaAvaliada[]): string {
  const doNicho = ofertas.filter((o) => o.categoria === nicho && (nicho !== 'moda' || !/infantil|juvenil/i.test(o.titulo)));
  const porParte = new Map<string, OfertaAvaliada[]>();
  for (const o of doNicho) {
    const chave = parteDoProduto(nicho, o.titulo);
    porParte.set(chave, [...(porParte.get(chave) ?? []), o]);
  }
  const partes = partesDoNicho(nicho).map((p) => ({ ...p, itens: semRepetidos((porParte.get(p.chave) ?? []).slice(0, PRODUTOS_POR_PARTE * 5)).slice(0, PRODUTOS_POR_PARTE) })).filter((p) => p.itens.length);
  if (!partes.length) return '';
  return `<p class="intro apoio">Ofertas de ${esc(nomeDoTema(nicho))} de hoje, separadas por tipo. Toque para ir direto:</p>
  <nav class="chips partes" aria-label="Partes do assunto">${partes.map((p) => `<a href="#parte-${p.chave}">${esc(p.nome)}</a>`).join('')}</nav>
  ${partes.map((p) => `<h2 class="secao" id="parte-${p.chave}">${esc(p.nome)}</h2>\n  <ul class="posts vitrine">\n${p.itens.map(cartaoDaHome).join('\n')}\n</ul>`).join('\n  ')}
  <script>${SCRIPT_DAS_PARTES}</script>`;
}

function paginaDoTema(site: Site, tema: string): string {
  const b = site.config.blog;
  const doDia = site.posts.find((p) => p.tema === tema && p.dia === site.hoje);
  const nome = nomeDoTema(tema);
  const guias = tema === TEMA_GERAL ? [] : site.guias.filter((g) => g.tipo.categoria === tema);
  const tiposDosGuias = guias.slice(0, 3).map((g) => g.tipo.nome);
  const paragrafos = [
    tema === TEMA_GERAL
      ? `Todos os dias o ${esc(b.nome)} reúne as melhores ofertas de todas as categorias que o robô encontra nas lojas parceiras. Cada produto mostra o preço, a nota de quem comprou, o volume de vendas e, quando já temos dados suficientes, o histórico de preço, para você saber se o desconto é de verdade.`
      : `Aqui estão as melhores ofertas de ${esc(nome)} que o ${esc(b.nome)} encontra todos os dias nas lojas parceiras. Cada produto mostra o preço, a nota de quem comprou, o volume de vendas e, quando já temos dados suficientes, o histórico de preço, para você saber se o desconto é de verdade.`,
    guias.length
      ? 'Prefere comparar com calma? Os guias de compra desta página reúnem os produtos mais bem avaliados de cada tipo e explicam o que olhar antes de decidir.'
      : 'Prefere comparar com calma? Veja os guias de compra, que reúnem os produtos mais bem avaliados de cada tipo e explicam o que olhar antes de decidir.',
    'Os preços mudam o tempo todo: confira sempre o valor na loja antes de comprar. Para entender como montamos cada lista, leia <a href="sobre.html">Como escolhemos os produtos</a>.',
  ];
  const emPartes = ofertasEmPartes(tema, site.deHoje ?? []);
  // As ofertas de hoje logo no começo; grupo, guias e explicação vêm depois.
  const corpo = `  <h1>${esc(nome)}: ofertas do dia${guias.length ? ' e guias de compra' : ''}</h1>
  ${menuDeAssuntos(site, tema)}
  ${emPartes ? `${emPartes}${doDia ? `\n  <p><a href="${doDia.arquivo}">${esc(doDia.titulo)}</a></p>` : ''}` : `<h2 class="secao">${tema === TEMA_GERAL ? 'Ofertas de hoje' : `Ofertas de ${esc(nome)} de hoje`}</h2>
  ${doDia ? `<p class="data">Atualizado em ${esc(dataEHora(doDia.atualizadoEm))} · <a href="${doDia.arquivo}">${esc(doDia.titulo)}</a></p>\n  <ol class="lista">\n${doDia.dados.itens.map((o, i) => cartaoDoProduto(o, i + 1, historicoDe(site, o))).join('\n')}\n  </ol>` : SEM_OFERTA_HOJE}`}
  ${opcoesDeGrupo(site.config).filter((o) => o.nicho === tema).map((o) => `<ul class="grupos-lista um">${cartaoDeGrupo({ ...o, nome: `Receba ofertas de ${o.nome}` })}</ul>`).join('')}
  ${guias.length ? `<h2 class="secao">Guias de compra de ${esc(nome)}</h2>\n  <ul class="posts">\n${guias.map(cartaoDeGuia).join('\n')}\n  </ul>\n  ` : ''}
  ${paragrafos.map((p) => `<p class="intro apoio">${p}</p>`).join('\n  ')}`;
  const descricao = guias.length
    ? `Ofertas de ${nome} do dia e guias de compra de ${tiposDosGuias.join(', ')}: nota, vendas e histórico de preço, atualizados a cada 30 minutos.`
    : `Ofertas de ${nome} do dia, com nota de quem comprou, volume de vendas e histórico de preço. Atualizado todos os dias.`;
  return moldura(site, { arquivo: `categoria-${tema}.html`, titulo: `${nome}: ofertas de hoje`, tituloSeo: guias.length ? `${nome}: ofertas do dia e guias de compra` : `${nome}: ofertas do dia`, descricao, corpo, trilha: [[nome]], largo: true });
}

const ESTILO = `:root{color-scheme:light;--fundo:#F3F3F5;--cartao:#fff;--texto:#121214;--suave:#5A5A65;--borda:#E2E2E8;--borda-forte:#C6C6CF;--cor:#FFD60A;--cor-forte:#B80500;--cor-texto:#0E0E10;--cor-suave:#FFF4C2;--ok:#0B7A43;--ok-fundo:#E0F5E9;--aviso-fundo:#FFEFD2;--aviso:#855000;--estrela:#D48F00;--sombra:0 1px 2px rgba(18,18,20,.05);--sombra-forte:0 16px 36px rgba(18,18,20,.13);--raio:18px;--letreiro:italic 900 1rem/1 "Barlow Condensed","Arial Narrow",Impact,sans-serif}
/* O topo, o rodapé e a chamada final ficam no preto da marca. */
.topo,.rodape,.chamada{--fundo:#0E0E10;--cartao:#17171B;--texto:#fff;--suave:#B4B4BE;--borda:#2A2A31;--borda-forte:#44444D;--cor-forte:#FFD60A;--cor-suave:#2A2208;color:var(--texto)}
${estiloDaMarca()}
*{box-sizing:border-box}
html{scroll-behavior:smooth;scroll-padding-top:76px}
body{margin:0;background:var(--fundo);color:var(--texto);font:16px/1.65 Barlow,system-ui,-apple-system,"Segoe UI",Roboto,"Helvetica Neue",sans-serif;-webkit-font-smoothing:antialiased;text-rendering:optimizeLegibility}
a{color:var(--cor-forte)}
img{max-width:100%}
.pular{position:absolute;left:-999px;top:8px;background:var(--texto);color:var(--fundo);padding:8px 12px;border-radius:8px;z-index:20}
.pular:focus{left:8px}
.topo{position:sticky;top:0;z-index:10;background:var(--fundo)}
.busca{display:flex;margin-left:auto;gap:6px}.busca input{background:var(--fundo);color:var(--texto);border:1px solid var(--borda-forte);border-radius:999px;padding:8px 14px;font:inherit;font-size:.9rem;min-width:0;width:190px}.busca button{background:var(--cor);color:var(--cor-texto);border:0;border-radius:999px;padding:8px 14px;font:inherit;cursor:pointer}.busca.grande{margin:16px 0}.busca.grande input{flex:1;width:auto;font-size:1.05rem;padding:12px 18px}.lista-busca{list-style:none;padding:0;margin:0}.lista-busca li{padding:12px 0;border-bottom:1px solid var(--borda)}.lista-busca a{color:var(--texto);font-weight:600}.suave{color:var(--suave)}
.topo-miolo{max-width:1120px;margin:0 auto;padding:12px 20px;display:flex;align-items:center;gap:8px 22px;flex-wrap:wrap}
.marca{display:flex;align-items:center;gap:6px;font-size:1.7rem;color:var(--texto);text-decoration:none}
.logo{flex:none}
nav[aria-label="Seções"]{display:flex;gap:4px;overflow-x:auto;scrollbar-width:none;flex:1;min-width:0}
nav[aria-label="Seções"]::-webkit-scrollbar{display:none}
nav[aria-label="Seções"] a{white-space:nowrap;padding:7px 14px;border-radius:999px;color:var(--suave);text-decoration:none;font-size:.9rem;font-weight:600;transition:background .12s,color .12s}
nav[aria-label="Seções"] a:hover{background:var(--cor-suave);color:var(--cor-forte)}
nav[aria-label="Seções"] a[aria-current]{background:var(--cor);color:var(--cor-texto)}
main{max-width:880px;margin:0 auto;padding:28px 20px 12px}
main.largo{max-width:1120px}
.trilha{font-size:.84rem;color:var(--suave);margin:0 0 16px}
.trilha a{color:var(--suave)}
h1{font:italic 900 clamp(2.2rem,6vw,3.4rem)/.95 "Barlow Condensed","Arial Narrow",Impact,sans-serif;text-transform:uppercase;text-wrap:balance;margin:6px 0 14px}
h2{line-height:1.25}
.secao{display:flex;align-items:center;gap:14px;font:var(--letreiro);font-size:2.1rem;text-transform:uppercase;margin:56px 0 18px;scroll-margin-top:136px}
.secao::before{content:"";flex:none;width:14px;height:.8em;background:var(--cor);transform:skewX(-14deg)}
.data{color:var(--suave);margin:0 0 16px;font-size:.875rem}
.data a{color:var(--suave)}
.intro{margin:0 0 24px;font-size:1.08rem;color:var(--texto);max-width:68ch}
.antigo{background:var(--aviso-fundo);color:var(--aviso);border-radius:12px;padding:12px 16px;margin:0 0 18px}
.antigo a{color:inherit;font-weight:700}
.hero{position:relative;overflow:hidden;display:grid;grid-template-columns:1.15fr .85fr;gap:28px 48px;align-items:center;background:var(--cor);border-radius:28px;padding:clamp(20px,3.4vw,40px);margin:4px 0 16px;--suave:#4A3F00}
.hero::before{content:"";position:absolute;inset:-20% -10% -20% 58%;background:#0E0E10;transform:skewX(-14deg)}.hero>*{position:relative}
.hero .botao,.hero .busca button{background:#0E0E10;color:#fff;box-shadow:none}.hero .botao:hover{background:#2A2A31}.hero .botao.claro{background:transparent;color:#0E0E10;border:2px solid #0E0E10}.hero .busca input{background:#fff;border-color:#0E0E10}
.hero-texto h1{font-size:clamp(2.1rem,4.4vw,3.2rem);line-height:.95;max-width:none;margin:0 0 10px}
.hero-texto p{margin:0 0 24px;max-width:50ch;color:var(--suave);font-size:1.08rem}
.hero-acoes{display:flex;flex-wrap:wrap;gap:12px}
.hero-painel{display:grid;gap:14px}
.hero-numeros{list-style:none;margin:0;padding:0;display:grid;grid-template-columns:repeat(3,1fr);gap:10px}
.hero-numeros li{display:flex;flex-direction:column;align-items:center;text-align:center;background:#fff;border-radius:16px;padding:16px 8px}
.hero-numeros strong{font-size:clamp(1.3rem,5.4vw,1.75rem);line-height:1.05;letter-spacing:-.02em;white-space:nowrap}
.hero-numeros span{font-size:.76rem;color:var(--suave);margin-top:4px;line-height:1.25}
.vivo{display:flex;align-items:center;justify-content:center;gap:8px;margin:0;font-size:.85rem;color:#fff}
.destaque{position:relative;display:grid;gap:10px;background:#fff;color:var(--texto);border-radius:22px;padding:20px;text-decoration:none;box-shadow:0 20px 44px rgba(0,0,0,.35);transition:transform .2s}.destaque:hover{transform:translateY(-4px) rotate(-.6deg)}
.destaque[hidden]{display:none}.rodizio .destaque-nome{min-height:2.6em}.destaque img{display:block;width:100%;height:210px;object-fit:contain}.destaque-nome{font-weight:700;line-height:1.3}.destaque-ir{font-weight:700;color:var(--cor-forte);text-decoration:underline;text-underline-offset:4px}
.barras{display:grid;gap:8px;font-size:.9rem;color:#5A5A65}.barras>span{display:grid;grid-template-columns:1fr auto;gap:4px}.barras b{color:var(--texto)}.barras i{grid-column:1/-1;height:10px;border-radius:5px;background:#D4D4DB;transform-origin:left;animation:crescer .7s cubic-bezier(.2,.8,.2,1) both}.barras .hoje b{color:var(--ok);font-size:1.15rem}.barras .hoje i{background:var(--ok);animation-delay:.25s}
@keyframes crescer{from{transform:scaleX(0)}}
.queda{position:absolute;z-index:1;top:12px;left:12px;background:var(--ok);color:#fff;font-weight:800;font-size:.85rem;line-height:1;padding:7px 10px;border-radius:8px}
.ponto{width:9px;height:9px;border-radius:50%;background:#4cd694;box-shadow:0 0 0 0 rgba(76,214,148,.55);animation:pulso 2.4s infinite}
@keyframes pulso{70%{box-shadow:0 0 0 9px transparent}100%{box-shadow:0 0 0 0 transparent}}
.confianca{color:var(--suave);font-size:.875rem;margin:0 0 4px}
.chips{display:flex;flex-wrap:wrap;gap:8px;margin:16px 0 0}
.chips a{padding:8px 16px;border-radius:999px;border:1px solid var(--borda);background:var(--cartao);color:var(--texto);text-decoration:none;font-size:.9rem;font-weight:600;transition:border-color .12s,color .12s,transform .12s}
.chips a:hover{border-color:var(--cor);color:var(--cor-forte);transform:translateY(-1px)}
.grupos{margin:20px 0;border:1px solid var(--borda);border-radius:18px;background:linear-gradient(135deg,var(--cor-suave),var(--cartao) 70%)}
.grupos summary{display:flex;align-items:center;gap:12px;min-height:64px;padding:12px 18px;cursor:pointer;list-style:none}.grupos summary::-webkit-details-marker{display:none}
.grupos summary::after{content:"";flex:none;width:10px;height:10px;margin:-4px 4px 0 auto;border:solid var(--cor);border-width:0 3px 3px 0;transform:rotate(45deg);transition:transform .15s}
.grupos[open] summary::after{transform:rotate(-135deg);margin-top:6px}.grupos summary:focus-visible{outline:3px solid var(--texto);outline-offset:3px;border-radius:18px}
.grupos-titulo{display:flex;flex-direction:column;min-width:0}.grupos-titulo strong{font-size:1.1rem}.grupos-titulo span{color:var(--suave);font-size:.88rem}
.grupos>.grupos-intro,.grupos>.grupos-lista{margin-left:18px;margin-right:18px}.grupos>.grupos-lista{margin-bottom:18px}
.grupos-intro{margin:4px 0 16px;color:var(--suave)}
.grupos-lista{list-style:none;margin:0 0 8px;padding:0;display:grid;gap:14px;grid-template-columns:repeat(auto-fit,minmax(min(100%,220px),1fr))}
.grupo{display:flex;flex-direction:column;gap:8px;background:linear-gradient(160deg,var(--cor-suave),var(--cartao) 55%);border:1px solid var(--borda);border-radius:20px;padding:20px;transition:border-color .12s,transform .12s}
.grupo:hover{border-color:var(--cor);transform:translateY(-2px)}
.grupo-emoji{width:48px;height:48px;border-radius:14px;background:var(--fundo);border:1px solid var(--borda);display:grid;place-items:center;font-size:1.5rem}
.grupo h3{margin:4px 0 0;font-size:1.15rem;line-height:1.2}.grupo p{margin:0;color:var(--suave);font-size:.92rem;line-height:1.45}
.grupo-acoes{display:flex;flex-wrap:wrap;gap:8px;margin-top:auto;padding-top:8px}.grupo-acoes .botao{flex:1 1 auto;min-height:44px;padding:0 14px;font-size:.92rem;white-space:nowrap}
.grupo[hidden],.grupo-acoes .botao[hidden]{display:none}
.escolha-grupo{margin:24px 0 16px;padding:20px;border:1px solid var(--borda);border-radius:20px;background:var(--cartao)}.escolha-grupo[hidden]{display:none}
.escolha-grupo h2{display:flex;align-items:center;gap:10px;margin:0;font-size:1.1rem}.escolha-grupo h2 span{display:grid;place-items:center;width:28px;height:28px;border-radius:50%;background:var(--cor);color:var(--cor-texto);font-size:.95rem}
.escolha-grupo .chips{margin:12px 0 24px}.escolha-grupo .data{margin:0;color:var(--suave)}
.saiu-hoje{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:16px;margin:24px 0;padding:20px;border:1px solid var(--cor);border-radius:20px;background:var(--cor-suave)}
.saiu-hoje div{display:flex;flex-direction:column;gap:4px;flex:1 1 220px}.saiu-hoje strong{font-size:1.15rem}.saiu-hoje span{color:var(--suave);font-size:.92rem}
.grupos-lista.um{grid-template-columns:minmax(0,420px);margin:20px 0}
.lista,.posts{list-style:none;margin:0;padding:0;display:grid;gap:16px}
.posts{grid-template-columns:repeat(auto-fill,minmax(min(100%,255px),1fr))}
.cartao{position:relative;display:grid;grid-template-columns:168px 1fr;gap:24px;background:var(--cartao);border:1px solid var(--borda);border-radius:var(--raio);padding:22px;box-shadow:var(--sombra);transition:box-shadow .15s,border-color .15s}
.cartao:hover{box-shadow:var(--sombra-forte)}
.cartao.primeiro{border-color:var(--cor);box-shadow:0 0 0 1px var(--cor),var(--sombra-forte)}
.posicao{position:absolute;top:-12px;left:-10px;min-width:34px;height:34px;padding:0 8px;border-radius:999px;background:var(--texto);color:var(--fundo);display:grid;place-items:center;font-weight:800;font-size:.95rem;box-shadow:var(--sombra-forte)}
.cartao.primeiro .posicao{background:var(--cor);color:var(--cor-texto)}
.cartao img,.semimagem{width:168px;height:168px;border-radius:14px;object-fit:contain;background:#fff;border:1px solid var(--borda);padding:8px}
.semimagem{background:var(--borda)}
.corpo{min-width:0;display:flex;flex-direction:column;gap:9px}
.cartao h2{font-size:1.08rem;line-height:1.35;margin:0;overflow-wrap:anywhere}
.avaliacao{display:flex;flex-wrap:wrap;align-items:center;gap:4px 12px;margin:0;font-size:.9rem;color:var(--suave)}
.estrelas{display:inline-flex;align-items:center;gap:5px;color:var(--estrela)}
.estrelas b{color:var(--texto);font-size:.95rem}
.estrelas svg{display:block}
.preco{margin:0}
.preco s{color:var(--suave);font-size:.95rem;margin-right:4px}
.preco strong{font-size:1.8rem;letter-spacing:-.02em;line-height:1.1}
.selos{margin:0;display:flex;flex-wrap:wrap;gap:6px}
.selo{font-size:.76rem;font-weight:600;padding:4px 10px;border-radius:999px;border:1px solid color-mix(in srgb,var(--ok) 35%,transparent);color:var(--ok);background:var(--ok-fundo)}
.selo.destaque{background:var(--cor);border-color:var(--cor);color:var(--cor-texto);font-weight:700}
.social{margin:0;color:var(--suave);font-size:.82rem}
.analise{margin:0}
.grafico{margin:0;color:var(--ok)}
.grafico svg{display:block}
.grafico figcaption{color:var(--suave);font-size:.75rem}
.botao{display:inline-flex;align-items:center;justify-content:center;gap:8px;min-height:46px;padding:0 24px;background:var(--cor);color:var(--cor-texto);font-weight:700;text-decoration:none;border-radius:12px;box-shadow:0 1px 0 rgba(0,0,0,.10),0 8px 18px color-mix(in srgb,var(--cor) 26%,transparent);transition:transform .12s,background .12s,box-shadow .12s}
.botao:hover{background:#FFE24D;transform:translateY(-1px)}
.cartao .botao{align-self:flex-start;margin-top:4px}
.cartao .botao::after{content:"\\2197";font-weight:700}
.botao.claro{background:var(--cartao);color:var(--texto);border:1px solid var(--borda-forte);box-shadow:none}
.botao.claro:hover{background:var(--cor-suave);color:var(--cor-forte)}
.botao:focus-visible,a:focus-visible{outline:3px solid var(--texto);outline-offset:3px}
.resumo{position:relative;overflow:hidden;display:flex;flex-direction:column;gap:12px;background:var(--cartao);border:1px solid var(--borda);border-radius:var(--raio);padding:14px;transition:border-color .15s,transform .18s,box-shadow .18s}
.resumo>div{display:flex;flex-direction:column;flex:1}.resumo>div>.botao{margin-top:auto;background:#121214;color:#fff;border-color:#121214;box-shadow:none}.resumo>div>.botao:hover{background:var(--cor);color:var(--cor-texto)}.nota-do-cartao{color:var(--texto);font-weight:700}
.resumo:hover{border-color:var(--cor);transform:translateY(-3px);box-shadow:var(--sombra-forte)}
.resumo img{width:100%;height:170px;object-fit:contain;background:#fff}
.resumo div{min-width:0}
.resumo h3{font-size:1.04rem;line-height:1.3;margin:0 0 6px;overflow-wrap:anywhere;letter-spacing:-.005em}
.resumo h3 a{color:var(--texto);text-decoration:none}
.resumo h3 a::after{content:"";position:absolute;inset:0}
.resumo p{margin:0;font-size:.9rem;color:var(--suave)}
.resumo .data{margin:0 0 6px;font-size:.8rem}
.escolhas{list-style:none;margin:0;padding:0;display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,200px),1fr));gap:14px}
.escolha{display:flex;flex-direction:column;gap:8px;background:var(--cartao);border:1px solid var(--borda);border-top:3px solid var(--cor);border-radius:var(--raio);padding:16px;box-shadow:var(--sombra)}
.escolha-selos{display:flex;flex-wrap:wrap;gap:6px}
.escolha-rotulo{font-size:.7rem;font-weight:800;text-transform:uppercase;letter-spacing:.05em;color:var(--cor-forte);background:var(--cor-suave);padding:4px 10px;border-radius:999px}
.escolha img{width:84px;height:84px;object-fit:contain;background:#fff;border-radius:10px;border:1px solid var(--borda);padding:4px}
.escolha-nome{color:var(--texto);font-weight:600;font-size:.93rem;line-height:1.35;text-decoration:none;overflow-wrap:anywhere}
.escolha-nome:hover{color:var(--cor-forte)}
.escolha-preco{font-weight:800;font-size:1.2rem;letter-spacing:-.01em}
.resposta{margin:18px 0;padding:18px 20px;border:1px solid var(--borda);border-left:4px solid var(--suave);border-radius:14px;background:var(--cartao)}
.resposta.bom{border-left-color:var(--ok)}.resposta.ruim{border-left-color:#FF6B6B}
.resposta h2{margin:0 0 6px;font-size:1.2rem}.resposta h2 span{display:block;color:var(--cor-forte)}.resposta p{margin:0}
.produto-do-preco{display:flex;gap:20px;align-items:center;margin:20px 0}
.produto-do-preco img{border-radius:12px;background:#fff;object-fit:contain;max-width:40%;height:auto}
[hidden]{display:none!important}
.filtros-precos{display:grid;gap:12px;margin:20px 0}.filtros-precos .chips{margin:0}.filtros-precos .data{margin:0;color:var(--suave)}
.filtros-precos input[type=search]{width:100%;background:var(--cartao);color:var(--texto);border:1px solid var(--borda-forte);border-radius:14px;padding:14px 16px;font:inherit}
.chips button{min-height:44px;padding:8px 16px;border-radius:999px;border:1px solid var(--borda);background:var(--cartao);color:var(--texto);font:inherit;font-size:.9rem;font-weight:600;cursor:pointer}
.chips button[aria-pressed=true]{background:var(--cor);border-color:var(--cor);color:var(--cor-texto)}
.filtros-precos label{display:flex;align-items:center;gap:8px;min-height:44px}.filtros-precos input[type=checkbox]{width:20px;height:20px;accent-color:var(--cor)}
.resumo .selo-preco{align-self:flex-start;font-size:.8rem;font-weight:700;padding:3px 10px;border-radius:999px;border:1px solid var(--borda-forte)}
.resumo .selo-preco.bom{color:var(--ok);background:var(--ok-fundo);border-color:transparent}.resumo .selo-preco.ruim{color:var(--aviso);background:var(--aviso-fundo);border-color:transparent}
/* O preço é a etiqueta da marca: a ponta à esquerda e o furo. */
.resumo .preco-atual{align-self:flex-start;font:var(--letreiro);font-size:1.7rem;color:var(--cor-texto);background:radial-gradient(circle at 13px 50%,var(--cartao) 3px,transparent 3.5px),var(--cor);padding:7px 12px 7px 24px;margin:6px 0 12px;clip-path:polygon(11px 0,100% 0,100% 100%,11px 100%,0 50%);transform-origin:left;transition:transform .18s}.resumo:hover .preco-atual{transform:scale(1.06) rotate(-2deg)}
.resumo .botao{position:relative;z-index:1;width:100%;min-height:44px;margin-top:10px}.ver-mais{margin-top:16px;font:inherit;font-weight:700;cursor:pointer}
.numeros-do-preco{display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:12px;margin:0 0 16px}
.numeros-do-preco div{padding:12px 14px;border:1px solid var(--borda);border-radius:12px;background:var(--cartao)}
.numeros-do-preco dt{color:var(--suave);font-size:.8rem}.numeros-do-preco dd{margin:4px 0 0;font-size:1.15rem;font-weight:700}
.grafico-grande{margin:0}.grafico-grande svg{display:block;width:100%;max-width:760px;height:auto}
.grafico-grande text{fill:var(--suave);font-size:14px}.grafico-grande .grade{stroke:var(--borda)}.grafico-grande .normal{stroke:var(--suave);stroke-dasharray:6 6}
.grafico-grande .linha{fill:none;stroke:var(--ok);stroke-width:3;stroke-linejoin:round;stroke-linecap:round}.grafico-grande .ponto-final{fill:var(--ok)}
.grafico-grande figcaption{color:var(--suave);font-size:.8rem;margin-top:6px}
.fim{margin:34px 0 0}
.fim h2{font-size:1.3rem;margin:0 0 10px}
.fim p{margin:0}
.fim ul{margin:0 0 14px;padding-left:20px}
.fim li{margin-bottom:8px}
.chamada{margin:44px 0 14px;padding:24px 26px;border:1px solid var(--borda);background:var(--fundo);border-radius:20px;display:flex;flex-wrap:wrap;gap:14px 24px;align-items:center;justify-content:space-between;box-shadow:var(--sombra)}
.chamada div{display:flex;flex-direction:column;min-width:0}
.chamada strong{font-size:1.1rem;letter-spacing:-.01em}
.chamada span{color:var(--suave);font-size:.92rem}
.chamada span a{color:var(--cor-forte);font-weight:600}
.achado{display:grid;grid-template-columns:minmax(0,300px) 1fr;gap:24px;align-items:center;background:var(--cartao);border:1px solid var(--borda);border-radius:var(--raio);box-shadow:var(--sombra);padding:20px;margin:20px 0}
.achado img{width:100%;height:auto;aspect-ratio:1;object-fit:contain;background:#fff;border-radius:12px}
.achado h2{margin:0 0 4px;font-size:1.35rem;letter-spacing:-.01em}.achado-sub{margin:0 0 10px;color:var(--suave);font-weight:600}
.achado-nota{margin:10px 0 0;color:var(--suave);font-size:.85rem}
@media (max-width:640px){.achado{grid-template-columns:1fr}}
.tabela.marcas table{min-width:0;width:100%}.tabela.marcas td,.tabela.marcas th{min-width:0;padding-left:10px;padding-right:10px}
.tabela{overflow-x:auto;border:1px solid var(--borda);border-radius:var(--raio);background:var(--cartao);box-shadow:var(--sombra)}
table{width:100%;min-width:760px;border-collapse:collapse;font-size:.9rem}
th,td{padding:13px 14px;text-align:left;border-bottom:1px solid var(--borda);vertical-align:middle}
th:first-child,td:first-child{width:48px;text-align:center}
td:nth-child(2){min-width:240px;line-height:1.4}
td:nth-child(2) a{text-decoration-thickness:1px;text-underline-offset:3px}
th:nth-child(4),td:nth-child(4){width:100px}
th:nth-child(4){white-space:normal;line-height:1.25}
td:nth-child(7){min-width:200px}
.etiquetas{display:flex;flex-wrap:wrap;gap:5px}
.etiqueta{white-space:nowrap;font-size:.72rem;font-weight:700;color:var(--cor-forte);background:var(--cor-suave);padding:3px 10px;border-radius:999px}
tbody tr:last-child td{border-bottom:0}
tbody tr:nth-child(even){background:color-mix(in srgb,var(--borda) 26%,transparent)}
tbody tr:hover{background:var(--cor-suave)}
td:first-child{font-weight:800;color:var(--cor-forte)}
td:nth-child(3),td:nth-child(4),td:nth-child(5),td:nth-child(6){white-space:nowrap}
th{background:color-mix(in srgb,var(--borda) 40%,var(--cartao));color:var(--suave);font-weight:700;font-size:.74rem;text-transform:uppercase;letter-spacing:.05em;white-space:nowrap;vertical-align:middle}
.intro.apoio{font-size:1rem;color:var(--suave);margin:0 0 12px}
h1+.intro,h1+.data{margin-top:14px}
.bloco{background:var(--cartao);border:1px solid var(--borda);border-radius:var(--raio);padding:22px 26px;margin:0 0 16px;box-shadow:var(--sombra)}
.texto .bloco h2,.bloco h2{margin:0 0 10px;font-size:1.2rem}
.bloco p,.bloco li{max-width:70ch}
.bloco p:last-child,.bloco ul:last-child{margin-bottom:0}
.bloco ul{margin:0;padding-left:20px}
.bloco li{margin-bottom:8px}
.bloco.destaque-bloco{border-left:4px solid var(--cor)}
.indice{display:flex;flex-wrap:wrap;gap:8px;margin:0 0 24px}
.indice a{padding:7px 14px;border:1px solid var(--borda);border-radius:999px;background:var(--cartao);color:var(--texto);text-decoration:none;font-size:.88rem;font-weight:600;transition:border-color .12s,color .12s}
.indice a:hover{border-color:var(--cor);color:var(--cor-forte)}
.erro404{text-align:center;padding:48px 0 12px}
.erro404 .numero{font-size:clamp(4.5rem,18vw,8rem);font-weight:900;letter-spacing:-.05em;line-height:1;color:var(--texto);margin:0}
.erro404 h1{margin:4px 0 12px}
.erro404 p{color:var(--suave);max-width:48ch;margin:0 auto 24px}
.erro404 .hero-acoes{justify-content:center}
.erro404 .chips{justify-content:center;margin-top:28px}
.faq h3{font-size:1.02rem;margin:20px 0 6px}
.faq p{margin:0;color:var(--suave)}
.texto h2{font-size:1.25rem;margin:30px 0 10px}
.texto p,.texto li{max-width:70ch}
.texto code{background:var(--borda);padding:1px 6px;border-radius:6px;font-size:.9em}
.rodape{margin-top:48px;border-top:1px solid var(--borda);background:var(--cartao);color:var(--suave);font-size:.86rem}
.rodape-miolo{max-width:1120px;margin:0 auto;padding:36px 20px 40px;display:grid;grid-template-columns:1.4fr 1fr 1fr;gap:28px 40px}
.rodape p{margin:0 0 10px}
.rodape-nome{display:flex;align-items:center;gap:6px;color:var(--texto);font-size:1.6rem}
.rodape-titulo{font-weight:800;color:var(--texto);font-size:.8rem;text-transform:uppercase;letter-spacing:.06em;margin:0 0 12px}
.rodape-links{display:flex;flex-direction:column;gap:8px}
.rodape-aviso{grid-column:1/-1;border-top:1px solid var(--borda);padding-top:20px}
.rodape-aviso p{max-width:90ch}
.rodape a{color:var(--suave);text-decoration:none}
.rodape a:hover{color:var(--cor-forte);text-decoration:underline}
.painel{margin:24px 0;padding:20px;border:1px solid var(--borda);border-radius:20px;background:linear-gradient(140deg,var(--cor-suave),var(--cartao) 55%)}.painel[hidden],.chips[hidden],.resumo[hidden]{display:none}
.painel>h2{margin:0 0 12px;font-size:1.15rem}.painel>input[type=search]{width:100%;background:var(--fundo);color:var(--texto);border:1px solid var(--borda-forte);border-radius:14px;padding:14px 16px;font:inherit}.painel .data{margin:12px 0 0}
.painel.filtros-precos>h2{margin:0}.apoio-da-secao{margin:-8px 0 16px;color:var(--suave)}.vitrine{margin-top:16px}
[data-c=tech]{--tom:#5AB2FF}[data-c=casa]{--tom:#FFA552}[data-c=beleza]{--tom:#FF7EB6}[data-c=moda]{--tom:#C59BFF}[data-c=esporte]{--tom:#5FE39A}[data-c=pet]{--tom:#FFC36B}[data-c=bebe]{--tom:#7FE3F0}[data-c=ferramentas]{--tom:#FF8F6B}[data-c=games]{--tom:#9D8CFF}[data-c=impressao3d]{--tom:#52E0C4}
.assuntos{display:grid;grid-template-columns:repeat(6,1fr);gap:12px;margin:0 0 24px}.assuntos:not(.faixa) a:last-child:nth-child(6n+5){grid-column:span 2}
.assuntos a{--c:var(--tom,var(--cor));display:flex;align-items:center;gap:12px;min-height:72px;padding:10px 14px;border-radius:18px;background:color-mix(in srgb,var(--c) 30%,#fff);color:var(--texto);font-weight:700;font-size:1rem;line-height:1.15;text-decoration:none;border:2px solid transparent;transition:border-color .15s,transform .15s}
.assuntos a span{flex:none;display:grid;place-items:center;width:46px;height:46px;border-radius:50%;background:#fff;font-size:1.45rem;transition:transform .2s}.assuntos a:hover span{transform:rotate(-10deg) scale(1.1)}
.assuntos a:hover,.assuntos a[aria-current]{border-color:var(--texto)}.assuntos a:hover{transform:translateY(-2px)}
.resumo:hover img{transform:scale(1.04)}.resumo img{transition:transform .25s}
.partes{position:sticky;top:62px;z-index:8;flex-wrap:nowrap;overflow-x:auto;scrollbar-width:none;background:var(--fundo);margin:8px -20px 0;padding:10px 20px}.partes::-webkit-scrollbar{display:none}.partes a{flex:none}.partes a[aria-current]{background:var(--texto);border-color:var(--texto);color:var(--fundo)}
.hero .busca.grande{margin:0 0 16px}.busca.grande button{padding:12px 20px;font-weight:700}
.hero-texto{min-width:0}.busca.grande input{min-width:0}.hero .busca.grande button{flex:none}
@view-transition{navigation:auto}
@supports (animation-timeline:view()){@media (prefers-reduced-motion:no-preference){.posts:not(.trilho)>.resumo{animation:surgir both linear;animation-timeline:view();animation-range:entry 0% entry 45%}@keyframes surgir{from{opacity:.25;translate:0 18px}}}}
@media (max-width:700px){nav[aria-label="Seções"],.hero-numeros{display:none}.hero{padding:20px;gap:16px}.hero-texto h1{font-size:2.1rem;margin-bottom:6px}.hero-texto p{margin-bottom:16px}.hero-acoes .botao{padding:0 12px;font-size:.92rem;white-space:nowrap}.topo-miolo{min-height:60px}.inicio .topo .busca{display:none}.hero::before{inset:auto -20% -60px;height:330px;transform:skewY(-5deg)}.topo-miolo{flex-wrap:nowrap}.topo .busca{flex:1;margin-left:4px}.topo .busca input{width:100%;flex:1}.marca{flex:none;font-size:1.45rem}
.assuntos{grid-template-columns:repeat(3,1fr);gap:8px}.assuntos:not(.faixa) a:last-child{grid-column:auto}.assuntos:not(.faixa) a:last-child:nth-child(3n+2){grid-column:span 2}.assuntos:not(.faixa) a:last-child:nth-child(3n+1){grid-column:span 3}.assuntos:not(.faixa) a{flex-direction:column;justify-content:center;gap:6px;text-align:center;font-size:.86rem;min-height:98px;padding:10px 4px}.partes{top:60px;margin:8px -16px 0;padding:10px 16px}.destaque img{height:170px}.assuntos.faixa{display:flex;overflow-x:auto;margin:0 -16px 20px;padding:4px 16px;scrollbar-width:none}.assuntos.faixa::-webkit-scrollbar{display:none}.assuntos.faixa a{flex:none;min-height:52px}.assuntos.faixa a[aria-current]{order:-1}.assuntos.faixa a span{width:36px;height:36px}.trilho{display:flex;overflow-x:auto;scroll-snap-type:x proximity;gap:12px;margin:0 -16px;padding:4px 16px 12px;scrollbar-width:none}.trilho::-webkit-scrollbar{display:none}.trilho>.resumo{flex:0 0 72%;scroll-snap-align:center}
.vitrine{grid-template-columns:1fr 1fr;gap:12px}.vitrine .resumo{padding:10px}.vitrine .resumo img{height:132px}.vitrine .preco-atual{font-size:1.4rem}.vitrine .resumo .botao{padding:0 8px;font-size:.86rem}.vitrine .queda{top:8px;left:8px;font-size:.76rem;padding:6px 8px}.vitrine .resumo h3{font-size:.92rem}.vitrine .selo-preco{font-size:.72rem;padding:2px 8px}
}
@media (max-width:1000px) and (min-width:701px){.assuntos:not(.faixa){grid-template-columns:repeat(3,1fr)}}
@media (max-width:820px){.hero::before{inset:auto -20% -60px;height:380px;transform:skewY(-5deg)}table{min-width:600px}th,td{padding:12px 10px}th:nth-child(4),td:nth-child(4){display:none}.hero{grid-template-columns:1fr}.hero-texto h1{max-width:none}.rodape-miolo{grid-template-columns:1fr 1fr}.rodape-marca{grid-column:1/-1}}
@media (max-width:560px){main{padding:20px 16px 8px}.topo-miolo{padding:10px 16px}.cartao{grid-template-columns:1fr;padding:18px}.cartao img{width:100%;height:200px}.semimagem{display:none}.posicao{left:-4px}.hero-acoes .botao{flex:1}.cartao .botao{align-self:stretch}.rodape-miolo{grid-template-columns:1fr}.secao{margin-top:44px;font-size:1.75rem}}
@media (prefers-reduced-motion:reduce){*{transition:none!important;animation:none!important;scroll-behavior:auto!important}}
${ESTILO_DA_BARRA}
`;
VERSAO_DO_ESTILO = createHash('sha1').update(ESTILO).digest('hex').slice(0, 8);

// ───────────── IA ─────────────

/** Limpa o texto devolvido pelo modelo. Devolve undefined se ele não servir. */
/** O texto termina como uma frase de verdade? */
export function terminaBem(t: string): boolean {
  return /[.!?…]["”')]?$/.test(t.trim());
}

export function limparTextoDeIA(bruto: string): string | undefined {
  let t = bruto
    .replace(/<think>[\s\S]*?<\/think>/gi, '')
    .replace(/[*_#`]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^["“”']+|["“”']+$/g, '');
  if (t.length < 40) return undefined;
  // Texto cortado no meio da frase: aproveita até a última frase completa ou descarta.
  if (!terminaBem(t)) {
    const fim = Math.max(t.lastIndexOf('. '), t.lastIndexOf('! '), t.lastIndexOf('? '));
    if (fim < 60) return undefined;
    t = t.slice(0, fim + 1);
  }
  // O modelo não recebe preços; se citar preço ou percentual, inventou. Melhor ficar sem o texto.
  if (/R\$|\d\s?%|\d+\s?reais/i.test(t)) return undefined;
  if (t.length > 520) {
    const corte = t.slice(0, 520);
    const fim = Math.max(corte.lastIndexOf('. '), corte.lastIndexOf('! '));
    t = fim > 120 ? corte.slice(0, fim + 1) : `${corte.trimEnd()}…`;
  }
  return t;
}

/** Modelos de texto instalados no Ollama (os de "embedding" não servem para escrever). */
export async function modelosDoOllama(url: string, fetchFn: Fetch = fetch): Promise<string[]> {
  const resposta = await fetchFn(`${url}/api/tags`, { signal: AbortSignal.timeout(10_000) });
  if (!resposta.ok) throw new Error(`Ollama respondeu ${resposta.status}`);
  const dados = (await resposta.json()) as { models?: Array<{ name?: string }> };
  return (dados.models ?? []).map((m) => m.name ?? '').filter((n) => n && !/embed/i.test(n));
}

/** Quem escreve: o modelo, como pedir um texto e os limites a respeitar. */
interface Escritor {
  modelo: string;
  pedir(prompt: string): Promise<string>;
  /** Espera entre um pedido e outro, para respeitar o limite por minuto. */
  pausaMs: number;
  /** Teto de textos novos por rodada. O que faltar entra na rodada seguinte. */
  maxPorRodada: number;
}

const ENDERECOS_DO_GITHUB_MODELS = ['https://models.github.ai/inference/chat/completions', 'https://models.inference.ai.azure.com/chat/completions'];

/** IA gratuita do GitHub (GitHub Models). No GitHub Actions, usa o token do próprio workflow. Tenta o endereço novo e, se ele não responder direito, o antigo. */
export async function pedirAoGitHub(token: string, modelo: string, prompt: string, fetchFn: Fetch = fetch): Promise<string> {
  const falhas: string[] = [];
  for (const endereco of ENDERECOS_DO_GITHUB_MODELS) {
    let resposta: Response;
    try {
      resposta = await fetchFn(endereco, {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json', authorization: `Bearer ${token}`, 'x-github-api-version': '2022-11-28' },
      body: JSON.stringify({
        model: modelo,
        messages: [
          { role: 'system', content: 'Você escreve em português do Brasil para um blog de ofertas. Segue as regras à risca e devolve somente o texto pedido.' },
          { role: 'user', content: prompt },
        ],
        temperature: 0.6,
        max_tokens: 300,
      }),
      signal: AbortSignal.timeout(60_000),
    });
    } catch (e) {
      const erro = e as Error & { cause?: { code?: string; message?: string } };
      falhas.push(`${new URL(endereco).host}: sem conexão (${erro.cause?.code ?? erro.cause?.message ?? erro.message})`);
      continue;
    }
    if (resposta.status === 429) throw new Error('limite gratuito do GitHub Models atingido por agora');
    const corpo = await resposta.text().catch(() => '');
    const trecho = corpo.replace(/\s+/g, ' ').slice(0, 120);
    if (resposta.status === 401 || resposta.status === 403) {
      falhas.push(`${new URL(endereco).host}: recusou o token (${resposta.status}; no workflow, confira a permissão "models: read") "${trecho}"`);
      continue;
    }
    if (!resposta.ok) {
      falhas.push(`${new URL(endereco).host}: respondeu ${resposta.status}${/model/i.test(corpo) ? ` (o modelo "${modelo}" existe?)` : ''} "${trecho}"`);
      continue;
    }
    try {
      const dados = JSON.parse(corpo) as { choices?: Array<{ message?: { content?: string } }> };
      return dados.choices?.[0]?.message?.content ?? '';
    } catch {
      falhas.push(`${new URL(endereco).host}: devolveu algo que não é JSON (${resposta.status}) "${trecho}"`);
    }
  }
  throw new Error(`GitHub Models indisponível — ${falhas.join(' | ')}`);
}

/** IA gratuita do Google (Gemini), pelo endereço compatível com o formato OpenAI. */
export async function pedirAoGemini(chave: string, modelo: string, prompt: string, fetchFn: Fetch = fetch, esperaMs = 4000): Promise<string> {
  // Erro 503/500 é falta de capacidade momentânea do Google: espera e tenta de novo (até 3 vezes).
  for (let tentativa = 1; ; tentativa++) {
    try {
      return await pedirAoGeminiUmaVez(chave, modelo, prompt, fetchFn);
    } catch (e) {
      const passageiro = /respondeu (500|502|503|504)/.test((e as Error).message);
      if (!passageiro || tentativa >= 3) throw e;
      await new Promise((r) => setTimeout(r, esperaMs * tentativa));
    }
  }
}

/**
 * Quanto cada modelo do Gemini "pensa" antes de escrever: do mais econômico ao padrão do modelo. Nem todo modelo aceita desligar o raciocínio
 * (o 3.8 Flash recusa com 400 "Thinking level ... is not supported"): aí o robô passa ao seguinte e guarda qual funcionou até o fim da rodada.
 */
const NIVEIS_DE_RACIOCINIO = ['none', 'low', undefined] as const;
const nivelDoModelo = new Map<string, number>();

async function pedirAoGeminiUmaVez(chave: string, modelo: string, prompt: string, fetchFn: Fetch): Promise<string> {
  const nivel = nivelDoModelo.get(modelo) ?? 0;
  const raciocinio = NIVEIS_DE_RACIOCINIO[nivel];
  let resposta: Response;
  try {
    resposta = await fetchFn('https://generativelanguage.googleapis.com/v1beta/openai/chat/completions', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${chave}` },
      body: JSON.stringify({
        model: modelo,
        messages: [
          { role: 'system', content: 'Você escreve em português do Brasil para um blog de ofertas. Segue as regras à risca e devolve somente o texto pedido.' },
          { role: 'user', content: prompt },
        ],
        temperature: 0.6,
        // O raciocínio gasta do mesmo limite: sem folga, o texto sairia cortado ou vazio.
        max_tokens: raciocinio === 'none' ? 700 : 3000,
        ...(raciocinio ? { reasoning_effort: raciocinio } : {}),
      }),
      signal: AbortSignal.timeout(60_000),
    });
  } catch (e) {
    const erro = e as Error & { cause?: { code?: string; message?: string } };
    throw new Error(`Gemini sem conexão (${erro.cause?.code ?? erro.cause?.message ?? erro.message})`);
  }
  const corpo = await resposta.text().catch(() => '');
  const trecho = corpo.replace(/\s+/g, ' ').slice(0, 160);
  if (resposta.status === 400 && /thinking|reasoning/i.test(corpo) && nivel < NIVEIS_DE_RACIOCINIO.length - 1) {
    nivelDoModelo.set(modelo, nivel + 1);
    return pedirAoGeminiUmaVez(chave, modelo, prompt, fetchFn);
  }
  if (resposta.status === 429) throw new Error('limite gratuito do Gemini atingido por agora');
  if (resposta.status === 400 || resposta.status === 401 || resposta.status === 403) throw new Error(`o Gemini recusou (${resposta.status}): confira a chave GEMINI_API_KEY e o modelo "${modelo}" — "${trecho}"`);
  if (!resposta.ok) throw new Error(`Gemini respondeu ${resposta.status} "${trecho}"`);
  try {
    return (JSON.parse(corpo) as { choices?: Array<{ message?: { content?: string } }> }).choices?.[0]?.message?.content ?? '';
  } catch {
    throw new Error(`Gemini devolveu algo que não é JSON (${resposta.status}) "${trecho}"`);
  }
}

async function prepararEscritor(config: Config, fetchFn: Fetch, avisos: string[]): Promise<Escritor | undefined> {
  const b = config.blog;
  if (b.ia === 'ollama') {
    try {
      const modelo = b.ollamaModelo || (await modelosDoOllama(b.ollamaUrl, fetchFn))[0];
      if (!modelo) {
        avisos.push('O Ollama não tem nenhum modelo instalado. Baixe um (ex.: ollama pull llama3.1) e gere de novo.');
        return undefined;
      }
      return {
        modelo,
        pausaMs: 0,
        maxPorRodada: 30,
        async pedir(prompt) {
          const resposta = await fetchFn(`${b.ollamaUrl}/api/generate`, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ model: modelo, prompt, stream: false, options: { temperature: 0.6, num_predict: 260 } }),
            signal: AbortSignal.timeout(180_000),
          });
          if (!resposta.ok) throw new Error(`Ollama respondeu ${resposta.status}`);
          return ((await resposta.json()) as { response?: string }).response ?? '';
        },
      };
    } catch (e) {
      avisos.push(`IA indisponível (${(e as Error).message}): o Ollama está aberto? Usei o texto padrão.`);
      return undefined;
    }
  }
  if (b.ia === 'gemini') {
    if (!b.geminiChave) {
      avisos.push('BLOG_IA=gemini, mas falta o segredo GEMINI_API_KEY (chave grátis em aistudio.google.com).');
      return undefined;
    }
    return { modelo: b.geminiModelo, pausaMs: b.githubPausaMs, maxPorRodada: 25, pedir: async (prompt) => {
        try {
          return await pedirAoGemini(b.geminiChave, b.geminiModelo, prompt, fetchFn);
        } catch (e) {
          // Se o modelo principal está sobrecarregado ou saiu do ar, tenta o reserva antes de desistir.
          if (!b.geminiReserva || b.geminiReserva === b.geminiModelo || /recusou/.test((e as Error).message)) throw e;
          return await pedirAoGemini(b.geminiChave, b.geminiReserva, prompt, fetchFn);
        }
      } };
  }
  if (b.ia === 'github') {
    if (!b.githubToken) {
      avisos.push('BLOG_IA=github, mas não há GITHUB_TOKEN. No GitHub Actions ele vem do próprio workflow; fora dele, crie um token com a permissão "models".');
      return undefined;
    }
    // O plano gratuito aceita poucos pedidos por minuto e por dia; por isso a pausa e o teto por rodada.
    return { modelo: b.githubModelo, pausaMs: b.githubPausaMs, maxPorRodada: 12, pedir: (prompt) => pedirAoGitHub(b.githubToken, b.githubModelo, prompt, fetchFn) };
  }
  return undefined;
}

const REGRAS_DE_ESCRITA = `Regras:
- De 2 a 3 frases, em português do Brasil, tom direto e útil.
- Baseie-se somente no que está escrito abaixo. Não invente especificações, medidas, materiais nem recursos.
- Não cite preços, percentuais de desconto nem prazos.
- Se citar uma data, copie exatamente como está no título (por exemplo 04/10/2026). Nunca escreva datas nem números por extenso.
- Só fale de voltagem, tomada ou rede elétrica se o produto for elétrico ou eletrônico.
- Mercado Livre é masculino: escreva "no Mercado Livre". Shopee e Amazon: "na Shopee", "na Amazon".
- Sem títulos, sem listas, sem emojis, sem aspas. Devolva só o parágrafo.`;

function listaParaPrompt(itens: OfertaAvaliada[]): string {
  return itens.map((o, i) => `${i + 1}. ${o.titulo.slice(0, 90)}`).join('\n');
}

function promptDaIntro(titulo: string, itens: OfertaAvaliada[]): string {
  return `Você escreve para um blog brasileiro de ofertas. Escreva a introdução do post "${titulo}".

${REGRAS_DE_ESCRITA}

Produtos do post:
${listaParaPrompt(itens)}`;
}

function promptDoFim(titulo: string, itens: OfertaAvaliada[]): string {
  return `Você escreve para um blog brasileiro de ofertas. Escreva o parágrafo final do post "${titulo}", com uma dica prática de como escolher entre os produtos da lista.

${REGRAS_DE_ESCRITA}

Produtos do post:
${listaParaPrompt(itens)}`;
}

function promptDaIntroGuia(titulo: string, itens: OfertaAvaliada[]): string {
  return `Você escreve para um blog brasileiro de comparativos de produtos. Escreva a introdução do guia "${titulo}", explicando em geral o que o leitor deve ter em mente ao comprar esse tipo de produto.

${REGRAS_DE_ESCRITA}

Produtos comparados:
${listaParaPrompt(itens)}`;
}

function promptDoFimGuia(titulo: string, itens: OfertaAvaliada[]): string {
  return `Você escreve para um blog brasileiro de comparativos de produtos. Escreva o parágrafo final do guia "${titulo}", com uma recomendação prática de como decidir entre os produtos comparados conforme o perfil de uso.

${REGRAS_DE_ESCRITA}

Produtos comparados:
${listaParaPrompt(itens)}`;
}

function promptDoProduto(o: OfertaAvaliada): string {
  const dados = [`Produto: ${o.titulo.slice(0, 160)}`, `Categoria: ${NOME_DA_CATEGORIA[o.categoria] ?? o.categoria}`, `Loja: ${NOME_DA_LOJA[o.loja] ?? o.loja}`];
  if (o.nota && o.nota > 0) dados.push(`Avaliação dos compradores: ${o.nota.toFixed(1).replace('.', ',')} de 5`);
  if (o.vendas && o.vendas > 0) dados.push(`Unidades vendidas: ${formatarVendas(o.vendas)}`);
  if (o.freteGratis) dados.push('Frete: grátis');
  return `Você escreve para um blog brasileiro de ofertas. Escreva um parágrafo sobre o produto abaixo, para ajudar o leitor a decidir: diga para quem ou para que uso ele serve e um ponto para conferir na página da loja antes de comprar.

${REGRAS_DE_ESCRITA}

${dados.join('\n')}`;
}

// ───────────── publicação pelo PC ─────────────

function rodar(comando: string, args: string[]): Promise<{ codigo: number; saida: string }> {
  return new Promise((resolve) => {
    execFile(comando, args, { timeout: 120_000, windowsHide: true }, (erro, stdout, stderr) => {
      const codigo = erro ? (typeof (erro as any).code === 'number' ? (erro as any).code : 1) : 0;
      resolve({ codigo, saida: `${stdout}${stderr}`.trim() });
    });
  });
}

/**
 * Publica a pasta do blog com Git, para quem roda o robô no próprio PC.
 * A pasta precisa ser um repositório próprio, já ligado ao remoto.
 * (No modo nuvem isto não é usado: o GitHub Actions publica direto no GitHub Pages.)
 */
export async function publicarComGit(pasta: string, mensagem: string): Promise<string> {
  if (!existsSync(join(pasta, '.git'))) {
    throw new Error(`A pasta "${pasta}" ainda não é um repositório Git. Veja "Rodar no PC" no LEIA-ME.`);
  }
  const git = (...args: string[]) => rodar('git', ['-C', pasta, ...args]);
  const add = await git('add', '-A');
  if (add.codigo !== 0) throw new Error(`git add falhou: ${add.saida}`);
  if ((await git('diff', '--cached', '--quiet')).codigo === 0) return 'sem mudanças para publicar';
  const commit = await git('commit', '-m', mensagem);
  if (commit.codigo !== 0) throw new Error(`git commit falhou: ${commit.saida}`);
  const push = await git('push');
  if (push.codigo !== 0) throw new Error(`git push falhou: ${push.saida}`);
  return 'publicado';
}

// ───────────── geração ─────────────

function paraPost(salvo: PostSalvo): Post | undefined {
  try {
    const dados = JSON.parse(salvo.dados) as DadosDoPost;
    if (!Array.isArray(dados.itens)) return undefined;
    return { arquivo: salvo.arquivo, dia: salvo.dia, tema: salvo.tema, titulo: salvo.titulo, atualizadoEm: salvo.atualizadoEm, dados };
  } catch {
    return undefined;
  }
}

function paraGuia(salvo: { arquivo: string; tipo: string; titulo: string; dados: string; atualizadoEm: number }): Guia | undefined {
  try {
    const tipo = TIPOS_DE_GUIA.find((t) => t.slug === salvo.tipo);
    const dados = JSON.parse(salvo.dados) as DadosDoGuia;
    if (!tipo || !Array.isArray(dados.itens)) return undefined;
    // Guia salvo com as regras antigas: o que não é do tipo (capinha em celulares) sai; com menos de 3, o guia espera produtos novos.
    const antes = dados.itens.length;
    dados.itens = dados.itens.filter((o) => tipoDeGuia(o.titulo)?.slug === tipo.slug);
    if (dados.itens.length === 0 || (dados.itens.length < antes && dados.itens.length < 3)) return undefined;
    return { arquivo: salvo.arquivo, tipo, titulo: dados.itens.length < antes ? tituloDoGuia(tipo, dados.itens.length, dados.ano) : salvo.titulo, atualizadoEm: salvo.atualizadoEm, dados };
  } catch {
    return undefined;
  }
}

function introPadraoDoGuia(tipo: TipoDeGuia, itens: OfertaAvaliada[]): string {
  return `Reunimos ${itens.length} ${tipo.nome} bem avaliados que apareceram nas lojas nos últimos dias (${listarLojas(itens)}). A lista é ordenada pela nota de quem comprou e pelo volume de vendas, e cada produto mostra a data em que o preço foi visto.`;
}

function diaMenos(agora: Date, dias: number): string {
  return diaDe(new Date(agora.getTime() - dias * 86_400_000));
}

/** Imagem 1200x630 usada na pré-visualização (WhatsApp, Facebook, X...) das páginas que não têm foto própria. */
async function gravarImagemPadrao(pasta: string, nome: string): Promise<boolean> {
  try {
    const { Resvg } = await import('@resvg/resvg-js');
    const marca = nome.replace(/[&<>"]/g, '');
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630" font-family="Liberation Sans, DejaVu Sans, Arial, sans-serif">
<rect width="1200" height="630" fill="#0E0E10"/><rect y="610" width="1200" height="20" fill="#FFD60A"/>
${simboloNoQuadro(90, 80, 130)}
<text x="90" y="340" font-size="104" font-weight="700" font-style="italic" fill="#ffffff">${marca.toUpperCase()}</text>
<text x="90" y="430" font-size="44" fill="#A9A9B3">Guias de compra e ofertas do dia,</text>
<text x="90" y="490" font-size="44" fill="#A9A9B3">com nota, vendas e histórico de preço.</text>
</svg>`;
    writeFileSync(join(pasta, 'og-padrao.png'), Buffer.from(new Resvg(svg, { font: { loadSystemFonts: true, defaultFontFamily: 'Liberation Sans' }, fitTo: { mode: 'width', value: 1200 } }).render().asPng()));
    return true;
  } catch {
    return false;
  }
}

const pausaPadrao: Esperar = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * Atualiza os posts de hoje (um geral e um por categoria com ofertas suficientes), apaga os que passaram
 * do prazo e grava o site inteiro na pasta do blog: posts, página inicial, categorias, arquivo, sitemap e feed.
 * Com a IA ligada, ela escreve a abertura, um parágrafo por produto e o fechamento de cada post.
 */
export async function gerarBlog(banco: Banco, config: Config, agora: Date = new Date(), fetchFn: Fetch = fetch, esperar: Esperar = pausaPadrao): Promise<ResultadoDoBlog> {
  const b = config.blog;
  const resultado: ResultadoDoBlog = { gerou: false, pasta: b.pasta, paginas: [], postsDeHoje: 0, postsNoAr: 0, produtos: 0, textosDeIA: 0, avisos: [] };
  const hoje = diaDe(agora);
  const valido = (o: OfertaAvaliada) => Boolean(urlSegura(o.link));

  // 1. Quais posts o dia de hoje tem.
  const rascunhos: Array<{ arquivo: string; tema: string; titulo: string; itens: OfertaAvaliada[] }> = [];
  // Só o que foi visto HOJE, com o nicho das regras atuais (o banco guarda a decisão do dia em que o produto entrou) e sem anúncio repetido.
  const deHoje = banco
    .melhoresProdutos({ horas: horasDeHoje(agora), limite: MAXIMO_DO_DIA }, agora)
    .filter(valido)
    .map((o) => ({ ...o, categoria: categoriaAtual(o.titulo, o.categoria) }));
  const gerais = semRepetidos(deHoje.slice(0, 120));
  const nGeral = tamanhoDoTop(gerais.length);
  if (nGeral > 0) {
    rascunhos.push({ arquivo: `post-${hoje}-ofertas-do-dia.html`, tema: TEMA_GERAL, titulo: `Top ${nGeral} ofertas do dia ${dataBr(hoje)}`, itens: gerais.slice(0, nGeral) });
    const porCategoria = new Map<string, OfertaAvaliada[]>();
    for (const o of deHoje) porCategoria.set(o.categoria, [...(porCategoria.get(o.categoria) ?? []), o]);
    for (const [categoria, lista] of [...porCategoria].sort((x, y) => y[1].length - x[1].length || x[0].localeCompare(y[0]))) {
      if (!/^[a-z0-9-]+$/.test(categoria)) continue;
      const itens = semRepetidos(lista.slice(0, 120));
      const n = tamanhoDoTop(itens.length);
      if (n === 0) continue;
      rascunhos.push({ arquivo: `post-${hoje}-${categoria}.html`, tema: categoria, titulo: `Top ${n} ofertas de ${nomeDoTema(categoria)} em ${dataBr(hoje)}`, itens: itens.slice(0, n) });
    }
  } else {
    resultado.avisos.push('Ainda não há ofertas recentes suficientes para um post novo hoje (mínimo de 3).');
  }

  // 1b. Guias "Melhores X": um por tipo de produto que tem itens suficientes no acervo.
  const ano = anoDe(agora);
  const guiaRascunhos: Array<{ tipo: TipoDeGuia; arquivo: string; titulo: string; itens: ProdutoDoGuia[]; marcas: ProdutoDaMarca[] }> = [];
  // A lista publicada é o ponto de partida: quem já está nela só sai se aparecer alguém claramente melhor.
  const guiasPublicados = new Map<string, string[]>();
  for (const salvo of banco.guiasSalvos()) {
    const g = paraGuia(salvo);
    if (g) guiasPublicados.set(g.tipo.slug, g.dados.itens.map(chaveDoProduto));
  }
  for (const { tipo: slug } of banco.tiposComProdutos(DIAS_DOS_VETERANOS_NO_GUIA, agora)) {
    const tipo = TIPOS_DE_GUIA.find((t) => t.slug === slug);
    if (!tipo) continue;
    const acervo = banco.produtosDoGuia(slug, DIAS_DOS_VETERANOS_NO_GUIA, 400, agora);
    const itens = escolherParaGuia(acervo.slice(0, 120), tipo, {
      anteriores: guiasPublicados.get(slug) ?? [],
      agora: agora.getTime(),
      diasDosDesafiantes: DIAS_DE_VALIDADE_NO_GUIA,
    });
    if (itens.length === 0) continue;
    // Sem nenhum preço recente, o guia publicado fica como está (não vale dizer "atualizado agora").
    if (!itens.some((i) => agora.getTime() - i.vistoEm <= DIAS_DE_VALIDADE_NO_GUIA * 86_400_000)) continue;
    guiaRascunhos.push({ tipo, arquivo: `melhores-${slug}.html`, titulo: tituloDoGuia(tipo, itens.length, ano), itens, marcas: compararMarcas(acervo, slug) });
  }

  // 2. A IA escreve o que ainda não foi escrito. Qualquer falha só desliga a IA nesta rodada.
  let escritor = rascunhos.length || guiaRascunhos.length ? await prepararEscritor(config, fetchFn, resultado.avisos) : undefined;
  let pedidos = 0;
  let avisouLimite = false;
  const escrever = async (chave: string, validadeEmDias: number, prompt: () => string): Promise<string | undefined> => {
    if (b.ia === 'nenhuma') return undefined;
    const salvo = banco.textoSalvo(chave, validadeEmDias, agora);
    if (salvo && terminaBem(salvo)) return salvo; // texto antigo cortado no meio é refeito
    if (!escritor) return salvo && terminaBem(salvo) ? salvo : undefined;
    if (pedidos >= escritor.maxPorRodada) {
      if (!avisouLimite) resultado.avisos.push(`A IA escreveu ${pedidos} textos nesta rodada; os que faltam entram na próxima.`);
      avisouLimite = true;
      return undefined;
    }
    try {
      if (pedidos > 0 && escritor.pausaMs > 0) await esperar(escritor.pausaMs);
      pedidos++;
      const texto = limparTextoDeIA(await escritor.pedir(prompt()));
      if (!texto) return undefined;
      banco.salvarTexto(chave, texto, agora);
      resultado.textosDeIA++;
      resultado.modeloDeIA = escritor.modelo;
      return texto;
    } catch (e) {
      resultado.avisos.push(`IA indisponível (${(e as Error).message}); usei o texto padrão no que faltava.`);
      escritor = undefined;
      return undefined;
    }
  };

  // Os guias vêm primeiro: são as páginas que podem aparecer nas buscas, então ganham os textos de IA antes dos "Top do dia".
  for (const g of guiaRascunhos) {
    const introDeIA = await escrever(`guia:${g.tipo.slug}:${g.itens.length}:intro`, DIAS_DO_TEXTO_DE_GUIA, () => promptDaIntroGuia(g.titulo, g.itens));
    const itens: ItemDoPost[] = [];
    for (const o of g.itens) {
      const texto = await escrever(`produto:${idDe(o)}`, DIAS_DO_TEXTO_DE_PRODUTO, () => promptDoProduto(o));
      itens.push({ ...o, texto, grafico: banco.historicoDiario(o.loja, o.idProduto, DIAS_DO_GRAFICO, agora) });
    }
    const fim = await escrever(`guia:${g.tipo.slug}:${g.itens.length}:fim`, DIAS_DO_TEXTO_DE_GUIA, () => promptDoFimGuia(g.titulo, g.itens));
    const dados: DadosDoGuia = { itens, intro: introDeIA ?? introPadraoDoGuia(g.tipo, g.itens), fim, temIA: Boolean(introDeIA || fim || itens.some((i) => i.texto)), ano, marcas: g.marcas };
    banco.salvarGuia({ arquivo: g.arquivo, tipo: g.tipo.slug, titulo: g.titulo, dados: JSON.stringify(dados), atualizadoEm: agora.getTime() });
  }

  for (const r of rascunhos) {
    // A abertura e o fechamento são reescritos quando a lista muda de tamanho (Top 3 → 5 → 10) ao longo do dia.
    const introDeIA = await escrever(`post:${r.arquivo}:${r.itens.length}:intro`, DIAS_DO_TEXTO_DE_POST, () => promptDaIntro(r.titulo, r.itens));
    const itens: ItemDoPost[] = [];
    for (const o of r.itens) {
      const texto = await escrever(`produto:${idDe(o)}`, DIAS_DO_TEXTO_DE_PRODUTO, () => promptDoProduto(o));
      itens.push({ ...o, texto, grafico: banco.historicoDiario(o.loja, o.idProduto, DIAS_DO_GRAFICO, agora) });
    }
    const fim = await escrever(`post:${r.arquivo}:${r.itens.length}:fim`, DIAS_DO_TEXTO_DE_POST, () => promptDoFim(r.titulo, r.itens));
    const dados: DadosDoPost = { itens, intro: introDeIA ?? introPadrao(r.tema, r.itens), fim, temIA: Boolean(introDeIA || fim || itens.some((i) => i.texto)) };
    banco.salvarPost({ arquivo: r.arquivo, dia: hoje, tema: r.tema, titulo: r.titulo, dados: JSON.stringify(dados), atualizadoEm: agora.getTime() });
  }
  // Um post de hoje cuja categoria ficou sem ofertas suficientes continua no ar como estava.
  resultado.postsDeHoje = rascunhos.length;

  // 3. Posts que passaram do prazo saem do ar.
  banco.removerPostsAntesDe(diaMenos(agora, b.diasNoAr));

  // 4. Grava o site inteiro a partir do que está guardado.
  const posts = banco.postsSalvos().map(paraPost).filter((p): p is Post => p !== undefined);
  const temasComPost = new Set(posts.map((p) => p.tema));
  const temas = [TEMA_GERAL, ...Object.keys(NOME_DA_CATEGORIA)].filter((t) => temasComPost.has(t));
  for (const t of temasComPost) if (!temas.includes(t)) temas.push(t);
  const guias = banco
    .guiasSalvos()
    .map(paraGuia)
    .filter((g): g is Guia => g !== undefined)
    .sort((a, b) => b.dados.itens.length - a.dados.itens.length || a.titulo.localeCompare(b.titulo, 'pt-BR'));
  const amazon = lerAchadosDaAmazon(b.amazonArquivo);
  const precos = atualizarPaginasDePreco(banco, b.paginasDePreco, agora);
  const site: Site = { config, posts, hoje, agora, temas, guias, amazon, precos, deHoje };

  mkdirSync(b.pasta, { recursive: true });
  if (b.url && (await gravarImagemPadrao(b.pasta, b.nome))) site.imagemPadrao = `${b.url}/og-padrao.png`;
  // "Oferta nº X": todo produto que aparece em qualquer página tem número, preso ao link exato dele (o mesmo do post e do direct).
  // Quem numera é a própria gravação da página, olhando os botões de loja dela: assim lista nova nenhuma fica sem número.
  const produtoDoLink = new Map<string, { titulo: string; link: string; imagem?: string; loja?: string }>();
  for (const a of amazon) { const link = linkDoAchado(a, config.amazon.tag); if (link) produtoDoLink.set(link, { titulo: a.titulo, link, imagem: a.imagem, loja: 'amazon' }); }
  for (const o of [...guias.flatMap((g) => (g.dados.marcas ?? []).map((m) => m.oferta)), ...deHoje, ...precos.map((p) => p.oferta), ...[...posts, ...guias].flatMap((p) => p.dados.itens)]) if (o.link) produtoDoLink.set(o.link, o);
  const numerados = new Map<string, number>();
  const numeroDoLink = (link: string): number | undefined => {
    const o = produtoDoLink.get(link);
    if (o && !numerados.has(link)) numerados.set(link, banco.numeroDaOferta({ titulo: o.titulo, link: o.link, imagem: o.imagem, loja: o.loja }, agora));
    return numerados.get(link);
  };
  const gravar = (arquivo: string, html: string) => {
    writeFileSync(join(b.pasta, arquivo), config.instagram.codigoNaBio ? comNumeros(html, numeroDoLink) : html, 'utf8');
    resultado.paginas.push(arquivo);
  };
  banco.juntando(() => {
  for (const post of posts) gravar(post.arquivo, paginaDoPost(site, post));
  for (const guia of guias) gravar(guia.arquivo, paginaDoGuia(site, guia));
  if (guias.length) gravar('guias.html', paginaDosGuias(site));
  for (const p of precos) {
    const texto = banco.textoSalvo(`produto:${idDe(p.oferta)}`, 30, agora);
    gravar(p.arquivo, paginaDePreco(site, p, texto && terminaBem(texto) ? texto : undefined));
  }
  if (precos.length) gravar('precos.html', paginaDosPrecos(site));
  if (opcoesDeGrupo(config).length) {
    gravar('grupos.html', paginaDosGrupos(site));
    // Destino dos anúncios: uma página para o canal geral e uma para cada assunto.
    for (const p of paginasDeEntrada(config, deHoje, site.imagemPadrao)) gravar(p.arquivo, p.html);
    // Quem digita sem o "s" chega na mesma página.
    gravar('grupo.html', '<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>Grupos de ofertas</title><meta name="robots" content="noindex"><link rel="canonical" href="grupos.html"><meta http-equiv="refresh" content="0;url=grupos.html"></head><body><a href="grupos.html">Escolher um grupo de ofertas</a></body></html>');
  }
  for (const tema of temas) gravar(`categoria-${tema}.html`, paginaDoTema(site, tema));
  if (amazon.length) gravar('amazon.html', paginaDaAmazon(site));
  // O arquivo por dia saiu do site (as ofertas do dia são só as de hoje); quem tiver o endereço antigo chega ao início.
  gravar('arquivo.html', '<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>Ofertas de hoje</title><meta name="robots" content="noindex"><link rel="canonical" href="index.html"><meta http-equiv="refresh" content="0;url=index.html"></head><body><p><a href="index.html">Ver as ofertas de hoje</a></p></body></html>');
  gravar('sobre.html', paginaSobre(site));
  gravar('privacidade.html', paginaPrivacidade(site));
  gravar('index.html', paginaInicial(site));
  gravar('404.html', pagina404(site));
  gravar('busca.html', paginaDeBusca(site));
  });
  writeFileSync(join(b.pasta, 'busca.json'), JSON.stringify(indiceDeBusca(posts.filter((p) => p.dia === hoje), guias)), 'utf8');

  // Remove páginas que não existem mais (posts vencidos, categorias vazias, formato antigo), para não ficar oferta velha no ar.
  for (const arquivo of readdirSync(b.pasta)) {
    if (/^(post|categoria|ofertas|melhores|preco|entrar)-[a-z0-9-]+\.html$/.test(arquivo) && !resultado.paginas.includes(arquivo)) unlinkSync(join(b.pasta, arquivo));
  }

  writeFileSync(join(b.pasta, 'estilo.css'), ESTILO, 'utf8');
  writeFileSync(join(b.pasta, '.nojekyll'), '', 'utf8');
  if (b.url) {
    const endereco = (arquivo: string) => `${b.url}/${arquivo === 'index.html' ? '' : arquivo}`;
    // No mapa só vai o que interessa a quem pesquisa: sem a busca interna, os posts vencidos e as páginas de preço paradas.
    const alteracao = new Map<string, number>([...posts, ...guias, ...precos].map((p) => [p.arquivo, p.atualizadoEm]));
    const fora = new Set(['404.html', 'busca.html', 'grupo.html', 'arquivo.html', ...resultado.paginas.filter((p) => p.startsWith('entrar')), ...posts.filter((p) => !postNaBusca(p, agora)).map((p) => p.arquivo), ...precos.filter((p) => !vaiParaABusca(p, hoje)).map((p) => p.arquivo)]);
    const noMapa = resultado.paginas.filter((a) => !fora.has(a));
    // Data só onde ela é verdadeira: dizer "mudou agora" em tudo, toda hora, faz o Google ignorar a data do site inteiro.
    const urls = noMapa.map((a) => `  <url><loc>${esc(endereco(a))}</loc>${alteracao.has(a) ? `<lastmod>${new Date(alteracao.get(a)!).toISOString()}</lastmod>` : ''}</url>`);
    writeFileSync(join(b.pasta, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join('\n')}\n</urlset>\n`, 'utf8');
    writeFileSync(join(b.pasta, 'robots.txt'), `User-agent: *\nAllow: /\nSitemap: ${b.url}/sitemap.xml\n`, 'utf8');
    resultado.enderecos = noMapa.map((a) => ({ url: endereco(a), alteradoEm: alteracao.get(a) ?? agora.getTime() }));
    // Para as IAs: um resumo do site em Markdown. Para o IndexNow: o arquivo com a chave, que prova que o site é nosso.
    writeFileSync(
      join(b.pasta, 'llms.txt'),
      llmsTxt(
        config,
        guias.map((g) => ({ titulo: g.titulo, url: endereco(g.arquivo), nota: `${g.dados.itens.length} produtos comparados` })),
        posts.filter((p) => p.dia === hoje).map((p) => ({ titulo: p.titulo, url: endereco(p.arquivo) })),
        // O arquivo das IAs é um resumo: até 100 produtos, os de marca e modelo primeiro.
        precos.filter((p) => p.analise && vaiParaABusca(p, hoje)).sort((x, y) => identidadeDoTitulo(y.nome) - identidadeDoTitulo(x.nome)).slice(0, 100).map((p) => ({ titulo: p.nome, url: endereco(p.arquivo), nota: `${formatarPreco(p.analise!.atual)} em ${dataBr(p.vistoEm)} (normal ${formatarPreco(p.analise!.normal)}, menor ${formatarPreco(p.analise!.menor)} em ${p.analise!.dias} dias registrados)` })),
      ),
      'utf8',
    );
    if (b.indexnow) {
      const chave = chaveDoIndexNow(b.url);
      writeFileSync(join(b.pasta, `${chave}.txt`), chave, 'utf8');
    }
    const itensDoFeed = posts.slice(0, 30).map((p) => `  <item><title>${esc(p.titulo)}</title><link>${esc(endereco(p.arquivo))}</link><guid>${esc(endereco(p.arquivo))}</guid><pubDate>${new Date(p.atualizadoEm).toUTCString()}</pubDate><description>${esc(encurtar(p.dados.intro, 300))}</description></item>`);
    writeFileSync(join(b.pasta, 'feed.xml'), `<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0"><channel>\n  <title>${esc(b.nome)}</title><link>${esc(`${b.url}/`)}</link><description>${esc(`${b.nome}: ofertas do dia`)}</description><language>pt-BR</language>\n${itensDoFeed.join('\n')}\n</channel></rss>\n`, 'utf8');
  } else {
    resultado.avisos.push('BLOG_URL está vazio: o sitemap e o feed não foram criados. Preencha depois de publicar.');
  }

  resultado.gerou = true;
  resultado.postsNoAr = posts.length;
  resultado.guias = guias.length;
  resultado.produtos = new Set(posts.filter((p) => p.dia === hoje).flatMap((p) => p.dados.itens.map(idDe))).size;

  if (b.publicar === 'git') {
    try {
      resultado.publicacao = await publicarComGit(b.pasta, `Atualiza ofertas (${dataEHora(agora.getTime())})`);
    } catch (e) {
      resultado.avisos.push((e as Error).message);
    }
  }
  return resultado;
}
