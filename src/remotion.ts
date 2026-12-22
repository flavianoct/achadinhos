import { execFile } from 'node:child_process';
import { copyFileSync, existsSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { promisify } from 'node:util';
import { pedirAoGemini } from './blog.ts';
import { normalizar } from './categoria.ts';
import type { Config } from './config.ts';
import { ganchoDoReel } from './ganchos.ts';
import { formatarVendas } from './mensagem.ts';
import { CORES_DO_NICHO } from './moldes.ts';
import { estiloDaMusica, sintetizarEfeitos, sintetizarMusica, type Efeito } from './musica.ts';
import { posicaoDaMusica, prepararMusica } from './musicas.ts';
import { problemaDoProduto, type ProblemaDoProduto } from './problemas.ts';
import { descontoParaArte, seloDaOferta, tituloParaArte, type Fetch } from './social.ts';
import type { OfertaAvaliada } from './types.ts';

const executar = promisify(execFile);

/**
 * Reel animado com o Remotion (projeto em remotion/, composição "Achados"): o robô monta os dados e o áudio, o Remotion desenha o vídeo.
 * Se o Remotion não estiver instalado ou falhar, quem chama monta o Reel simples (ffmpeg): o dia nunca fica sem Reel.
 */

/** Quadros de cada cena (30 por segundo). Precisam ser os mesmos de QUADROS em remotion/src/Achados.tsx (um teste confere). */
export const QUADROS_DO_REMOTION = { gancho: 54, item: 72, fim: 78 };
const FPS = 30;

export interface ItemDoRemotion {
  /** Estilo impacto com REEL_PRECO=1: o preço de agora e o "de" riscado, já formatados. */
  preco?: string;
  de?: string;
  nome: string[];
  imagem: string;
  selo?: { texto: string; tipo: 'desconto' | 'historico' | 'febre' };
  provas: string[];
  cor: string;
}

export interface PropsDoRemotion {
  itens: ItemDoRemotion[];
  fato: string;
  promessa: string;
  comentaQuero: boolean;
  audio?: string;
  /** Música do Fenaky (em public/), que toca por baixo dos efeitos. */
  musica?: string;
  /** "+80 ACHADOS POR DIA NO GRUPO" (o fim do vídeo); vazio, não aparece. */
  grupo?: string;
  /** A frase de gancho dos primeiros 1,5 s. */
  frase?: string[];
  /** Vozes da biblioteca (estilo impacto): a abertura, "número N" de cada produto e o pedido para comentar. */
  vozes?: { gancho: string; itens: string[]; fim: string };
}

/** O preço para a tela: "R$ 77,90" e, quando a loja informa um preço "de" maior (com pelo menos 5% de diferença), o "de" riscado. */
export function precoParaTela(o: OfertaAvaliada): { preco: string; de?: string } {
  const reais = (n: number) => `R$ ${n.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const de = o.precoOriginal && o.precoOriginal >= o.preco * 1.05 ? reais(o.precoOriginal) : undefined;
  return { preco: reais(o.preco), ...(de ? { de } : {}) };
}

/**
 * Sorteia, pela chave do Reel, as vozes da biblioteca (remotion/public/vozes, geradas uma vez no ElevenLabs: sem custo por vídeo).
 * Sem os arquivos, o Reel sai sem voz.
 */
export function vozesDoImpacto(chave: string, itens: number, pastaDoRemotion: string): PropsDoRemotion['vozes'] {
  const soma = [...chave].reduce((t, c) => (t * 31 + c.charCodeAt(0)) >>> 0, 7);
  // Só a abertura (sem o grito de "Para!": h2 "Isso saiu hoje!" ou h3 "Você viu esse?") e o fecho curto (f2 "Comenta aí!"): sem "Número N" em cada produto, que soava robótico.
  const gancho = `vozes/h${(soma % 2) + 2}.mp3`;
  const fim = 'vozes/f2.mp3';
  const todas = [gancho, fim];
  return todas.every((a) => existsSync(join(pastaDoRemotion, 'public', a))) ? { gancho, itens: [], fim } : undefined;
}

/**
 * Como o Reel de um produto vai ser editado (REEL_VARIADO): o mesmo produto em destaque, mas com quase tudo da edição trocando a cada
 * vídeo, para o Instagram não ver os Reels como conteúdo repetido. Os nomes ficam iguais em remotion/src/Oferta.tsx.
 */
export interface VariacaoDoReel {
  /** cartao = cartão branco; cheia = tela toda; polaroid = moldura inclinada flutuando; circulo = foto num círculo com anel; perspectiva = cartão girando em 3D. */
  enquadramento: 'cartao' | 'cheia' | 'polaroid' | 'circulo' | 'perspectiva';
  /** Um movimento de câmera por cena, na ordem. */
  cameras: Array<'aproxima' | 'afasta' | 'esquerda' | 'direita' | 'sobe' | 'desce'>;
  /** A passagem de uma cena para a outra. */
  corte: 'flash' | 'deslize' | 'zoom' | 'cortina' | 'giro' | 'pulo' | 'piscar';
  /** O fundo atrás do produto. */
  fundo: 'foto' | 'listras' | 'bolinhas' | 'raios' | 'gradiente';
  /** O jeito dos textos sobre a foto (provas, contagem). */
  texto: 'pilula' | 'caixa' | 'sublinhado' | 'neon';
  /** O jeito da frase de abertura. */
  abertura: 'tarja' | 'gigante' | 'etiqueta' | 'maquina';
  /** O roteiro: padrao (gancho de sempre), pergunta, achei-por (abre com o preço), contagem (3 motivos) ou revela (abre no zoom, "adivinha"). */
  roteiro: 'padrao' | 'pergunta' | 'achei-por' | 'contagem' | 'revela';
  /** A ordem em que a câmera passeia pelo produto (topo, meio, base). */
  focos: string[];
  /** O desenho da ficha final. */
  ficha: 'classica' | 'etiqueta' | 'cupom';
  /** A cor de destaque dos textos (nome, chips e ficha). */
  destaque: string;
  /** A composição inteira (12/12/2026): classico = o Reel "oferta" (cartão + câmera); os outros são roteiros próprios em
   *  remotion/src/Formatos.tsx: busca (tela de pesquisa), conversa (mensagens com a amiga), caixa (caixa-surpresa), mosaico (4 recortes
   *  em grade), placar (os números da oferta contando), raspadinha, plantao (notícia de TV), lista (caderno) e cortina (palco). */
  formato: FormatoDoReel;
  /** Semente do fundo gerado (remotion/src/FundoInfinito.tsx): paleta, degradê, desenho, luzes e partículas próprios de cada Reel. */
  semente: number;
}

export type FormatoDoReel = 'classico' | 'busca' | 'conversa' | 'caixa' | 'mosaico' | 'placar' | 'raspadinha' | 'plantao' | 'lista' | 'cortina' | 'misterio' | 'palpite' | 'quebracabeca' | 'vitrine' | 'revista' | 'trailer';
export const FORMATOS_DO_REEL: FormatoDoReel[] = ['classico', 'busca', 'conversa', 'caixa', 'mosaico', 'placar', 'raspadinha', 'plantao', 'lista', 'cortina', 'misterio', 'palpite', 'quebracabeca', 'vitrine', 'revista', 'trailer'];

/** A primeira segunda-feira das temporadas (meia-noite de Brasília). */
const INICIO_DAS_TEMPORADAS = Date.UTC(2026, 11, 21, 3);
/**
 * Os formatos da semana (REEL_TEMPORADA = quantos ficam no ar): a lista gira meia temporada toda segunda, então metade dos estilos sai de
 * cena, metade entra, e cada um descansa antes de voltar. A ordem da lista é a ordem de entrada; nome repetido segue valendo mais.
 */
export function formatosDaTemporada(lista: string[], quantos: number, agora: Date): string[] {
  const unicos = [...new Set(lista)];
  if (quantos < 2 || unicos.length <= quantos) return lista;
  const semana = Math.max(0, Math.floor((agora.getTime() - INICIO_DAS_TEMPORADAS) / (7 * 86_400_000)));
  const comeco = (semana * Math.max(1, Math.floor(quantos / 2))) % unicos.length;
  const noAr = new Set(Array.from({ length: quantos }, (_, i) => unicos[(comeco + i) % unicos.length]!));
  return lista.filter((f) => noAr.has(f));
}

const CAMERAS: VariacaoDoReel['cameras'] = ['aproxima', 'afasta', 'esquerda', 'direita', 'sobe', 'desce'];
const DESTAQUES = ['#FFD60A', '#25D366', '#FF5A5F', '#4CC9F0', '#FF9F1C', '#C77DFF', '#F72585', '#80FFDB'];
const OPCOES = {
  enquadramento: ['cartao', 'cheia', 'polaroid', 'circulo', 'perspectiva'],
  corte: ['flash', 'deslize', 'zoom', 'cortina', 'giro', 'pulo', 'piscar'],
  fundo: ['foto', 'listras', 'bolinhas', 'raios', 'gradiente'],
  texto: ['pilula', 'caixa', 'sublinhado', 'neon'],
  abertura: ['tarja', 'gigante', 'etiqueta', 'maquina'],
  roteiro: ['padrao', 'pergunta', 'achei-por', 'contagem', 'revela'],
  ficha: ['classica', 'etiqueta', 'cupom'],
  formato: FORMATOS_DO_REEL,
} as const;
/** O que não pode repetir do Reel anterior (cada item muda de um vídeo para o seguinte). */
const NAO_REPETE = ['enquadramento', 'corte', 'fundo', 'texto', 'abertura', 'roteiro', 'ficha', 'formato'] as const;

/** A "impressão digital" de uma edição, para guardar as últimas e não repetir. */
export function assinaturaDaEdicao(v: VariacaoDoReel): string {
  return NAO_REPETE.map((k) => v[k]).join('|');
}

/**
 * Sorteia a edição do Reel pela chave (a mesma chave e o mesmo histórico dão o mesmo vídeo). São 5 enquadramentos x 7 cortes x 5 fundos x
 * 4 estilos de texto x 4 aberturas x 5 roteiros x 3 fichas x 8 cores x 6 ordens de foco x 720 ordens de câmera: milhões de combinações.
 * `recentes` são as assinaturas das últimas edições (a mais nova no fim): a nova não repete NENHUM item da anterior nem a combinação de
 * qualquer uma das recentes.
 */
export function variacaoDoReel(chave: string, recentes: string[] = [], formatos: string[] = []): VariacaoDoReel {
  // REEL_FORMATOS: quais composições podem sair (vazio = todas).
  // Um formato repetido na lista sai mais vezes (ex.: conversa,conversa,conversa = peso 3); nunca dois seguidos.
  const permitidos = formatos.length ? formatos.filter((f): f is FormatoDoReel => (FORMATOS_DO_REEL as string[]).includes(f)) : FORMATOS_DO_REEL;
  const opcoesDe = (k: (typeof NAO_REPETE)[number]): readonly string[] => (k === 'formato' ? (permitidos.length ? permitidos : ['classico']) : OPCOES[k]);
  let semente = [...chave].reduce((t, c) => (t * 131 + c.charCodeAt(0)) >>> 0, 2166136261);
  const sorteio = (n: number) => {
    semente = (Math.imul(semente ^ (semente >>> 15), 2246822507) + 0x9e3779b9) >>> 0;
    return semente % n;
  };
  const embaralhar = <T,>(lista: readonly T[]) => {
    const l = [...lista];
    for (let i = l.length - 1; i > 0; i--) {
      const j = sorteio(i + 1);
      [l[i], l[j]] = [l[j]!, l[i]!];
    }
    return l;
  };
  const anterior = recentes.length ? recentes[recentes.length - 1]!.split('|') : [];
  const usadas = new Set(recentes);
  let v: VariacaoDoReel | undefined;
  for (let tentativa = 0; tentativa < 60; tentativa++) {
    const escolha = Object.fromEntries(NAO_REPETE.map((k, i) => {
      const todas = opcoesDe(k);
      const opcoes = todas.length > 1 ? todas.filter((o) => o !== anterior[i]) : todas;
      return [k, opcoes[sorteio(opcoes.length)]!];
    })) as Pick<VariacaoDoReel, (typeof NAO_REPETE)[number]>;
    v = { ...escolha, cameras: embaralhar(CAMERAS), focos: embaralhar(['30%', '50%', '72%']), destaque: DESTAQUES[sorteio(DESTAQUES.length)]!, semente: sorteio(2 ** 31) };
    if (!usadas.has(assinaturaDaEdicao(v))) break;
  }
  return v!;
}

const PERGUNTAS_DO_ROTEIRO = [['VOCÊ USARIA', 'ISSO?'], ['ISSO VALE', 'A PENA?'], ['QUEM MAIS', 'PRECISA DISSO?'], ['VOCÊ JÁ TEM', 'UM DESSE?'], ['COMPRAVA OU', 'PASSAVA?'], ['MARCA QUEM', 'PRECISA'], ['SERÁ QUE', 'FUNCIONA?']];
const CONTAGENS = [['3 MOTIVOS', 'PRA LEVAR'], ['3 DETALHES', 'QUE CONVENCEM'], ['REPARA NESSES', '3 DETALHES']];
const REVELACOES = [['ADIVINHA', 'O QUE É?'], ['SABE O QUE', 'É ISSO?'], ['ESPERA', 'PRA VER']];
const DETALHES_EXTRAS = ['OLHA ESSE DETALHE', 'REPARA NO ACABAMENTO', 'VALE O ZOOM'];

/** A frase de abertura e os textos das cenas conforme o roteiro sorteado. Undefined = gancho de sempre (ganchoDoReel). */
export function textosDoRoteiro(v: VariacaoDoReel, o: OfertaAvaliada, chave: string, provas: string[]): { frase?: string[]; provas?: string[] } {
  const n = (lista: unknown[]) => posicaoDaMusica(`${chave}-${v.roteiro}`, lista.length);
  switch (v.roteiro) {
    case 'pergunta': return { frase: PERGUNTAS_DO_ROTEIRO[n(PERGUNTAS_DO_ROTEIRO)] };
    case 'achei-por': return o.preco > 0 ? { frase: ['ACHEI POR', `R$ ${o.preco.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`] } : {};
    case 'contagem': return { frase: CONTAGENS[n(CONTAGENS)], provas: [...provas, ...DETALHES_EXTRAS].slice(0, 3) };
    case 'revela': return { frase: REVELACOES[n(REVELACOES)] };
    default: return {};
  }
}

/** O que a pessoa "digita" no Reel de busca: as primeiras palavras do título, em minúsculas, sem códigos e símbolos. */
export function termoDaBusca(titulo: string): string {
  const palavras = titulo.toLowerCase().replace(/[^\p{L}\p{N}\s-]/gu, ' ').split(/\s+/).filter((p) => p && !/\d{3,}/.test(p));
  let termo = '';
  for (const p of palavras) {
    if ((termo + ' ' + p).trim().length > 28) break;
    termo = (termo + ' ' + p).trim();
  }
  return termo || palavras[0]?.slice(0, 28) || 'achado do dia';
}

/** Os números crus do Reel "placar" e quantos deles valem a pena mostrar. */
export function numerosDoPlacar(o: OfertaAvaliada): { numeros: { nota?: number; vendas?: number; desconto?: number; frete?: boolean }; quantos: number } {
  const desconto = descontoParaArte(o);
  const numeros = {
    ...(o.nota && o.nota >= 4 ? { nota: o.nota } : {}),
    ...(o.vendas && o.vendas >= 50 ? { vendas: o.vendas } : {}),
    ...(desconto >= 5 && desconto < 95 ? { desconto } : {}),
    ...(o.freteGratis ? { frete: true } : {}),
  };
  return { numeros, quantos: Object.keys(numeros).length };
}

const NOME_DA_LOJA: Record<string, string> = { shopee: 'Shopee', mercadolivre: 'Mercado Livre', amazon: 'Amazon' };

/** Os números da tela final do Reel (REEL_FICHA_FINAL): preço de agora, o "de" e o % (só quando confiáveis), nota, vendas, frete e loja. */
export interface FichaDaOferta {
  preco?: string;
  de?: string;
  desconto?: number;
  nota?: string;
  vendas?: string;
  frete?: boolean;
  loja?: string;
}

export function fichaDaOferta(o: OfertaAvaliada): FichaDaOferta {
  const reais = (n: number) => `R$ ${n.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const desconto = descontoParaArte(o);
  // "de" e % só com o preço "de" que não parece inflado (descontoParaArte devolve 0 nesse caso).
  const de = desconto > 0 && o.precoOriginal && o.precoOriginal >= o.preco * 1.05 ? reais(o.precoOriginal) : undefined;
  return {
    ...(o.preco > 0 ? { preco: reais(o.preco) } : {}),
    ...(de ? { de } : {}),
    ...(desconto >= 5 && desconto < 95 ? { desconto } : {}),
    ...(o.nota && o.nota >= 4 ? { nota: o.nota.toFixed(1).replace('.', ',') } : {}),
    ...(o.vendas && o.vendas >= 50 ? { vendas: `${formatarVendas(o.vendas)} vendidos` } : {}),
    ...(o.freteGratis ? { frete: true } : {}),
    ...(NOME_DA_LOJA[o.loja] ? { loja: NOME_DA_LOJA[o.loja] } : {}),
  };
}

/** Provas reais do produto, uma por chip. */
export function provasDoProduto(o: OfertaAvaliada): string[] {
  return [o.nota && o.nota >= 4 ? `★ ${o.nota.toFixed(1).replace('.', ',')}` : '', o.vendas && o.vendas >= 100 ? `${formatarVendas(o.vendas)} vendidos` : '', o.freteGratis ? 'Frete grátis' : ''].filter(Boolean);
}

/** O fato mais forte do nº 1, para o gancho: sempre algo que os dados provam, nunca preço em reais. */
export function fatoDoGancho(o: OfertaAvaliada): string {
  const selo = seloDaOferta(o);
  if (selo?.tipo === 'desconto') return `${selo.texto} OFF`;
  if (o.vendas && o.vendas >= 1000) return `${formatarVendas(o.vendas).toUpperCase()} VENDIDOS`;
  if (selo?.tipo === 'historico') return 'MENOR PREÇO DO MÊS';
  if (selo?.tipo === 'febre') return 'TODO MUNDO TÁ COMPRANDO';
  return 'ACHADO DO DIA';
}

/** Os dados do vídeo. Os itens chegam em ordem de ranking (o primeiro é o nº 1); a contagem do vídeo os mostra do último ao primeiro. */
export function propsDoRemotion(itens: Array<{ oferta: OfertaAvaliada; imagem: string }>, comentaQuero: boolean, nomesDaIa?: string[]): PropsDoRemotion {
  const n1 = itens[0]!.oferta;
  // "O Nº 1 É O MAIS VENDIDO" só quando é verdade; senão, a promessa é só ver o nº 1.
  const maisVendido = (n1.vendas ?? 0) > 0 && itens.every((it) => (it.oferta.vendas ?? 0) <= (n1.vendas ?? 0));
  return {
    itens: itens.map(({ oferta, imagem }, i) => ({
      nome: tituloParaArte(nomesDaIa?.[i] || oferta.titulo, 22, 2),
      imagem,
      selo: seloDaOferta(oferta),
      provas: provasDoProduto(oferta),
      cor: CORES_DO_NICHO[oferta.categoria] ?? CORES_DO_NICHO.geral!,
    })),
    fato: fatoDoGancho(n1),
    promessa: maisVendido ? 'O Nº 1 É O MAIS VENDIDO' : 'ESPERA O Nº 1',
    comentaQuero,
  };
}

/** Palavras que o nome curto não pode ter: preço, desconto e promessa são assunto dos dados, não da IA. */
const PROIBIDAS_NO_NOME = /r\$|%|\b(melhor|melhores|barato|barata|baratissimo|promo|promocao|oferta|desconto|gratis|frete|mais vendido|imperdivel|top|incrivel|perfeito|garantido|original)\b/;

/**
 * O nome curto que a IA escreveu serve? Até 40 letras, sem preço nem promessa, e com pelo menos uma palavra do título de verdade
 * (para a IA não trocar o produto por outro).
 */
export function nomeDaIaServe(nome: string, tituloOriginal: string): boolean {
  const n = normalizar(nome.trim());
  if (!n || n.length > 40 || n.length < 4 || PROIBIDAS_NO_NOME.test(n)) return false;
  const doTitulo = new Set(normalizar(tituloOriginal).split(/[^a-z0-9]+/).filter((p) => p.length >= 4));
  return n.split(/[^a-z0-9]+/).some((p) => doTitulo.has(p));
}

/**
 * Pede à IA do robô (Gemini) um nome curto e claro para cada produto do Reel ("Secador profissional Taiff" em vez do título enorme da loja).
 * Devolve só os nomes que passam na conferência (os outros ficam vazios e o vídeo usa o título cortado). Sem IA ou com erro, devolve undefined.
 */
export async function nomesDaIa(titulos: string[], config: Config, fetchFn: Fetch = fetch): Promise<string[] | undefined> {
  const b = config.blog;
  // REEL_NOME_DA_IA=0: o nome do produto no vídeo é o título da loja, cortado (a IA às vezes errava ou inventava o nome).
  if (!config.instagram.reelNomeIa) return undefined;
  if (b.ia !== 'gemini' || !b.geminiChave || !titulos.length) return undefined;
  const prompt = [
    'Para cada produto abaixo, escreva um nome curto para aparecer em letras grandes num vídeo de ofertas.',
    'Regras: até 32 caracteres; diga o que o produto é e, se ajudar, a marca ou o detalhe que chama a atenção; português do Brasil;',
    'sem preço, sem porcentagem, sem "melhor", "barato", "promoção", "oferta", "frete", "imperdível" ou qualquer promessa; não invente nada que não esteja no nome.',
    'Responda só com um JSON assim: {"nomes": ["...", "..."]}, na mesma ordem.',
    '',
    ...titulos.map((t, i) => `${i + 1}. ${t}`),
  ].join('\n');
  for (const modelo of [b.geminiModelo, b.geminiReserva].filter(Boolean)) {
    try {
      const resposta = await pedirAoGemini(b.geminiChave, modelo, prompt, fetchFn);
      const json = /\{[\s\S]*\}/.exec(resposta)?.[0];
      const nomes = json ? (JSON.parse(json) as { nomes?: unknown }).nomes : undefined;
      if (!Array.isArray(nomes)) continue;
      return titulos.map((t, i) => (typeof nomes[i] === 'string' && nomeDaIaServe(nomes[i] as string, t) ? (nomes[i] as string).trim() : ''));
    } catch {
      // Tenta o modelo reserva; sem nenhum, o vídeo usa os títulos cortados.
    }
  }
  return undefined;
}

/** Os efeitos no tempo das cenas: pop no carimbo do gancho, whoosh em cada corte, pop no carimbo de cada produto e ding no fim. */
export function efeitosDoRemotion(n: number): Efeito[] {
  const cenas = [QUADROS_DO_REMOTION.gancho, ...Array(n).fill(QUADROS_DO_REMOTION.item), QUADROS_DO_REMOTION.fim].map((q) => q / FPS);
  const efeitos: Efeito[] = [{ t: 0.28, tipo: 'pop' }];
  let t = 0;
  cenas.forEach((d, i) => {
    if (i > 0) efeitos.push({ t: Math.max(0, t - 0.15), tipo: 'whoosh' });
    if (i > 0 && i < cenas.length - 1) efeitos.push({ t: t + 0.42, tipo: 'pop' });
    if (i === cenas.length - 1) efeitos.push({ t: t + 0.25, tipo: 'ding' });
    t += d;
  });
  return efeitos;
}

export function duracaoDoRemotion(n: number): number {
  return (QUADROS_DO_REMOTION.gancho + n * QUADROS_DO_REMOTION.item + QUADROS_DO_REMOTION.fim) / FPS;
}

/** A trilha com os efeitos já misturados, no tamanho exato do vídeo. */
export function audioDoRemotion(n: number, chave: string, comMusica = false): Buffer {
  const total = duracaoDoRemotion(n);
  // Com a música do Fenaky, o áudio são só os efeitos: a música toca por baixo, dentro do próprio vídeo.
  if (comMusica) return sintetizarEfeitos(total, efeitosDoRemotion(n));
  const musica = sintetizarMusica(total, estiloDaMusica(chave));
  const efeitos = sintetizarEfeitos(total, efeitosDoRemotion(n));
  const saida = Buffer.from(musica);
  for (let i = 44; i < Math.min(musica.length, efeitos.length); i += 2) saida.writeInt16LE(Math.max(-32767, Math.min(32767, musica.readInt16LE(i) + efeitos.readInt16LE(i))), i);
  return saida;
}

/** Pasta do projeto Remotion e o programa dele; undefined se não estiver instalado (npm ci em remotion/). */
export function remotionInstalado(raiz = process.cwd()): { pasta: string; cli: string } | undefined {
  const pasta = join(raiz, 'remotion');
  const cli = join(pasta, 'node_modules', '@remotion', 'cli', 'remotion-cli.js');
  return existsSync(cli) ? { pasta, cli } : undefined;
}

/** Desenha o Reel com o Remotion e grava em `saida`. Devolve o motivo da falha, ou undefined se o vídeo foi gravado. */
export async function gravarComRemotion(itens: Array<{ oferta: OfertaAvaliada; imagem: string }>, chave: string, saida: string, config: Config, comentaQuero: boolean, fetchFn: Fetch = fetch, grupo?: string): Promise<string | undefined> {
  if (!config.instagram.reelRemotion) return 'desligado (REEL_REMOTION=0)';
  const remotion = remotionInstalado();
  if (!remotion) return 'o Remotion não está instalado (npm ci em remotion/)';
  // Caminho absoluto: o Remotion roda dentro da pasta remotion/, e um caminho relativo (blog/social/...) iria parar lá dentro.
  const destino = resolve(saida);
  const tmp = mkdtempSync(join(tmpdir(), 'remotion-'));
  // O áudio vai para a pasta public do projeto (é de lá que o Remotion lê os arquivos), com nome único, e sai no fim.
  const audio = `reel-audio-${chave.replace(/[^a-z0-9-]/gi, '')}.wav`;
  const caminhoDoAudio = join(remotion.pasta, 'public', audio);
  try {
    const nomes = await nomesDaIa(itens.map((it) => it.oferta.titulo), config, fetchFn);
    if (nomes) console.log(`[reel] nomes da IA: ${nomes.map((n) => n || '(título da loja)').join(' | ')}`);
    const musica = prepararMusica(chave, remotion.pasta);
    const gancho = ganchoDoReel(itens.map((it) => it.oferta), chave);
    console.log(`[reel] gancho de texto (${chave}): ${gancho.tipo} — ${gancho.linhas.join(' / ')}`);
    const vozes = config.instagram.reelEstilo === 'impacto' && config.instagram.reelVoz ? vozesDoImpacto(chave, itens.length, remotion.pasta) : undefined;
    const base = propsDoRemotion(itens, comentaQuero, nomes);
    if (config.instagram.reelPreco) base.itens = base.itens.map((it, i) => ({ ...it, ...precoParaTela(itens[i]!.oferta) }));
    const props: PropsDoRemotion = { ...base, audio, frase: gancho.linhas, ...(musica ? { musica } : {}), ...(grupo ? { grupo } : {}), ...(vozes ? { vozes } : {}) };
    writeFileSync(caminhoDoAudio, audioDoRemotion(itens.length, chave, Boolean(musica)));
    const arquivoDosProps = join(tmp, 'props.json');
    writeFileSync(arquivoDosProps, JSON.stringify(props));
    await executar(process.execPath, [remotion.cli, 'render', 'src/index.ts', config.instagram.reelEstilo !== 'achados' ? 'AchadosImpacto' : 'Achados', destino, `--props=${arquivoDosProps}`, '--log=error'], { cwd: remotion.pasta, timeout: 6 * 60_000, maxBuffer: 20_000_000 });
    return existsSync(destino) ? undefined : 'o Remotion terminou sem gravar o vídeo';
  } catch (e) {
    const erro = e as Error & { stderr?: string };
    return `o Remotion falhou (${(erro.stderr || erro.message).toString().trim().slice(0, 300)})`;
  } finally {
    rmSync(tmp, { recursive: true, force: true });
    rmSync(caminhoDoAudio, { force: true });
  }
}

export interface PropsDoCarrosselRemotion {
  titulo: [string, string];
  fato: string;
  itens: ItemDoRemotion[];
  comentaQuero: boolean;
  grupo?: string;
}

/**
 * Desenha as imagens do carrossel com o Remotion (composição "Carrossel": cada quadro é uma imagem) e grava em `pasta` com os nomes
 * pedidos, na ordem. Devolve o motivo da falha, ou undefined se todas as imagens foram gravadas.
 */
export async function gravarCarrosselComRemotion(props: PropsDoCarrosselRemotion, pasta: string, nomes: string[], config: Config): Promise<string | undefined> {
  if (!config.instagram.reelRemotion) return 'desligado (REEL_REMOTION=0)';
  const remotion = remotionInstalado();
  if (!remotion) return 'o Remotion não está instalado (npm ci em remotion/)';
  const tmp = mkdtempSync(join(tmpdir(), 'carrossel-'));
  try {
    const arquivoDosProps = join(tmp, 'props.json');
    writeFileSync(arquivoDosProps, JSON.stringify(props));
    const saida = join(tmp, 'imagens');
    await executar(process.execPath, [remotion.cli, 'render', 'src/index.ts', 'Carrossel', saida, '--sequence', '--image-format=png', `--props=${arquivoDosProps}`, '--log=error'], { cwd: remotion.pasta, timeout: 5 * 60_000, maxBuffer: 20_000_000 });
    const quadros = readdirSync(saida)
      .filter((a) => a.endsWith('.png'))
      .sort((a, b) => Number(/(\d+)\.png$/.exec(a)?.[1] ?? 0) - Number(/(\d+)\.png$/.exec(b)?.[1] ?? 0));
    if (quadros.length !== nomes.length) return `o Remotion gravou ${quadros.length} imagens, e o carrossel tem ${nomes.length}`;
    quadros.forEach((q, i) => copyFileSync(join(saida, q), resolve(pasta, nomes[i]!)));
    return undefined;
  } catch (e) {
    const erro = e as Error & { stderr?: string };
    return `o Remotion falhou (${(erro.stderr || erro.message).toString().trim().slice(0, 300)})`;
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

/** Quadros do Reel de destaque (um produto). Precisam ser os mesmos de QUADROS_DO_DESTAQUE em remotion/src/Destaque.tsx (um teste confere). */
export const QUADROS_DO_DESTAQUE = { gancho: 57, detalhe: 50, fim: 105 };
/** Galeria (3 fotos ou mais): os mesmos de QUADROS_DA_GALERIA em remotion/src/Destaque.tsx. */
export const QUADROS_DA_GALERIA = { gancho: 52, foto: 20, fim: 90 };
export const MAXIMO_DE_FOTOS = 7;
/** A tela final com a ficha da oferta (REEL_FICHA_FINAL), em quadros; com ela, o "pedido" das fotos encurta para FIM_COM_FICHA. Iguais em remotion/src/Oferta.tsx. */
export const QUADROS_DA_FICHA = 135;
export const FIM_COM_FICHA = 30;
/** A tela "link na bio" (FimNaBio) do estilo oferta, quando não há ficha. */
const QUADROS_DO_FIM_NA_BIO = 105;

/** Os efeitos do destaque: pop no carimbo do fato, whoosh em cada corte, pop em cada prova e ding no pedido de comentário. */
export function efeitosDoDestaque(fotos = 0, fimCurto?: number): Efeito[] {
  if (fotos >= 3) {
    // Galeria: um "pop" a cada foto (no ritmo da batida), o whoosh antes do pedido e o ding nele.
    const g = QUADROS_DA_GALERIA;
    const cenas = [g.gancho, ...Array(Math.min(fotos, MAXIMO_DE_FOTOS)).fill(g.foto), fimCurto ?? g.fim].map((n) => n / FPS);
    const efeitos: Efeito[] = [{ t: 0.3, tipo: 'pop' }];
    let t = 0;
    cenas.forEach((d, i) => {
      if (i > 0 && i < cenas.length - 1) efeitos.push({ t: Math.max(0, t - 0.05), tipo: 'pop' });
      if (i === cenas.length - 1) efeitos.push({ t: Math.max(0, t - 0.12), tipo: 'whoosh' }, { t: t + 0.3, tipo: 'ding' });
      t += d;
    });
    return efeitos;
  }
  const q = QUADROS_DO_DESTAQUE;
  const cenas = [q.gancho, q.detalhe, q.detalhe, q.detalhe, fimCurto ?? q.fim].map((n) => n / FPS);
  const efeitos: Efeito[] = [{ t: 0.3, tipo: 'pop' }];
  let t = 0;
  cenas.forEach((d, i) => {
    if (i > 0) efeitos.push({ t: Math.max(0, t - 0.12), tipo: 'whoosh' });
    if (i > 0 && i < cenas.length - 1) efeitos.push({ t: t + 0.22, tipo: 'pop' });
    if (i === cenas.length - 1) efeitos.push({ t: t + 0.3, tipo: 'ding' });
    t += d;
  });
  return efeitos;
}

/** Quadros do Reel "problema → solução": os mesmos de QUADROS_DA_SOLUCAO em remotion/src/Solucao.tsx (um teste confere). */
export const QUADROS_DA_SOLUCAO = { dor: 66, virada: 30, solucao: 165, fim: 84 };
export const duracaoDaSolucao = () => Object.values(QUADROS_DA_SOLUCAO).reduce((a, b) => a + b, 0) / FPS;

/** Os efeitos da solução: pop na dor, whoosh e pop na virada, whoosh na solução e no fim, pop no carimbo e ding no pedido. */
export function efeitosDaSolucao(): Efeito[] {
  const q = QUADROS_DA_SOLUCAO;
  const virada = q.dor / FPS;
  const solucao = (q.dor + q.virada) / FPS;
  const fim = (q.dor + q.virada + q.solucao) / FPS;
  return [
    { t: 0.3, tipo: 'pop' },
    { t: virada - 0.12, tipo: 'whoosh' },
    { t: virada + 0.1, tipo: 'pop' },
    { t: solucao - 0.12, tipo: 'whoosh' },
    { t: fim - 0.12, tipo: 'whoosh' },
    { t: fim + 0.35, tipo: 'pop' },
    { t: fim + 0.9, tipo: 'ding' },
  ];
}

/** Os dados do Reel "problema → solução" (composição "Solucao"). Nunca preço em reais: a prova é de vendas, a nota, das avaliações. */
export function propsDaSolucao(item: { oferta: OfertaAvaliada; imagem: string; fotos?: string[] }, problema: ProblemaDoProduto, nome: string | undefined, comentaQuero: boolean) {
  const o = item.oferta;
  return {
    dor: problema.linhas,
    resposta: problema.resposta,
    nome: tituloParaArte(nome || o.titulo, 22, 2),
    imagem: item.imagem,
    ...(item.fotos && item.fotos.length > 1 ? { fotos: item.fotos.slice(0, 5) } : {}),
    prova: o.vendas && o.vendas >= 100 ? `${formatarVendas(o.vendas).toUpperCase()} VENDIDOS` : '',
    nota: o.nota && o.nota >= 4 ? `★ ${o.nota.toFixed(1).replace('.', ',')}` : '',
    cor: CORES_DO_NICHO[o.categoria] ?? CORES_DO_NICHO.geral!,
    comentaQuero,
  };
}

/**
 * Desenha o Reel de destaque e grava em `saida`. Com INSTAGRAM_PROBLEMAS ligado e um problema comprovado pelo título, sai no formato
 * "problema → solução" (composição "Solucao"); senão, na composição "Destaque". Devolve o motivo da falha, ou undefined se gravou.
 */
export async function gravarDestaqueComRemotion(item: { oferta: OfertaAvaliada; imagem: string; fotos?: string[] }, nome: string | undefined, chave: string, saida: string, config: Config, comentaQuero: boolean, codigo?: number, edicoes?: { recentes: string[]; guardar: (assinatura: string) => void; formatos?: string[] }): Promise<string | undefined> {
  if (!config.instagram.reelRemotion) return 'desligado (REEL_REMOTION=0)';
  const remotion = remotionInstalado();
  if (!remotion) return 'o Remotion não está instalado (npm ci em remotion/)';
  const destino = resolve(saida);
  const tmp = mkdtempSync(join(tmpdir(), 'destaque-'));
  const audio = `reel-audio-${chave.replace(/[^a-z0-9-]/gi, '')}.wav`;
  const caminhoDoAudio = join(remotion.pasta, 'public', audio);
  try {
    const fotos = item.fotos && item.fotos.length >= 3 ? item.fotos.slice(0, MAXIMO_DE_FOTOS) : undefined;
    const problema = config.instagram.problemas ? problemaDoProduto(item.oferta) : undefined;
    const q = QUADROS_DO_DESTAQUE;
    const g = QUADROS_DA_GALERIA;
    // Estilo oferta: edição sorteada por Reel (REEL_VARIADO) e a ficha da oferta no fim (REEL_FICHA_FINAL).
    const oferta = !problema && config.instagram.reelEstilo === 'oferta';
    const variacao = oferta && config.reelFinal?.variado ? variacaoDoReel(chave, edicoes?.recentes, edicoes?.formatos ?? config.reelFinal.formatos) : undefined;
    // O placar precisa de pelo menos 2 números de verdade (nota, vendas, desconto, frete); sem eles, o Reel sai em mosaico.
    if (variacao?.formato === 'placar' && numerosDoPlacar(item.oferta).quantos < 2) variacao.formato = 'mosaico';
    // O palpite precisa do preço (é a resposta) e da ficha final, onde ele aparece de novo.
    if (variacao?.formato === 'palpite' && (item.oferta.preco < 5 || !config.reelFinal?.ficha)) variacao.formato = 'misterio';
    // Formatos novos (Formatos.tsx): mesmo tempo do Reel sem galeria (as fotos do anúncio entram nos recortes/cenas).
    const novoFormato = variacao && variacao.formato !== 'classico' ? variacao.formato : undefined;
    const ficha = oferta && config.reelFinal?.ficha ? fichaDaOferta(item.oferta) : undefined;
    const fim = ficha ? FIM_COM_FICHA : fotos && !novoFormato ? g.fim : q.fim;
    const depois = !oferta ? 0 : ficha ? QUADROS_DA_FICHA : codigo ? QUADROS_DO_FIM_NA_BIO : 0;
    const total = problema ? duracaoDaSolucao() : ((fotos && !novoFormato ? g.gancho + fotos.length * g.foto : q.gancho + 3 * q.detalhe) + fim + depois) / FPS;
    const efeitosDoVideo = problema ? efeitosDaSolucao() : efeitosDoDestaque(novoFormato ? 0 : fotos?.length ?? 0, ficha ? FIM_COM_FICHA : undefined);
    if (ficha) {
      const inicioDaFicha = total - QUADROS_DA_FICHA / FPS;
      efeitosDoVideo.push({ t: Math.max(0, inicioDaFicha - 0.12), tipo: 'whoosh' }, { t: inicioDaFicha + 0.25, tipo: 'pop' }, { t: inicioDaFicha + 0.9, tipo: 'ding' });
    }
    const efeitos = sintetizarEfeitos(total, efeitosDoVideo);
    const musicaDoFenaky = prepararMusica(chave, remotion.pasta);
    let mix = efeitos;
    if (!musicaDoFenaky) {
      // Sem música do Fenaky na pasta, vale a trilha sintetizada por código, misturada aos efeitos.
      const sintetizada = sintetizarMusica(total, estiloDaMusica(chave));
      mix = Buffer.from(sintetizada);
      for (let i = 44; i < Math.min(sintetizada.length, efeitos.length); i += 2) mix.writeInt16LE(Math.max(-32767, Math.min(32767, sintetizada.readInt16LE(i) + efeitos.readInt16LE(i))), i);
    }
    writeFileSync(caminhoDoAudio, mix);
    const o = item.oferta;
    const arquivoDosProps = join(tmp, 'props.json');
    const renderizar = async (composicao: string) => {
      await executar(process.execPath, [remotion.cli, 'render', 'src/index.ts', composicao, destino, `--props=${arquivoDosProps}`, '--log=error'], { cwd: remotion.pasta, timeout: 6 * 60_000, maxBuffer: 20_000_000 });
      return existsSync(destino) ? undefined : 'o Remotion terminou sem gravar o vídeo';
    };
    if (problema) {
      console.log(`[reel] formato solução (${chave}): ${problema.linhas.join(' / ')} → ${problema.resposta}`);
      const props = { ...propsDaSolucao(item, problema, nome, comentaQuero), audio, ...(musicaDoFenaky ? { musica: musicaDoFenaky } : {}) };
      writeFileSync(arquivoDosProps, JSON.stringify(props));
      return await renderizar('Solucao');
    }
    const gancho = ganchoDoReel([o], chave, config.instagram.problemas);
    console.log(`[reel] gancho de texto (${chave}): ${gancho.tipo} — ${gancho.linhas.join(' / ')}`);
    const roteiro = variacao ? textosDoRoteiro(variacao, o, chave, provasDoProduto(o).slice(0, 3)) : {};
    const props = {
      frase: roteiro.frase ?? gancho.linhas,
      nome: tituloParaArte(nome || o.titulo, 22, 2),
      imagem: item.imagem,
      fato: fatoDoGancho(o),
      provas: roteiro.provas ?? provasDoProduto(o).slice(0, 3),
      cor: CORES_DO_NICHO[o.categoria] ?? CORES_DO_NICHO.geral!,
      comentaQuero,
      ...(codigo ? { codigo, direct: config.instagram.directEuQuero } : {}),
      ...(config.instagram.reelEstilo !== 'achados' && config.instagram.reelPreco ? precoParaTela(o) : {}),
      ...(variacao ? { variacao } : {}),
      ...(ficha ? { ficha } : {}),
      audio,
      ...(musicaDoFenaky ? { musica: musicaDoFenaky } : {}),
      ...(fotos ? { fotos } : {}),
    };
    writeFileSync(arquivoDosProps, JSON.stringify(props));
    // Estilo impacto: a mesma tela do destaque, com a voz da biblioteca (a abertura e o "Gostou? Comenta QUERO"), se os arquivos existirem.
    if (variacao) console.log(`[reel] edição (${chave}): ${assinaturaDaEdicao(variacao)}, cor ${variacao.destaque}, câmeras ${variacao.cameras.join('/')}${ficha ? ', com ficha final' : ''}`);
    if (novoFormato) {
      const todasAsFotos = item.fotos && item.fotos.length ? item.fotos.slice(0, 4) : [item.imagem];
      writeFileSync(arquivoDosProps, JSON.stringify({ ...props, fotos: todasAsFotos, formato: novoFormato, termo: termoDaBusca(o.titulo), numeros: numerosDoPlacar(o).numeros }));
      console.log(`[reel] formato ${novoFormato} (${chave})`);
      const erro = await renderizar('Formatos');
      if (!erro && variacao) edicoes?.guardar(assinaturaDaEdicao(variacao));
      return erro;
    }
    if (config.instagram.reelEstilo === 'oferta') {
      const erro = await renderizar('Oferta');
      if (!erro && variacao) edicoes?.guardar(assinaturaDaEdicao(variacao));
      return erro;
    }
    if (config.instagram.reelEstilo === 'impacto') {
      const v = vozesDoImpacto(chave, 1, remotion.pasta);
      const fim = 'vozes/q1.mp3';
      const vozes = config.instagram.reelVoz && v && comentaQuero && existsSync(join(remotion.pasta, 'public', fim)) ? { gancho: v.gancho, fim } : undefined;
      writeFileSync(arquivoDosProps, JSON.stringify({ ...props, ...(vozes ? { vozes } : {}) }));
      return await renderizar('DestaqueImpacto');
    }
    return await renderizar('Destaque');
  } catch (e) {
    const erro = e as Error & { stderr?: string };
    return `o Remotion falhou (${(erro.stderr || erro.message).toString().trim().slice(0, 300)})`;
  } finally {
    rmSync(tmp, { recursive: true, force: true });
    rmSync(caminhoDoAudio, { force: true });
  }
}

/** Desenha um Reel de uma composição qualquer, com efeitos nos cortes e a música da pasta. Devolve o motivo da falha, ou undefined se gravou. */
export async function gravarComposicao(composicao: string, dados: object, duracao: number, efeitosDoVideo: Efeito[], chave: string, saida: string, config: Config): Promise<string | undefined> {
  if (!config.instagram.reelRemotion) return 'desligado (REEL_REMOTION=0)';
  const remotion = remotionInstalado();
  if (!remotion) return 'o Remotion não está instalado (npm ci em remotion/)';
  const destino = resolve(saida);
  const tmp = mkdtempSync(join(tmpdir(), 'composicao-'));
  const audio = `reel-audio-${chave.replace(/[^a-z0-9-]/gi, '')}.wav`;
  const caminhoDoAudio = join(remotion.pasta, 'public', audio);
  try {
    writeFileSync(caminhoDoAudio, sintetizarEfeitos(duracao, efeitosDoVideo));
    const musica = prepararMusica(chave, remotion.pasta);
    const arquivo = join(tmp, 'props.json');
    writeFileSync(arquivo, JSON.stringify({ ...dados, audio, ...(musica ? { musica } : {}) }));
    await executar(process.execPath, [remotion.cli, 'render', 'src/index.ts', composicao, destino, `--props=${arquivo}`, '--log=error'], { cwd: remotion.pasta, timeout: 6 * 60_000, maxBuffer: 20_000_000 });
    return existsSync(destino) ? undefined : 'o Remotion terminou sem gravar o vídeo';
  } catch (e) {
    const erro = e as Error & { stderr?: string };
    return `o Remotion falhou (${(erro.stderr || erro.message).toString().trim().slice(0, 300)})`;
  } finally {
    rmSync(tmp, { recursive: true, force: true });
    rmSync(caminhoDoAudio, { force: true });
  }
}
