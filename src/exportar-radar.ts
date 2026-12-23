import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { categorizar, normalizar } from './categoria.ts';
import { BUSCAS_DO_GRUPO, BUSCAS_POR_NICHO, cabecalhoShopee } from './fontes/shopee.ts';

/**
 * Comando "exportar-radar": pergunta à API de afiliados da Shopee (productOfferV2) por cada palavra-chave, em uma ou mais ordenações
 * (mais vendidos, maior comissão...), filtra por nota, vendas, comissão e preço, e grava produtos.json com um array simples.
 * Não posta nada e não mexe no banco. A chave secreta só entra na assinatura: nenhuma mensagem deste arquivo a imprime.
 */

const ENDPOINT = 'https://open-api.affiliate.shopee.com.br/graphql';

/** Palavras usadas quando nenhuma é informada e não existe palavras-radar.txt. */
export const PALAVRAS_DO_RADAR = ['panela', 'toalha', 'frigideira'];

/** Arquivo de palavras lido quando o campo do workflow (RADAR_PALAVRAS) está vazio. */
export const ARQUIVO_DE_PALAVRAS = 'palavras-radar.txt';

/** sortType da API de afiliados: 1 relevância, 2 mais vendidos, 3 maior preço, 4 menor preço, 5 maior comissão. */
export const ORDENACOES: Record<string, number> = { relevancia: 1, vendas: 2, preco_maior: 3, preco_menor: 4, comissao: 5 };
export const ORDENACOES_PADRAO = ['vendas', 'comissao'];

export interface ProdutoDoRadar {
  itemId: number;
  productName: string;
  price: number;
  commissionRate: number;
  sales: number;
  ratingStar: number;
  productLink: string;
  /** A busca que trouxe o produto (a primeira, se veio de mais de uma). */
  palavra: string;
  /** Nicho da palavra, se ela estiver mapeada; null se não estiver. */
  nicho: string | null;
}

export interface FiltrosDoRadar {
  notaMin?: number;
  vendasMin?: number;
  vendasMax?: number;
  /** Fração (0.1 = 10%). */
  comissaoMin?: number;
  precoMin?: number;
  precoMax?: number;
}

export interface OpcoesDoRadar {
  appId: string;
  secret: string;
  palavras: string[];
  /** Nomes de ORDENACOES. Padrão: vendas e comissão. */
  ordenacoes?: string[];
  filtros?: FiltrosDoRadar;
  /** Produtos por página (máximo da API: 50). */
  limite?: number;
  /** Páginas por palavra e ordenação. */
  paginas?: number;
  /** Esperas antes de cada nova tentativa quando a Shopee falha (ms). Padrão: 2 s, 5 s e 10 s. */
  esperasMs?: number[];
}

export interface ResultadoDoRadar {
  produtos: ProdutoDoRadar[];
  porPalavra: { palavra: string; ordenacao: string; itens: number; aprovados: number; erro?: string }[];
}

const num = (v: unknown): number => {
  const n = Number(typeof v === 'string' ? v.replace(',', '.') : v);
  return Number.isFinite(n) ? n : 0;
};

/** Número opcional de variável de ambiente: vazio ou inválido = sem filtro. Aceita vírgula decimal. */
function opcional(v: string | undefined): number | undefined {
  if (v === undefined || v.trim() === '') return undefined;
  const n = Number(v.trim().replace(',', '.'));
  return Number.isFinite(n) ? n : undefined;
}

/** Lê a lista de palavras ("panela, toalha;frigideira"): separa por vírgula, ponto e vírgula ou quebra de linha. */
export function lerPalavras(texto: string | undefined): string[] {
  const lista = (texto ?? '').split(/[,;\n]/).map((p) => p.trim()).filter(Boolean);
  return [...new Set(lista)];
}

/** Lê palavras-radar.txt: uma palavra por linha; o que vem depois de # é comentário. */
export function lerArquivoDePalavras(texto: string): string[] {
  const lista = texto.split(/\r?\n/).map((l) => l.replace(/#.*/, '').trim()).filter(Boolean);
  return [...new Set(lista)];
}

/** Os filtros lidos do ambiente. RADAR_COMISSAO_MIN aceita 10 (10%) ou 0.1. */
export function lerFiltros(env: NodeJS.ProcessEnv): FiltrosDoRadar {
  const comissao = opcional(env.RADAR_COMISSAO_MIN);
  return {
    notaMin: opcional(env.RADAR_NOTA_MIN),
    vendasMin: opcional(env.RADAR_VENDAS_MIN),
    vendasMax: opcional(env.RADAR_VENDAS_MAX),
    comissaoMin: comissao === undefined ? undefined : comissao > 1 ? comissao / 100 : comissao,
    precoMin: opcional(env.RADAR_PRECO_MIN),
    precoMax: opcional(env.RADAR_PRECO_MAX),
  };
}

export function passaNosFiltros(p: Pick<ProdutoDoRadar, 'price' | 'commissionRate' | 'sales' | 'ratingStar'>, f: FiltrosDoRadar): boolean {
  if (f.notaMin !== undefined && p.ratingStar < f.notaMin) return false;
  if (f.vendasMin !== undefined && p.sales < f.vendasMin) return false;
  if (f.vendasMax !== undefined && p.sales > f.vendasMax) return false;
  if (f.comissaoMin !== undefined && p.commissionRate < f.comissaoMin - 1e-9) return false;
  if (f.precoMin !== undefined && p.price < f.precoMin) return false;
  if (f.precoMax !== undefined && p.price > f.precoMax) return false;
  return true;
}

let mapaDeNichos: Map<string, string> | undefined;

/** Nicho de uma palavra: primeiro as buscas de cada nicho do robô; senão, as palavras que classificam os títulos. null se não estiver mapeada. */
export function nichoDaPalavra(palavra: string): string | null {
  if (!mapaDeNichos) {
    mapaDeNichos = new Map();
    for (const tabela of [BUSCAS_POR_NICHO, BUSCAS_DO_GRUPO]) {
      for (const [nicho, buscas] of Object.entries(tabela)) for (const b of buscas) if (!mapaDeNichos.has(normalizar(b))) mapaDeNichos.set(normalizar(b), nicho);
    }
  }
  const direto = mapaDeNichos.get(normalizar(palavra));
  if (direto) return direto;
  const c = categorizar(palavra);
  return c && c !== 'geral' ? c : null;
}

const pausa = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/**
 * A Shopee devolve "System Error" (10000) com frequência numa consulta solta, e a mesma consulta passa logo depois:
 * tenta de novo com esperas crescentes antes de dar a busca por perdida.
 */
async function consultarComNovasTentativas(appId: string, secret: string, query: string, fetchFn: typeof fetch, esperas: number[]): Promise<any> {
  for (let tentativa = 0; ; tentativa++) {
    try {
      return await consultar(appId, secret, query, fetchFn);
    } catch (e) {
      if (tentativa >= esperas.length) throw e;
      await pausa(esperas[tentativa]!);
    }
  }
}

async function consultar(appId: string, secret: string, query: string, fetchFn: typeof fetch): Promise<any> {
  const payload = JSON.stringify({ query });
  const timestamp = Math.floor(Date.now() / 1000);
  const resposta = await fetchFn(ENDPOINT, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: cabecalhoShopee(appId, secret, timestamp, payload) },
    body: payload,
    signal: AbortSignal.timeout(30_000),
  });
  const dados = (await resposta.json().catch(() => undefined)) as any;
  if (!dados) throw new Error(`Shopee respondeu ${resposta.status} sem conteúdo legível`);
  if (dados.errors?.length) {
    const erro = dados.errors[0];
    throw new Error(`Shopee: ${erro.message ?? 'erro desconhecido'} (código ${erro.extensions?.code ?? '?'})`);
  }
  return dados.data;
}

/** Converte um item da API. Devolve undefined se faltar id, nome ou link. */
export function converterParaRadar(item: any, palavra = '', nicho: string | null = null): ProdutoDoRadar | undefined {
  if (!item?.itemId || !item?.productName || !item?.productLink) return undefined;
  return {
    itemId: num(item.itemId),
    productName: String(item.productName),
    price: num(item.priceMin),
    commissionRate: num(item.commissionRate),
    sales: num(item.sales),
    ratingStar: num(item.ratingStar),
    productLink: String(item.productLink),
    palavra,
    nicho,
  };
}

/** Busca cada palavra em cada ordenação, filtra, junta sem repetir produto e ordena tudo por vendas. */
export async function buscarRadar(opcoes: OpcoesDoRadar, fetchFn: typeof fetch = fetch): Promise<ResultadoDoRadar> {
  const limite = Math.min(50, Math.max(1, opcoes.limite ?? 50));
  const paginas = Math.max(1, opcoes.paginas ?? 1);
  const ordenacoes = (opcoes.ordenacoes?.length ? opcoes.ordenacoes : ORDENACOES_PADRAO).filter((o) => ORDENACOES[o] !== undefined);
  const filtros = opcoes.filtros ?? {};
  const esperas = opcoes.esperasMs ?? [2000, 5000, 10000];
  const vistos = new Map<number, ProdutoDoRadar>();
  const porPalavra: ResultadoDoRadar['porPalavra'] = [];

  for (const palavra of opcoes.palavras) {
    const nicho = nichoDaPalavra(palavra);
    for (const ordenacao of ordenacoes) {
      let itens = 0;
      let aprovados = 0;
      try {
        for (let p = 1; p <= paginas; p++) {
          const dados = await consultarComNovasTentativas(
            opcoes.appId,
            opcoes.secret,
            `{ productOfferV2(keyword: ${JSON.stringify(palavra)}, sortType: ${ORDENACOES[ordenacao]}, page: ${p}, limit: ${limite}) { nodes { itemId productName priceMin commissionRate sales ratingStar productLink } pageInfo { hasNextPage } } }`,
            fetchFn,
            esperas,
          );
          const r = dados?.productOfferV2;
          for (const item of r?.nodes ?? []) {
            const produto = converterParaRadar(item, palavra, nicho);
            if (!produto) continue;
            itens++;
            if (!passaNosFiltros(produto, filtros)) continue;
            aprovados++;
            if (!vistos.has(produto.itemId)) vistos.set(produto.itemId, produto);
          }
          if (!r?.pageInfo?.hasNextPage) break;
        }
        porPalavra.push({ palavra, ordenacao, itens, aprovados });
      } catch (e) {
        porPalavra.push({ palavra, ordenacao, itens, aprovados, erro: (e as Error).message });
      }
    }
  }

  const produtos = [...vistos.values()].sort((a, b) => b.sales - a.sales);
  return { produtos, porPalavra };
}

/** As palavras do comando: --palavras=, senão RADAR_PALAVRAS, senão palavras-radar.txt, senão PALAVRAS_DO_RADAR. */
export function palavrasDoComando(argv: string[], env: NodeJS.ProcessEnv, arquivoDePalavras = ARQUIVO_DE_PALAVRAS): { palavras: string[]; origem: string } {
  const valor = argv.find((a) => a.startsWith('--palavras='))?.slice('--palavras='.length);
  const digitadas = lerPalavras(valor ?? env.RADAR_PALAVRAS);
  if (digitadas.length) return { palavras: digitadas, origem: valor !== undefined ? '--palavras' : 'campo do workflow' };
  if (existsSync(arquivoDePalavras)) {
    const doArquivo = lerArquivoDePalavras(readFileSync(arquivoDePalavras, 'utf8'));
    if (doArquivo.length) return { palavras: doArquivo, origem: arquivoDePalavras };
  }
  return { palavras: PALAVRAS_DO_RADAR, origem: 'padrão' };
}

/** Roda o comando: lê as chaves do ambiente, busca e grava o arquivo. Devolve o texto do resumo. */
export async function exportarRadar(
  argv: string[],
  env: NodeJS.ProcessEnv = process.env,
  fetchFn: typeof fetch = fetch,
  arquivo = 'produtos.json',
  arquivoDePalavras = ARQUIVO_DE_PALAVRAS,
  esperasMs?: number[],
): Promise<{ ok: boolean; texto: string }> {
  const appId = (env.SHOPEE_APP_ID ?? '').trim();
  const secret = (env.SHOPEE_SECRET ?? '').trim();
  if (!appId || !secret) return { ok: false, texto: 'Cadastre SHOPEE_APP_ID e SHOPEE_SECRET (Settings → Secrets and variables → Actions).' };

  const valor = (nome: string) => argv.find((a) => a.startsWith(`--${nome}=`))?.slice(nome.length + 3);
  const { palavras, origem } = palavrasDoComando(argv, env, arquivoDePalavras);
  const paginas = num(valor('paginas') ?? env.RADAR_PAGINAS) || 1;
  const pedidas = lerPalavras(valor('ordenacoes') ?? env.RADAR_ORDENACOES).map((o) => normalizar(o).replace(/\s+/g, '_'));
  const invalidas = pedidas.filter((o) => ORDENACOES[o] === undefined);
  const ordenacoes = pedidas.filter((o) => ORDENACOES[o] !== undefined);
  const filtros = lerFiltros(env);

  const r = await buscarRadar({ appId, secret, palavras, paginas, ordenacoes, filtros, esperasMs }, fetchFn);
  writeFileSync(arquivo, `${JSON.stringify(r.produtos, null, 2)}\n`);

  const ativos = Object.entries(filtros).filter(([, v]) => v !== undefined).map(([k, v]) => `${k}=${v}`);
  const linhas = [
    '### Radar da Shopee',
    '',
    `${r.produtos.length} produtos gravados em ${arquivo} (sem repetir, ordenados por vendas).`,
    `Palavras (${palavras.length}) de: ${origem}. Ordenações: ${(ordenacoes.length ? ordenacoes : ORDENACOES_PADRAO).join(', ')}. Filtros: ${ativos.join(', ') || 'nenhum'}.`,
  ];
  if (invalidas.length) linhas.push(`Ordenações ignoradas (não existem): ${invalidas.join(', ')}. Use: ${Object.keys(ORDENACOES).join(', ')}.`);
  linhas.push('');
  for (const p of r.porPalavra) linhas.push(`- ${p.palavra} (${p.ordenacao}): ${p.erro ? `falhou (${p.erro})` : `${p.itens} vindos, ${p.aprovados} passaram nos filtros`}`);
  const ok = r.porPalavra.some((p) => !p.erro);
  return { ok, texto: linhas.join('\n') };
}
