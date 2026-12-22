import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Config } from './config.ts';
import { pautasDeDados, type AnaliseDoPreco, type EscolhaDeDados } from './dados.ts';
import { diaDe, horaDe, type Banco } from './db.ts';
import { formatarVendas } from './mensagem.ts';
import { esc, marca, MARCA } from './moldes.ts';
import { baixarImagemComoDataUri, reduzirFoto, renderizarPng, tituloParaArte, type Fetch } from './social.ts';
import type { OfertaAvaliada } from './types.ts';

/**
 * Stories de dados (INSTAGRAM_STORIES_DE_DADOS_HORAS): cinco quadros que se revezam, cada um com o seu visual, no lugar da foto de produto
 * com a mesma moldura todo dia. Tudo sai do histórico de preços do robô, e o preço vem sempre com a hora em que foi conferido.
 *   grafico = o preço dia a dia e o veredito;     quedas = as 3 maiores quedas de hoje;   recibo = o desconto do anúncio conferido;
 *   duelo   = dois anúncios parecidos comparados;  espera = um produto que hoje está acima do preço normal.
 */
export type TipoDeStory = 'grafico' | 'quedas' | 'recibo' | 'duelo' | 'espera';
export const TIPOS_DE_STORY: TipoDeStory[] = ['grafico', 'quedas', 'recibo', 'duelo', 'espera'];

type ComAnalise = Extract<EscolhaDeDados, { analise: AnaliseDoPreco }>;
export interface ItemDoStory { escolha: EscolhaDeDados; codigo?: number }
export interface DadosDoStory { tipo: TipoDeStory; itens: ItemDoStory[]; hora: number }

/** Quantas horas depois da hora marcada o Story ainda pode sair. */
const TOLERANCIA = 3;
const DIAS_SEM_REPETIR = 7;
const reais = (n: number) => `R$ ${n.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const pct = (n: number) => `${Math.round(Math.abs(n) * 100)}%`;
const diaCurto = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;

/** Os tipos de cada dia, em rodízio: nunca o mesmo duas vezes no dia, e a combinação muda de um dia para o outro. */
export function tipoDaVez(dia: string, numero: number, porDia: number): TipoDeStory {
  const n = Math.floor(Date.parse(`${dia}T12:00:00Z`) / 86_400_000);
  return TIPOS_DE_STORY[(n * porDia + numero) % TIPOS_DE_STORY.length]!;
}

/** Qual dos horários do dia está valendo agora, ou undefined fora deles. */
export function storyDaVez(config: Config, agora: Date): number | undefined {
  const hora = horaDe(agora);
  const i = config.instagram.storiesDeDadosHoras.findLastIndex((h) => hora >= h && hora < h + TOLERANCIA);
  return i >= 0 ? i : undefined;
}

export const arquivoDoStoryDeDados = (agora: Date, numero: number) => `dados-${diaDe(agora)}-${numero}.png`;
/** O que foi escolhido para aquele horário (a arte é refeita a cada rodada, porque o site também é). */
export const chaveDoStoryDeDados = (agora: Date, numero: number) => `story-dados:${diaDe(agora)}:${numero}`;
/** Marca o Story daquele horário como publicado. */
export const chaveDoStoryPublicado = (agora: Date, numero: number) => `ig-story-dados:${diaDe(agora)}:${numero}`;

const usado = (o: OfertaAvaliada) => `destaque:${o.loja}:${o.idProduto}`;

/** As pautas de um tipo, sem os produtos que já saíram em Reel ou Story nos últimos dias. */
export function pautasDoStory(tipo: TipoDeStory, banco: Banco, config: Config, agora: Date): EscolhaDeDados[] {
  const livres = (t: 'historico' | 'desconto' | 'duelo') => pautasDeDados(t, banco, config, agora).filter((e) => !banco.textoSalvo(usado(e.oferta), DIAS_SEM_REPETIR, agora));
  if (tipo === 'duelo') return livres('duelo');
  if (tipo === 'recibo') return livres('desconto');
  const historico = livres('historico');
  if (tipo === 'espera') return historico.filter((e) => e.veredito.tom === 'ruim');
  return historico.filter((e) => e.veredito.tom === 'bom');
}

// ───────────────────────── Desenho (1080x1920, com o que importa entre 250 e 1650) ─────────────────────────

const T = (x: number, y: number, tamanho: number, cor: string, s: string, extra = '', ancora = 'middle', peso = 700) =>
  `<text x="${x}" y="${y}" font-size="${tamanho}" font-weight="${peso}" fill="${cor}" text-anchor="${ancora}"${extra}>${esc(s)}</text>`;
/** O tamanho da letra que cabe na largura (maiúscula em negrito ocupa uns 0,7 do tamanho). */
const cabe = (s: string, largura: number, maximo: number, fator = 0.68) => Math.min(maximo, Math.floor(largura / (Math.max(1, s.length) * fator)));
const caixa = (x: number, y: number, w: number, h: number, r: number, cor: string, extra = '') => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${cor}"${extra}/>`;
let contador = 0;
/** Foto num quadrado branco de cantos redondos. */
function fotoEm(foto: string | undefined, x: number, y: number, lado: number, r = 32): string {
  const id = `f${++contador}`;
  return `<clipPath id="${id}"><rect x="${x}" y="${y}" width="${lado}" height="${lado}" rx="${r}"/></clipPath>${caixa(x, y, lado, lado, r, '#ffffff')}${foto ? `<image href="${foto}" x="${x}" y="${y}" width="${lado}" height="${lado}" preserveAspectRatio="xMidYMid meet" clip-path="url(#${id})"/>` : ''}`;
}
const carimbo = (cy: number, cor: string, titulo: string, apoio: string, angulo = -3) =>
  `<g transform="rotate(${angulo} 540 ${cy})">${caixa(90, cy - 95, 900, 190, 30, cor, ' stroke="#ffffff" stroke-width="7"')}${T(540, cy + 5, cabe(titulo, 820, 82), '#ffffff', titulo)}${T(540, cy + 62, cabe(apoio, 820, 34, 0.62), '#ffffff', apoio)}</g>`;

/** O pé de todos: o número da oferta, como chegar e o aviso de publicidade. */
function pe(codigo: number | undefined, hora: number, escuro: boolean, frase?: string): string {
  const [forte, fraco] = escuro ? [MARCA.amarelo, '#D5D5DC'] : [MARCA.f1, '#3A3A42'];
  const linha = frase ?? (codigo ? `OFERTA Nº ${codigo}` : 'LINK NA BIO');
  return `${T(540, 1530, cabe(linha, 900, 66), forte, linha)}
${T(540, 1580, 32, fraco, codigo || frase ? 'digite o número no link da bio' : 'toque no link da bio')}
${T(540, 1632, 26, fraco, `Publi · link de afiliado · preço conferido às ${hora}h, pode mudar`)}`;
}
const quadro = (corpo: string) => `<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1920" viewBox="0 0 1080 1920" font-family="Liberation Sans, DejaVu Sans, Arial, Helvetica, sans-serif">\n${corpo}\n</svg>`;
const nomeEm = (o: OfertaAvaliada, largura: number, linhas = 2) => tituloParaArte(o.titulo, largura, linhas);
/** O logo numa pílula escura, para os fundos claros. */
const logo = (y: number, claro: boolean) => `${claro ? caixa(340, y - 52, 400, 78, 39, MARCA.f1) : ''}${marca(540, y, 34, 'centro')}`;

function linhaDoPreco(e: ComAnalise, x: number, y: number, w: number, h: number, cor: string, eixo: string): string {
  const serie = e.serie;
  const { menor, maior, normal } = e.analise;
  const folga = Math.max((maior - menor) * 0.15, maior * 0.02);
  const py = (p: number) => y + h - ((p - (menor - folga)) / (maior - menor + 2 * folga)) * h;
  const px = (i: number) => x + (i / Math.max(1, serie.length - 1)) * w;
  // Em degraus: o preço fica parado até mudar, não desliza de um dia para o outro.
  const pontos = serie.map((d, i) => (i ? `L${px(i).toFixed(1)},${py(serie[i - 1]!.preco).toFixed(1)} ` : 'M') + `${i ? 'L' : ''}${px(i).toFixed(1)},${py(i === serie.length - 1 ? e.analise.atual : d.preco).toFixed(1)}`).join(' ');
  const fim = [px(serie.length - 1), py(e.analise.atual)] as const;
  return `<path d="${pontos} L${x + w},${y + h} L${x},${y + h} Z" fill="${cor}" fill-opacity="0.18"/>
<line x1="${x}" x2="${x + w}" y1="${py(normal)}" y2="${py(normal)}" stroke="${eixo}" stroke-width="4" stroke-dasharray="14 12"/>
<path d="${pontos}" fill="none" stroke="${cor}" stroke-width="11" stroke-linejoin="round" stroke-linecap="round"/>
<circle cx="${fim[0]}" cy="${fim[1]}" r="20" fill="#ffffff" stroke="${cor}" stroke-width="9"/>
${T(x, y + h + 46, 32, eixo, diaCurto(e.analise.desde), '', 'start')}${T(x + w, y + h + 46, 32, eixo, 'hoje', '', 'end')}`;
}

function numeros(e: ComAnalise, y: number, cor: string, claro = false): string {
  const a = e.analise;
  return ([['PREÇO NORMAL', a.normal], ['MENOR', a.menor], ['HOJE', a.atual]] as const)
    .map(([rotulo, v], i) => {
      const x = 80 + i * 313;
      const hoje = i === 2;
      return `${caixa(x, y, 294, 140, 26, hoje ? cor : claro ? '#ECECF0' : '#1D2233')}${T(x + 147, y + 50, 28, hoje ? '#ffffff' : claro ? '#55555F' : '#B9BED0', rotulo)}${T(x + 147, y + 108, cabe(reais(v), 262, 50, 0.56), hoje || !claro ? '#ffffff' : MARCA.f1, reais(v))}`;
    })
    .join('');
}

function svgDoGrafico(i: ItemDoStory, foto: string | undefined, hora: number): string {
  const e = i.escolha as ComAnalise;
  return quadro(`${caixa(0, 0, 1080, 1920, 0, '#0B1020')}<circle cx="900" cy="250" r="520" fill="#134E4A" fill-opacity="0.35"/>
${logo(320, false)}
${T(540, 440, 84, '#ffffff', 'CAIU MESMO?')}
${fotoEm(foto, 80, 490, 210)}
${nomeEm(e.oferta, 25).map((l, k) => T(320, 575 + k * 58, 44, '#ffffff', l, '', 'start')).join('')}
${linhaDoPreco(e, 90, 730, 890, 270, '#22C55E', '#AAB2C8')}
${numeros(e, 1075, '#16803C')}
${carimbo(1340, '#16803C', e.veredito.texto, e.veredito.motivo)}
${pe(i.codigo, hora, true)}`);
}

function svgDasQuedas(itens: ItemDoStory[], fotos: Array<string | undefined>, hora: number): string {
  const cartoes = itens.map((i, k) => {
    const e = i.escolha as ComAnalise;
    const y = 590 + k * 292;
    return `${caixa(60, y, 960, 268, 36, '#ffffff')}${fotoEm(fotos[k], 80, y + 24, 220, 24)}
${nomeEm(e.oferta, 24).map((l, n) => T(330, y + 62 + n * 44, 36, MARCA.f1, l, '', 'start')).join('')}
${T(330, y + 158, 32, '#6B6B75', `normal ${reais(e.analise.normal)}`, '', 'start')}
${T(330, y + 222, 58, '#0F7A37', reais(e.analise.atual), '', 'start')}
${caixa(800, y + 116, 196, 82, 41, MARCA.vermelho)}${T(898, y + 174, 50, '#ffffff', `-${pct(e.analise.variacao)}`)}
${i.codigo ? T(898, y + 238, 30, MARCA.f1, `Nº ${i.codigo}`) : ''}`;
  });
  return quadro(`${caixa(0, 0, 1080, 1920, 0, MARCA.amarelo)}<path d="M0,0 H1080 V330 L0,520 Z" fill="#FFE766"/>
${logo(320, true)}
${T(540, 460, 88, MARCA.f1, '3 QUE CAÍRAM')}${T(540, 540, 40, MARCA.f1, 'comparado ao preço normal de cada um')}
${cartoes.join('\n')}
${pe(undefined, hora, false, 'QUAL VOCÊ LEVARIA?')}`);
}

function svgDoRecibo(i: ItemDoStory, foto: string | undefined, hora: number): string {
  const e = i.escolha as Extract<EscolhaDeDados, { tipo: 'desconto' }>;
  const dentes = Array.from({ length: 23 }, (_, k) => `L${950 - k * 40 + 20 - 20},${k % 2 ? 1440 : 1410}`).join(' ');
  const linhas: Array<[string, string]> = [['Preço "de" do anúncio', reais(e.de)], ['Mais caro que a gente viu', reais(e.analise.maior)], ['Preço normal', reais(e.analise.normal)], ['HOJE', reais(e.analise.atual)]];
  const cor = e.veredito.tom === 'bom' ? '#0F7A37' : e.veredito.tom === 'ruim' ? '#C40500' : '#1D4ED8';
  return quadro(`${caixa(0, 0, 1080, 1920, 0, '#B80500')}<circle cx="120" cy="1700" r="560" fill="#E10600"/>
<path d="M130,270 H950 V1410 ${dentes} L130,1410 Z" fill="#FFFDF5"/>
${T(540, 350, 46, MARCA.f1, 'CONFERÊNCIA DE PREÇO')}${T(540, 396, 30, '#6B6B75', `Mata Preço · ${e.analise.dias} dias de registro, desde ${diaCurto(e.analise.desde)}`)}
<line x1="180" x2="900" y1="425" y2="425" stroke="#9A9AA2" stroke-width="4" stroke-dasharray="12 10"/>
${fotoEm(foto, 180, 455, 240, 20)}
${T(445, 520, 34, '#6B6B75', 'O ANÚNCIO DIZ', '', 'start')}${T(445, 655, 140, MARCA.vermelho, `-${pct(e.anunciado)}`, '', 'start')}
${nomeEm(e.oferta, 32).map((l, k) => T(180, 755 + k * 46, 38, MARCA.f1, l, '', 'start')).join('')}
<line x1="180" x2="900" y1="835" y2="835" stroke="#9A9AA2" stroke-width="4" stroke-dasharray="12 10"/>
${linhas.map(([a, b], k) => T(180, 905 + k * 74, k === 3 ? 46 : 38, MARCA.f1, a, '', 'start', k === 3 ? 700 : 400) + T(900, 905 + k * 74, k === 3 ? 50 : 40, MARCA.f1, b, '', 'end')).join('')}
${carimbo(1285, cor, e.veredito.texto, e.veredito.motivo, -4)}
${pe(i.codigo, hora, true)}`);
}

function svgDoDueloEmStory(i: ItemDoStory, fotos: Array<string | undefined>, hora: number): string {
  const e = i.escolha as Extract<EscolhaDeDados, { tipo: 'duelo' }>;
  const nota = (o: OfertaAvaliada) => String(o.nota).replace('.', ',');
  const valores: Array<[string, string]> = [[reais(e.oferta.preco), reais(e.rival.preco)], [nota(e.oferta), nota(e.rival)], [formatarVendas(e.oferta.vendas ?? 0), formatarVendas(e.rival.vendas ?? 0)]];
  const lado = (x: number, letra: string, cor: string, foto: string | undefined) => `${fotoEm(foto, x, 550, 430)}<rect x="${x}" y="550" width="430" height="430" rx="32" fill="none" stroke="${cor}" stroke-width="12"/><circle cx="${x + 50}" cy="556" r="56" fill="${cor}"/>${T(x + 50, 580, 68, '#ffffff', letra)}`;
  return quadro(`${caixa(0, 0, 1080, 1920, 0, '#5B21B6')}<path d="M540,0 H1080 V1920 H540 Z" fill="#0369A1"/>
${logo(320, true)}
${T(540, 440, 100, '#ffffff', 'A OU B?')}${T(540, 500, 40, '#ffffff', nomeEm(e.oferta, 34, 1)[0] ?? '')}
${lado(70, 'A', '#8B5CF6', fotos[0])}${lado(580, 'B', '#0EA5E9', fotos[1])}
${valores.map(([a, b], k) => {
    const y = 1015 + k * 104;
    const g = e.rodadas[k]!.ganhou;
    const celula = (x: number, v: string, ganhou: boolean) => `${caixa(x, y, 345, 88, 22, ganhou ? '#FFD60A' : '#ffffff', ganhou ? '' : ' fill-opacity="0.16"')}${T(x + 172, y + 62, 50, ganhou ? MARCA.f1 : '#ffffff', v)}`;
    return `${celula(70, a, g === 0)}${celula(665, b, g === 1)}${T(540, y + 58, 38, '#ffffff', e.rodadas[k]!.nome)}`;
  }).join('')}
${T(540, 1412, 62, MARCA.amarelo, `O "A" GANHA DE ${e.placar[0]} A ${e.placar[1]}`)}
${pe(i.codigo, hora, true)}`);
}

function svgDaEspera(i: ItemDoStory, foto: string | undefined, hora: number): string {
  const e = i.escolha as ComAnalise;
  return quadro(`${caixa(0, 0, 1080, 1920, 0, '#F4F4F6')}${caixa(0, 0, 1080, 380, 0, '#FFD9D6')}
${logo(320, true)}
${T(540, 465, 82, '#C40500', 'HOJE EU ESPERAVA')}
${fotoEm(foto, 80, 510, 260)}
${nomeEm(e.oferta, 23).map((l, k) => T(370, 610 + k * 58, 44, MARCA.f1, l, '', 'start')).join('')}
${linhaDoPreco(e, 90, 795, 890, 215, '#E10600', '#55555F')}
${numeros(e, 1080, '#C40500', true)}
${carimbo(1342, '#C40500', `${pct(e.analise.variacao)} ACIMA DO NORMAL`, 'Se não tem pressa, vale esperar cair', 3)}
${pe(i.codigo, hora, false, i.codigo ? `ACOMPANHE: Nº ${i.codigo}` : undefined)}`);
}

export function svgDoStoryDeDados(d: DadosDoStory, fotos: Array<string | undefined>): string {
  const i = d.itens[0]!;
  if (d.tipo === 'quedas') return svgDasQuedas(d.itens, fotos, d.hora);
  if (d.tipo === 'recibo') return svgDoRecibo(i, fotos[0], d.hora);
  if (d.tipo === 'duelo') return svgDoDueloEmStory(i, fotos, d.hora);
  return d.tipo === 'espera' ? svgDaEspera(i, fotos[0], d.hora) : svgDoGrafico(i, fotos[0], d.hora);
}

/** As fotos que o Story usa, já reduzidas. Undefined se faltar alguma. */
async function fotosDoStory(d: Pick<DadosDoStory, 'tipo' | 'itens'>, fetchFn: Fetch): Promise<string[] | undefined> {
  const e = d.itens[0]!.escolha;
  const urls = d.tipo === 'duelo' && e.tipo === 'duelo' ? [e.oferta.imagem, e.rival.imagem] : d.itens.map((i) => i.escolha.oferta.imagem);
  const fotos: string[] = [];
  for (const u of urls) {
    const f = await reduzirFoto(await baixarImagemComoDataUri(u, fetchFn), 700, 86);
    if (!f) return undefined;
    fotos.push(f);
  }
  return fotos;
}

/**
 * Escolhe e grava em blog/social/ o Story do próximo horário, a partir de uma hora antes dele. A escolha fica guardada e a arte é refeita a cada
 * rodada até ser publicada. Sem pauta boa do tipo da vez, passa para o tipo seguinte.
 */
export async function gravarStoryDeDados(banco: Banco, config: Config, agora: Date, fetchFn: Fetch = fetch): Promise<boolean> {
  const ig = config.instagram;
  if (!config.social.ativo || !ig.ativo || !ig.storiesDeDadosHoras.length) return false;
  let numero = storyDaVez(config, agora);
  if (numero === undefined || banco.textoSalvo(chaveDoStoryPublicado(agora, numero), 1, agora)) numero = storyDaVez(config, new Date(agora.getTime() + 3_600_000));
  if (numero === undefined || banco.textoSalvo(chaveDoStoryPublicado(agora, numero), 1, agora)) return false;
  const gravar = async (d: DadosDoStory, fotos: string[]) => {
    const png = await renderizarPng(svgDoStoryDeDados(d, fotos), 1080);
    if (!png) return false;
    const pasta = join(config.blog.pasta, 'social');
    mkdirSync(pasta, { recursive: true });
    writeFileSync(join(pasta, arquivoDoStoryDeDados(agora, numero!)), png);
    return true;
  };
  const guardado = banco.textoSalvo(chaveDoStoryDeDados(agora, numero), 1, agora);
  if (guardado) {
    const d = JSON.parse(guardado) as DadosDoStory;
    const fotos = await fotosDoStory(d, fetchFn);
    return fotos ? gravar(d, fotos) : false;
  }
  const inicio = TIPOS_DE_STORY.indexOf(tipoDaVez(diaDe(agora), numero, ig.storiesDeDadosHoras.length));
  const saiuHoje = new Set(ig.storiesDeDadosHoras.map((_, n) => banco.textoSalvo(chaveDoStoryDeDados(agora, n), 1, agora)).filter(Boolean).map((t) => (JSON.parse(t!) as DadosDoStory).tipo));
  for (let k = 0; k < TIPOS_DE_STORY.length; k++) {
    const tipo = TIPOS_DE_STORY[(inicio + k) % TIPOS_DE_STORY.length]!;
    if (saiuHoje.has(tipo)) continue;
    const pautas = pautasDoStory(tipo, banco, config, agora).slice(0, 20);
    const porStory = tipo === 'quedas' ? 3 : 1;
    // Se a foto de um produto não baixar, tenta os próximos da lista.
    for (let p = 0; p + porStory <= pautas.length && p < porStory * 4; p += porStory) {
      const d: DadosDoStory = { tipo, hora: horaDe(agora), itens: pautas.slice(p, p + porStory).map((escolha) => ({ escolha })) };
      const fotos = await fotosDoStory(d, fetchFn);
      if (!fotos) continue;
      if (ig.codigoNaBio) for (const i of d.itens) i.codigo = banco.numeroDaOferta(i.escolha.oferta, agora);
      if (!(await gravar(d, fotos))) return false;
      banco.salvarTexto(chaveDoStoryDeDados(agora, numero), JSON.stringify(d), agora);
      for (const i of d.itens) banco.salvarTexto(usado(i.escolha.oferta), diaDe(agora), agora);
      return true;
    }
  }
  return false;
}
