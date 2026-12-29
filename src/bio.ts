import { scriptDoContador } from './contador.ts';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { horasDeHoje, type Banco } from './db.ts';
import { semRepetidos } from './parecidos.ts';
import { reservarNumerosDosAgendados } from './agendados.ts';
import { destinosAbertos, type Config } from './config.ts';
import type { OfertaAvaliada } from './types.ts';
import { formatarPreco } from './mensagem.ts';
import { ESTILO_DA_BARRA, barraDoCelular } from './barra.ts';
import { FONTES, ICONE, estiloDaMarca, nomeDaMarca, simbolo } from './marca.ts';

/** Teto de segurança de ofertas na página (o dia normal fica bem abaixo disso) e quantas aparecem em cada página. */
export const MAXIMO_NA_BIO = 600;
export const MOSTRAR_NA_BIO = 12;

const NOME_DA_LOJA: Record<string, string> = { shopee: 'Shopee', mercadolivre: 'Mercado Livre', amazon: 'Amazon' };

function esc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

/** Sem acento e em minúsculas, para a busca achar "tênis" digitando "tenis". */
function semAcento(s: string): string {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

function https(url: string | undefined): string | undefined {
  return url && /^https:\/\//i.test(url) ? url : undefined;
}

/** Ofertas postadas hoje (ou nas últimas `horas`), sem repetir anúncio, as mais recentes primeiro (no máximo `maximo`). */
export function ofertasDaBio(banco: Banco, agora: Date, horas = horasDeHoje(agora), maximo = MAXIMO_NA_BIO): OfertaAvaliada[] {
  const vistos = new Set<string>();
  const lista: OfertaAvaliada[] = [];
  for (const l of banco.socialRecentes(horas, maximo * 3, agora)) {
    let o: OfertaAvaliada;
    try {
      o = JSON.parse(l.dados) as OfertaAvaliada;
    } catch {
      continue;
    }
    const id = `${o.loja}:${o.idProduto}`;
    if (vistos.has(id) || !https(o.link)) continue;
    vistos.add(id);
    lista.push(o);
  }
  // As mais recentes primeiro (a lista já chega do mais novo para o mais antigo): a página muda a cada rodada e mostra o que acabou de sair.
  return semRepetidos(lista, true).slice(0, maximo);
}

export interface OfertaNumerada {
  numero: number;
  titulo: string;
  link: string;
  imagem?: string;
  loja?: string;
}

/**
 * A caixa "digite o número da oferta" (o número que vai na legenda e no fim do vídeo). Roda no próprio aparelho: os dados vão na página e o
 * resultado é montado com textContent, sem inserir HTML. Aceita também bio.html?n=247. Sem ofertas numeradas, não aparece nada.
 */
function blocoDoNumero(numeradas: OfertaNumerada[]): { html: string; script: string } {
  const validas = numeradas.filter((o) => https(o.link));
  if (!validas.length) return { html: '', script: '' };
  const dados = Object.fromEntries(validas.map((o) => [o.numero, [o.titulo.length > 90 ? `${o.titulo.slice(0, 87).trimEnd()}…` : o.titulo, o.link, https(o.imagem) ?? '', NOME_DA_LOJA[o.loja ?? ''] ?? '']]));
  // "<" vira a sequencia barra-u003c (que o JavaScript le como "<"): um titulo nunca consegue fechar a tag script.
  const json = JSON.stringify(dados).replace(/</g, '\\u003c');
  const html = `<section class="numero" id="numero">
    <label for="n">Viu um post ou vídeo? <strong>Digite aqui o número da oferta</strong> 👇</label>
    <input id="n" type="text" inputmode="numeric" pattern="[0-9]*" maxlength="7" placeholder="toque e digite (ex.: ${validas[0]!.numero})" autocomplete="off" enterkeyhint="search">
    <div id="achou" aria-live="polite"></div>
  </section>`;
  const script = `<script>
(function(){
  var dados=${json};
  var campo=document.getElementById('n'),saida=document.getElementById('achou');
  if(!campo||!saida)return;
  var completa=false;
  function el(tag,classe,texto){var e=document.createElement(tag);if(classe)e.className=classe;if(texto)e.textContent=texto;return e;}
  function mostrar(){
    var num=campo.value.replace(/\D/g,'');
    saida.textContent='';
    if(num.length<3)return;
    var o=Object.prototype.hasOwnProperty.call(dados,num)?dados[num]:null;
    if(!o&&!completa&&window.fetch){completa=true;fetch('numeros.json').then(function(r){return r.ok?r.json():{};}).then(function(d){Object.keys(d).forEach(function(n){if(!dados[n])dados[n]=[d[n][0],d[n][1],'',d[n][2]];});mostrar();}).catch(function(){});return;}
    if(!o){saida.appendChild(el('p','nao','Não achei a oferta nº '+num+'. Confira o número no post.'));return;}
    var card=el('div','oferta');
    if(o[2]){var img=el('img');img.src=o[2];img.alt='';img.width=96;img.height=96;img.referrerPolicy='no-referrer';card.appendChild(img);}
    var info=el('div','info');
    info.appendChild(el('p','titulo','Oferta nº '+num+' · '+o[0]));
    var a=el('a','ver','Ver oferta'+(o[3]?' · '+o[3]:''));a.href=o[1];a.target='_blank';a.rel='sponsored nofollow noopener';
    info.appendChild(a);card.appendChild(info);saida.appendChild(card);
  }
  campo.addEventListener('input',mostrar);
  var m=/[?&]n=([0-9]{3,7})/.exec(location.search);
  if(m){campo.value=m[1];mostrar();}
})();
</script>`;
  return { html, script };
}

/** Página para o link da bio do Instagram/TikTok: leve, em coluna única, com botões grandes. */
export function paginaDaBio(ofertas: OfertaAvaliada[], config: Config, agora: Date, numeradas: OfertaNumerada[] = []): string {
  const nome = config.blog.nome;
  const porNumero = blocoDoNumero(numeradas);
  const blog = https(config.blog.url ? `${config.blog.url}/` : undefined);
  const telegram = https(config.blog.telegramLink);
  const chamadaFinal = telegram
    ? `<a class="botao telegram fim" href="${esc(telegram)}" target="_blank" rel="noopener">Quero receber as ofertas no Telegram</a>`
    : '';
  const whatsapp = https(config.blog.whatsappLink);
  // O canal do WhatsApp (BLOG_WHATSAPP) e, se houver, o grupo (um link chat.whatsapp.com em WHATSAPP_DESTINOS).
  const grupo = https(destinosAbertos(config).find((d) => /chat\.whatsapp\.com\//i.test(d)));
  // No topo, os dois canais lado a lado, pequenos. O Telegram vem primeiro: é nele que as ofertas chegam primeiro.
  const atalhos = [
    telegram ? `<a class="botao telegram" href="${esc(telegram)}" target="_blank" rel="noopener">Telegram<small>⚡ ofertas chegam primeiro</small></a>` : '',
    whatsapp ? `<a class="botao whatsapp" href="${esc(whatsapp)}" target="_blank" rel="noopener">WhatsApp<small>canal de ofertas</small></a>` : '',
  ].filter(Boolean).join('\n    ');
  // No fim da lista: o grupo, o convite do Telegram e o blog.
  const rodape = [
    grupo ? `<a class="botao whatsapp" href="${esc(grupo)}" target="_blank" rel="noopener">Entrar no grupo do WhatsApp</a>` : '',
    blog && config.whatsapp.rotas.length ? `<a class="botao whatsapp" href="${esc(blog)}grupos.html">Escolher um grupo por assunto</a>` : '',
    chamadaFinal,
    blog ? `<a class="botao blog" href="${esc(blog)}">Ver o blog com guias de compra</a>` : '',
  ].filter(Boolean).join('\n    ');

  const cartoes = ofertas
    .map((o, i) => {
      const img = https(o.imagem);
      const loja = NOME_DA_LOJA[o.loja] ?? o.loja;
      const de = o.precoOriginal && o.precoOriginal > o.preco ? `<s>${esc(formatarPreco(o.precoOriginal))}</s> ` : '';
      const desc = o.desconto && o.desconto > 0 ? `<span class="selo">-${Math.round(o.desconto)}%</span>` : '';
      const frete = o.freteGratis ? '<span class="selo verde">Frete grátis</span>' : '';
      const numero = numeradas.find((n) => n.link === o.link)?.numero;
      const busca = semAcento(`${o.titulo} ${loja}${numero ? ` ${numero}` : ''}`);
      return `<li class="oferta${i >= MOSTRAR_NA_BIO ? ' extra' : ''}" data-b="${esc(busca)}">
  ${img ? `<img src="${esc(img)}" alt="" width="96" height="96" loading="lazy" decoding="async" referrerpolicy="no-referrer">` : '<div class="semfoto"></div>'}
  <div class="info">
    ${numero ? `<span class="num">Oferta nº ${numero}</span>` : ''}
    <p class="titulo">${esc(o.titulo.length > 80 ? `${o.titulo.slice(0, 77).trimEnd()}…` : o.titulo)}</p>
    <p class="preco">${de}<strong>${esc(formatarPreco(o.preco))}</strong> ${desc} ${frete}</p>
    <a class="ver" href="${esc(o.link)}" target="_blank" rel="sponsored nofollow noopener">Ver oferta ${o.loja === 'mercadolivre' ? 'no' : 'na'} ${esc(loja)}</a>
  </div>
</li>`;
    })
    .join('\n');

  // Busca no próprio aparelho: sem servidor e sem JavaScript de terceiros. Sem JavaScript a caixa nem aparece e a lista segue normal.
  const buscador = `<div class="busca" id="busca" hidden>
    <label for="q">Ou procure pelo nome do produto</label>
    <input id="q" type="search" placeholder="Digite o produto (ex.: air fryer, fone, tênis)" autocomplete="off" enterkeyhint="search">
    <p class="busca-info" id="info" aria-live="polite"></p>
  </div>`;
  const semResultado = `<div class="semresultado escondido" id="nada">Não achei esse produto nas ofertas de agora.${blog ? ` Veja os <a href="${esc(blog)}">guias do blog</a>` : ''}${telegram ? ` ou entre no <a href="${esc(telegram)}" target="_blank" rel="noopener">canal do Telegram</a>: avisamos quando aparecer.` : '.'}</div>`;
  const vazio ='<p class="vazio">As ofertas de hoje estão chegando. Volte em alguns minutos.</p>';
  const atualizado = new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short' }).format(agora).replace(',', ' às');
  return `<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, follow">
<meta name="theme-color" content="#0E0E10">
<link rel="icon" href="${ICONE}">
${FONTES}
<title>${esc(nome)}: ofertas de hoje</title>
${blog ? `<meta property="og:title" content="${esc(`${nome}: todas as ofertas de hoje`)}">
<meta property="og:description" content="${esc(`${ofertas.length} ofertas com preço, em páginas e com busca.`)}">
<meta property="og:image" content="${esc(`${blog}${ARQUIVO_DO_BANNER_DA_BIO}?v=${Math.floor(agora.getTime() / 3_600_000)}`)}">
<meta property="og:image:width" content="1280"><meta property="og:image:height" content="720">
<meta name="twitter:card" content="summary_large_image">` : ''}
<style>
:root{color-scheme:light;--fundo:#0E0E10;--bg:#F3F3F5;--card:#fff;--tx:#121214;--mut:#5A5A65;--bd:#E2E2E8;--cor:#FFD60A;--cor2:#FFD60A;--ok:#0B7A43;--okbg:#E0F5E9;--cartao:#fff;--borda:#E2E2E8;--suave:#5A5A65;--cor-texto:#0E0E10;--lar:#FFD60A;--tg:#2AABEE}
${estiloDaMarca()}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--tx);font:16px/1.45 Barlow,system-ui,-apple-system,Segoe UI,Roboto,sans-serif}
main{max-width:520px;margin:0 auto;padding:0 16px 48px}
/* Cabeçalho numa linha só: no celular, quem chega precisa ver logo a caixa do número. */
.marca{display:flex;align-items:center;justify-content:center;gap:6px;margin:0 -16px 14px;padding:12px 16px;background:#0E0E10;color:#fff}.logo{display:block;flex:none}
h1{font-size:26px;margin:0;font-weight:400}
.botao{display:flex;align-items:center;justify-content:center;text-align:center;text-decoration:none;font-weight:800;font-size:14px;padding:10px 12px;border-radius:12px;margin:0 0 7px;box-shadow:0 6px 18px rgba(16,24,40,.12)}
.botao.telegram{background:var(--tg);color:#041018}
.botao.blog{background:var(--cor);color:#0E0E10}
.botao.whatsapp{background:#25D366;color:#06120A}
.atalhos{display:grid;grid-auto-flow:column;grid-auto-columns:1fr;gap:8px;margin:0 0 12px}.atalhos .botao{margin:0;flex-direction:column;font-size:15px;line-height:1.2;padding:8px 6px}.atalhos small{display:block;font-size:11px;font-weight:700}
h2{font-size:16px;margin:14px 0 8px}
ul{list-style:none;margin:0;padding:0}
.oferta{display:flex;gap:12px;background:var(--card);border:1px solid var(--bd);border-radius:16px;padding:12px;margin:0 0 10px}
.oferta img,.semfoto{width:96px;height:96px;object-fit:contain;background:#fff;border-radius:12px;flex:none}
.semfoto{background:var(--bd)}
.info{min-width:0;flex:1}.titulo{margin:0 0 4px;font-size:14px;font-weight:600}
.preco{margin:0 0 8px;font-size:15px}.preco strong{display:inline-block;font:italic 900 25px/1 "Barlow Condensed","Arial Narrow",Impact,sans-serif;color:#0E0E10;background:radial-gradient(circle at 12px 50%,#fff 3px,transparent 3.5px),var(--cor);padding:6px 11px 6px 22px;clip-path:polygon(10px 0,100% 0,100% 100%,10px 100%,0 50%)}.preco s{color:var(--mut);font-size:13px}
.selo{display:inline-block;background:var(--ok);color:#fff;font-size:12px;font-weight:700;padding:1px 7px;border-radius:99px}
.selo.verde{background:var(--okbg);color:var(--ok)}
.ver{display:block;text-align:center;background:#121214;color:#fff;text-decoration:none;font-weight:700;font-size:14px;padding:8px 10px;border-radius:10px}
.fim{margin-top:20px}
.busca{margin:0 0 14px}.busca label{display:block;font-weight:700;margin:0 0 6px}.busca input{width:100%;font:inherit;padding:13px 14px;border-radius:12px;border:2px solid var(--bd);background:var(--card);color:var(--tx)}.busca input:focus{outline:3px solid var(--cor);border-color:var(--tx)}.busca-info{font-size:13px;color:var(--mut);margin:6px 2px 0;min-height:1.2em}
.extra{display:none}.achou .extra{display:flex}.escondido,.achou .escondido{display:none}
.semresultado{background:var(--card);border:1px dashed var(--bd);border-radius:14px;padding:14px;text-align:center;color:var(--mut);font-size:14px}.semresultado.escondido{display:none}.semresultado a{color:#B80500;font-weight:700}
.vazio{text-align:center;color:var(--mut)}
.total{color:var(--mut);font-weight:600}
.paginas{display:flex;flex-wrap:wrap;justify-content:center;align-items:center;gap:6px;margin:6px 0 4px}.paginas button{font:inherit;font-weight:800;font-size:15px;min-width:42px;height:42px;padding:0 10px;border-radius:10px;border:2px solid var(--bd);background:var(--card);color:var(--tx);cursor:pointer}.paginas button[aria-current="page"]{background:var(--cor);border-color:var(--cor);color:#0E0E10}.paginas button:disabled{opacity:.35;cursor:default}.paginas .ret{color:var(--mut);padding:0 2px}.paginas .pag-info{flex-basis:100%;text-align:center;color:var(--mut);font-size:13px;margin:2px 0 0}
.num{display:inline-block;background:var(--cor2);color:#0E0E10;font-size:13px;font-weight:800;padding:2px 10px;border-radius:99px;margin:0 0 6px}.numero{background:var(--cor2);color:#0E0E10;border-radius:20px;padding:18px 14px;margin:0 0 18px;box-shadow:0 10px 30px rgba(255,214,10,.25)}.numero label{display:block;font-size:17px;line-height:1.35;text-align:center;margin:0 0 12px}.numero label strong{display:block;font-size:22px;font-weight:800}.numero input{width:100%;font:inherit;font-size:30px;font-weight:800;text-align:center;padding:14px;border-radius:14px;border:4px solid #0E0E10;background:#fff;color:#0E0E10}.numero input::placeholder{font-size:17px;font-weight:600;color:#6b6b75}.numero input:focus{outline:4px solid #fff}.numero .oferta .ver{background:#FFD60A}.numero .oferta{margin:12px 0 0}.numero .nao{color:#0E0E10;font-weight:700;text-align:center;margin:10px 0 0;font-size:14px}
.nota{color:var(--mut);font-size:12px;text-align:center;margin-top:22px}
${ESTILO_DA_BARRA}
</style>
</head>
<body>
<main>
  <header class="marca">
    ${simbolo(34)}
    <h1>${nomeDaMarca(esc(nome))}</h1>
  </header>
  ${porNumero.html}
  ${atalhos ? `<nav class="atalhos" aria-label="Receber as ofertas">
    ${atalhos}
  </nav>` : ''}
  ${cartoes ? buscador : ''}
  <h2>${cartoes ? `Todas as ofertas de hoje <span class="total">(${ofertas.length})</span>` : 'Ofertas de hoje'}</h2>
  ${cartoes ? `<ul id="lista">
${cartoes}
</ul>` : vazio}
  ${cartoes ? semResultado : ''}
  ${cartoes ? `<nav class="paginas" id="paginas" aria-label="Páginas de ofertas" hidden></nav>` : ''}
  ${rodape ? `<div class="fim">
    ${rodape}
  </div>` : ''}
  <p class="nota">Publi: os links são de afiliado e o site pode ganhar uma comissão, sem custo extra para você. Preços e estoque podem mudar a qualquer momento. Atualizado em ${esc(atualizado)}.</p>
</main>
${blog ? barraDoCelular(config, 'bio.html', { precos: true, guias: true }) : ''}
${porNumero.script}
<script>
(function(){
  var q=document.getElementById('q'),lista=document.getElementById('lista'),box=document.getElementById('busca'),nav=document.getElementById('paginas');
  if(!q||!lista)return;
  box.hidden=false;
  var POR=${MOSTRAR_NA_BIO},pagina=1;
  var info=document.getElementById('info'),nada=document.getElementById('nada'),itens=[].slice.call(lista.children);
  // Com JavaScript, quem decide o que aparece é a paginação: sai a classe "extra" (que, sem JavaScript, deixa só a 1ª página à mostra).
  itens.forEach(function(li){li.classList.remove('extra');});
  function limpar(s){return s.normalize('NFD').replace(/[\\u0300-\\u036f]/g,'').toLowerCase().trim();}
  function botao(texto,destino,atual,rotulo){
    var b=document.createElement('button');b.type='button';b.textContent=texto;
    if(rotulo)b.setAttribute('aria-label',rotulo);
    if(atual)b.setAttribute('aria-current','page');
    if(destino===null)b.disabled=true;else b.addEventListener('click',function(){ir(destino);});
    return b;
  }
  function numeros(total){
    var lista=[1],ini=Math.max(2,pagina-1),fim=Math.min(total-1,pagina+1);
    if(pagina<=3)fim=Math.min(total-1,4);
    if(pagina>=total-2)ini=Math.max(2,total-3);
    // "…" só quando pula 2 ou mais páginas; se pula uma só, mostra o número dela.
    if(ini===3)ini=2;else if(ini>3)lista.push(0);
    if(fim===total-2)fim=total-1;
    for(var i=ini;i<=fim;i++)lista.push(i);
    if(fim<total-1)lista.push(0);
    if(total>1)lista.push(total);
    return lista;
  }
  function mostrar(){
    var termos=limpar(q.value).split(/\\s+/).filter(Boolean),achados=[];
    itens.forEach(function(li){
      var ok=termos.every(function(t){return (li.getAttribute('data-b')||'').indexOf(t)>-1;});
      if(ok)achados.push(li);
    });
    var total=Math.max(1,Math.ceil(achados.length/POR));
    if(pagina>total)pagina=total;
    var de=(pagina-1)*POR,ate=de+POR;
    itens.forEach(function(li){li.classList.add('escondido');});
    achados.forEach(function(li,i){if(i>=de&&i<ate)li.classList.remove('escondido');});
    nada.classList.toggle('escondido',!(termos.length&&!achados.length));
    info.textContent=termos.length&&achados.length?achados.length+(achados.length===1?' oferta encontrada':' ofertas encontradas'):'';
    if(!nav)return;
    nav.textContent='';
    nav.hidden=total<2;
    if(total<2)return;
    nav.appendChild(botao('‹',pagina>1?pagina-1:null,false,'Página anterior'));
    numeros(total).forEach(function(n){
      if(n===0){var r=document.createElement('span');r.className='ret';r.textContent='…';nav.appendChild(r);}
      else nav.appendChild(botao(String(n),n,n===pagina,'Página '+n));
    });
    nav.appendChild(botao('Próxima ›',pagina<total?pagina+1:null,false,'Próxima página'));
    var p=document.createElement('p');p.className='pag-info';
    p.textContent='Página '+pagina+' de '+total+' · ofertas '+(de+1)+' a '+Math.min(ate,achados.length)+' de '+achados.length;
    nav.appendChild(p);
  }
  function ir(n){
    pagina=n;mostrar();
    if(lista.scrollIntoView)lista.scrollIntoView({behavior:'smooth',block:'start'});
  }
  q.addEventListener('input',function(){pagina=1;mostrar();});
  mostrar();
})();
</script>
${scriptDoContador(config.blog.contador, config.blog.url)}</body>
</html>
`;
}

/** Nome do banner da página da bio, refeito a cada rodada na pasta do blog (vai na mensagem "perdeu alguma oferta?" e na prévia do link). */
export const ARQUIVO_DO_BANNER_DA_BIO = 'bio-ofertas.png';

/** Onde ficam os produtos dos últimos banners (os 16 mais recentes), para o próximo mostrar outros. */
const CHAVE_DOS_RECENTES_DO_BANNER = 'bio:banner:recentes';

/** Quantas horas para trás o banner procura primeiro: as ofertas mais novas, para ele mudar ao longo do dia. */
export const HORAS_DO_BANNER = 3;

/**
 * As 4 ofertas do banner. Primeiro as das últimas HORAS_DO_BANNER horas (o banner acompanha o que acabou de sair); se faltar, completa
 * com as do resto do dia. Em cada grupo, as mais chamativas: maior desconto confiável (até 80%; "de" inflado não conta), com um
 * empurrão para as muito vendidas e bem avaliadas. Nunca duas da mesma categoria enquanto houver opção.
 */
export function escolherParaOBanner<T extends { o: OfertaAvaliada; criadoEm: number }>(candidatos: T[], agora: Date, descontoDe: (o: OfertaAvaliada) => number, recentes: string[] = []): Array<T & { d: number }> {
  // As que apareceram nos últimos banners ficam de fora (se sobrar o bastante): a cada rodada o banner mostra produtos diferentes.
  const usados = new Set(recentes);
  const novos = candidatos.filter((c) => !usados.has(`${c.o.loja}:${c.o.idProduto}`));
  const comNota = (novos.length >= 4 ? novos : candidatos).map((c) => {
    const d = c.o.precoOriginal && c.o.precoOriginal > c.o.preco && descontoDe(c.o) <= 80 ? descontoDe(c.o) : 0;
    const pontos = d + (c.o.vendas && c.o.vendas >= 1000 ? 8 : 0) + (c.o.nota && c.o.nota >= 4.7 ? 4 : 0);
    return { ...c, d, pontos };
  });
  const limite = agora.getTime() - HORAS_DO_BANNER * 3_600_000;
  const ordenar = (lista: typeof comNota) => [...lista].sort((a, b) => b.pontos - a.pontos || b.criadoEm - a.criadoEm);
  const escolhidas: typeof comNota = [];
  const categorias = new Set<string>();
  for (const grupo of [ordenar(comNota.filter((c) => c.criadoEm >= limite)), ordenar(comNota.filter((c) => c.criadoEm < limite))]) {
    for (const c of grupo) if (escolhidas.length < 4 && !categorias.has(c.o.categoria)) (escolhidas.push(c), categorias.add(c.o.categoria));
    for (const c of grupo) if (escolhidas.length < 4 && !escolhidas.includes(c)) escolhidas.push(c);
  }
  return escolhidas;
}

/**
 * Grava blog/bio-ofertas.png: a pergunta, quantas ofertas saíram hoje e 4 ofertas recentes e chamativas, com foto e preço.
 * Devolve false se o conversor de imagens faltar (a mensagem então usa o banner fixo).
 */
export async function gravarBannerDaBio(banco: Banco, config: Config, agora: Date): Promise<boolean> {
  if (!config.blog.ativo) return false;
  const { renderizarPng, imagemParaPng, descontoParaArte } = await import('./social.ts');
  const { svgDoBannerDaBio } = await import('./moldes.ts');
  const total = ofertasDaBio(banco, agora).length;
  const vistos = new Set<string>();
  const candidatos: Array<{ o: OfertaAvaliada; foto: string; criadoEm: number }> = [];
  for (const l of banco.socialRecentes(horasDeHoje(agora), MAXIMO_NA_BIO * 3, agora)) {
    if (!l.imagem) continue;
    let o: OfertaAvaliada;
    try {
      o = JSON.parse(l.dados) as OfertaAvaliada;
    } catch {
      continue;
    }
    const id = `${o.loja}:${o.idProduto}`;
    if (vistos.has(id) || !https(o.link)) continue;
    vistos.add(id);
    candidatos.push({ o, foto: l.imagem, criadoEm: l.criadoEm });
  }
  let recentes: string[] = [];
  try {
    recentes = JSON.parse(banco.textoSalvo(CHAVE_DOS_RECENTES_DO_BANNER, 1, agora) ?? '[]') as string[];
  } catch {
    recentes = [];
  }
  const escolhidas = escolherParaOBanner(candidatos, agora, descontoParaArte, recentes);
  const ids = escolhidas.map((c) => `${c.o.loja}:${c.o.idProduto}`);
  banco.salvarTexto(CHAVE_DOS_RECENTES_DO_BANNER, JSON.stringify([...ids, ...recentes.filter((r) => !ids.includes(r))].slice(0, 16)), agora);
  const itens = [];
  for (const c of escolhidas) {
    itens.push({ foto: await imagemParaPng(c.foto), preco: formatarPreco(c.o.preco), de: c.d ? formatarPreco(c.o.precoOriginal!) : undefined, desconto: c.d || undefined });
  }
  const png = await renderizarPng(svgDoBannerDaBio(itens, total), 1280);
  if (!png) return false;
  mkdirSync(config.blog.pasta, { recursive: true });
  writeFileSync(join(config.blog.pasta, ARQUIVO_DO_BANNER_DA_BIO), png);
  return true;
}

/** Grava blog/bio.html. Devolve quantas ofertas entraram. */
/** numeros.json: {"247": [título, link, loja]}. O blog lê no próprio aparelho, então o número nunca fica desatualizado. */
export function indiceDosNumeros(numeradas: OfertaNumerada[]): Record<string, [string, string, string]> {
  return Object.fromEntries(numeradas.filter((o) => https(o.link)).map((o) => [String(o.numero), [o.titulo, o.link, NOME_DA_LOJA[o.loja ?? ''] ?? ''] as [string, string, string]]));
}

export function gravarBio(banco: Banco, config: Config, agora: Date): number {
  if (!config.blog.ativo) return 0;
  const ofertas = ofertasDaBio(banco, agora);
  if (config.instagram.codigoNaBio) reservarNumerosDosAgendados(banco, agora);
  if (config.instagram.codigoNaBio) for (const o of [...ofertas].reverse()) banco.numeroDaOferta({ titulo: o.titulo, link: o.link, imagem: o.imagem, loja: o.loja }, agora);
  mkdirSync(config.blog.pasta, { recursive: true });
  // A página leva as 1.500 vistas há menos tempo; numeros.json leva todas (a página busca lá o número que não estiver nela).
  writeFileSync(join(config.blog.pasta, 'bio.html'), paginaDaBio(ofertas, config, agora, banco.ofertasNumeradas()), 'utf8');
  writeFileSync(join(config.blog.pasta, 'numeros.json'), JSON.stringify(indiceDosNumeros(banco.ofertasNumeradas(30_000))), 'utf8');
  return ofertas.length;
}
