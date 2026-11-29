import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Banco } from './db.ts';
import { reservarNumerosDosAgendados } from './agendados.ts';
import type { Config } from './config.ts';
import type { OfertaAvaliada } from './types.ts';
import { formatarPreco } from './mensagem.ts';
import { FONTES, ICONE, estiloDaMarca, nomeDaMarca, simbolo } from './marca.ts';

/** Quantas horas para trás a página "link da bio" olha, e quantas ofertas mostra no máximo. */
export const HORAS_DA_BIO = 48;
/** Quantas ofertas a página guarda (para a busca achar mais) e quantas aparecem antes de alguém digitar. */
export const MAXIMO_NA_BIO = 60;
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

/** Ofertas postadas nas últimas horas, sem repetir produto, as mais recentes primeiro. */
export function ofertasDaBio(banco: Banco, agora: Date): OfertaAvaliada[] {
  const vistos = new Set<string>();
  const lista: OfertaAvaliada[] = [];
  for (const l of banco.socialRecentes(HORAS_DA_BIO, 200, agora)) {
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
  return lista.slice(0, MAXIMO_NA_BIO);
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
  // O canal do Telegram é o destino principal: quem entra recebe cada oferta na hora, sem depender do Instagram.
  const chamada = telegram
    ? `<section class="chamada">
    <p class="chamada-titulo">As melhores ofertas chegam primeiro no Telegram</p>
    <p class="chamada-texto">Entre no canal grátis e receba o aviso na hora. Os preços baixos costumam acabar rápido.</p>
    <a class="botao telegram" href="${esc(telegram)}" target="_blank" rel="noopener">Entrar no canal do Telegram</a>
    <p class="chamada-mini">Grátis. Você pode sair quando quiser.</p>
  </section>`
    : '';
  const chamadaFinal = telegram
    ? `<a class="botao telegram fim" href="${esc(telegram)}" target="_blank" rel="noopener">Quero receber as ofertas no Telegram</a>`
    : '';
  const whatsapp = https(config.blog.whatsappLink);
  // O canal do WhatsApp (BLOG_WHATSAPP) e, se houver, o grupo (um link chat.whatsapp.com em WHATSAPP_DESTINOS).
  const grupo = https(config.whatsapp.destinos.find((d) => /chat\.whatsapp\.com\//i.test(d)));
  const botaoWhatsapp = [whatsapp ? `<a class="botao whatsapp" href="${esc(whatsapp)}" target="_blank" rel="noopener">Receber no WhatsApp (canal)</a>` : '', grupo ? `<a class="botao whatsapp" href="${esc(grupo)}" target="_blank" rel="noopener">Entrar no grupo do WhatsApp</a>` : ''].filter(Boolean).join('\n  ');
  const botoes: string[] = [];
  if (blog) botoes.push(`<a class="botao blog" href="${esc(blog)}">Ver o blog com guias de compra</a>`);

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
<style>
:root{color-scheme:dark;--fundo:#0E0E10;--bg:#0E0E10;--card:#17171B;--tx:#fff;--mut:#A9A9B3;--bd:#2A2A31;--cor:#FFD60A;--cor2:#FFD60A;--ok:#4cd694;--okbg:#10281e;--lar:#FFD60A;--tg:#2AABEE}
${estiloDaMarca()}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--tx);font:16px/1.45 Barlow,system-ui,-apple-system,Segoe UI,Roboto,sans-serif;background:radial-gradient(520px 320px at 50% -80px,rgba(255,214,10,.22),transparent 70%) no-repeat var(--bg)}
main{max-width:520px;margin:0 auto;padding:10px 16px 48px}
/* Cabeçalho numa linha só: no celular, quem chega precisa ver logo a caixa do número. */
.marca{display:flex;align-items:center;justify-content:center;gap:6px;margin:0 0 10px}.logo{display:block;flex:none}
h1{font-size:26px;margin:0;font-weight:400}
.botao{display:flex;align-items:center;justify-content:center;text-align:center;text-decoration:none;font-weight:800;font-size:14px;padding:10px 12px;border-radius:12px;margin:0 0 7px;box-shadow:0 6px 18px rgba(16,24,40,.12)}
.botao.telegram{background:var(--tg);color:#041018}
.botao.blog{background:var(--cor);color:#0E0E10}
.botao.whatsapp{background:#25D366;color:#06120A}
.chamada{background:var(--card);border:1px solid var(--bd);border-radius:16px;padding:11px 12px;margin:0 0 10px}
.chamada-titulo{font-size:15px;font-weight:800;line-height:1.25;margin:0 0 4px;text-align:center}.chamada-texto{font-size:12px;color:var(--mut);margin:0 0 8px;text-align:center}.chamada-mini{font-size:12px;color:var(--mut);margin:0;text-align:center}
.chamada .botao{margin-bottom:5px}
h2{font-size:16px;margin:14px 0 8px}
ul{list-style:none;margin:0;padding:0}
.oferta{display:flex;gap:12px;background:var(--card);border:1px solid var(--bd);border-radius:16px;padding:12px;margin:0 0 10px}
.oferta img,.semfoto{width:96px;height:96px;object-fit:contain;background:#fff;border-radius:12px;flex:none}
.semfoto{background:var(--bd)}
.info{min-width:0;flex:1}.titulo{margin:0 0 4px;font-size:14px;font-weight:600}
.preco{margin:0 0 8px;font-size:15px}.preco strong{font-size:22px;color:var(--cor2)}.preco s{color:var(--mut);font-size:13px;text-decoration-color:var(--cor)}
.selo{display:inline-block;background:var(--cor);color:#0E0E10;font-size:12px;font-weight:700;padding:1px 7px;border-radius:99px}
.selo.verde{background:var(--okbg);color:var(--ok)}
.ver{display:block;text-align:center;background:var(--lar);color:#0E0E10;text-decoration:none;font-weight:700;font-size:14px;padding:8px 10px;border-radius:10px}
.fim{margin-top:20px}
.busca{margin:0 0 14px}.busca label{display:block;font-weight:700;margin:0 0 6px}.busca input{width:100%;font:inherit;padding:13px 14px;border-radius:12px;border:2px solid var(--bd);background:var(--card);color:var(--tx)}.busca input:focus{outline:none;border-color:var(--cor)}.busca-info{font-size:13px;color:var(--mut);margin:6px 2px 0;min-height:1.2em}
.extra{display:none}.achou .extra{display:flex}.escondido,.achou .escondido{display:none}
.semresultado{background:var(--card);border:1px dashed var(--bd);border-radius:14px;padding:14px;text-align:center;color:var(--mut);font-size:14px}.semresultado.escondido{display:none}.semresultado a{color:var(--cor2);font-weight:700}
.vazio{text-align:center;color:var(--mut)}
.num{display:inline-block;background:var(--cor2);color:#0E0E10;font-size:13px;font-weight:800;padding:2px 10px;border-radius:99px;margin:0 0 6px}.numero{background:var(--cor2);color:#0E0E10;border-radius:20px;padding:18px 14px;margin:0 0 18px;box-shadow:0 10px 30px rgba(255,214,10,.25)}.numero label{display:block;font-size:17px;line-height:1.35;text-align:center;margin:0 0 12px}.numero label strong{display:block;font-size:22px;font-weight:800}.numero input{width:100%;font:inherit;font-size:30px;font-weight:800;text-align:center;padding:14px;border-radius:14px;border:4px solid #0E0E10;background:#fff;color:#0E0E10}.numero input::placeholder{font-size:17px;font-weight:600;color:#6b6b75}.numero input:focus{outline:4px solid #fff}.numero .oferta .ver{background:#FFD60A}.numero .oferta{margin:12px 0 0}.numero .nao{color:#0E0E10;font-weight:700;text-align:center;margin:10px 0 0;font-size:14px}
#achou .oferta .titulo{color:#fff}
.nota{color:var(--mut);font-size:12px;text-align:center;margin-top:22px}
</style>
</head>
<body>
<main>
  <header class="marca">
    ${simbolo(34)}
    <h1>${nomeDaMarca(esc(nome))}</h1>
  </header>
  ${porNumero.html}
  ${chamada}
  ${botaoWhatsapp}
  ${botoes.join('\n  ')}
  <h2>Ofertas em destaque</h2>
  ${cartoes ? buscador : ''}
  ${cartoes ? `<ul id="lista">\n${cartoes}\n</ul>` : vazio}
  ${cartoes ? semResultado : ''}
  ${chamadaFinal}
  <p class="nota">Publi: os links são de afiliado e o site pode ganhar uma comissão, sem custo extra para você. Preços e estoque podem mudar a qualquer momento. Atualizado em ${esc(atualizado)}.</p>
</main>
${porNumero.script}
<script>
(function(){
  var q=document.getElementById('q'),lista=document.getElementById('lista'),box=document.getElementById('busca');
  if(!q||!lista)return;
  box.hidden=false;
  var info=document.getElementById('info'),nada=document.getElementById('nada'),itens=[].slice.call(lista.children);
  function limpar(s){return s.normalize('NFD').replace(/[\\u0300-\\u036f]/g,'').toLowerCase().trim();}
  function filtrar(){
    var termos=limpar(q.value).split(/\\s+/).filter(Boolean),achados=0;
    lista.className=termos.length?'achou':'';
    itens.forEach(function(li){
      var ok=termos.every(function(t){return (li.getAttribute('data-b')||'').indexOf(t)>-1;});
      li.classList.toggle('escondido',!ok);if(ok)achados++;
    });
    nada.classList.toggle('escondido',!(termos.length&&!achados));
    info.textContent=termos.length&&achados?achados+(achados===1?' oferta encontrada':' ofertas encontradas'):'';
  }
  q.addEventListener('input',filtrar);
})();
</script>
</body>
</html>
`;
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
