import { writeFileSync } from 'node:fs';
import { cabecalhoShopee } from './fontes/shopee.ts';

/**
 * Comando "exportar-radar": pergunta à API de afiliados da Shopee (productOfferV2) pelos mais vendidos de cada palavra-chave
 * e grava produtos.json com um array simples. Não posta nada e não mexe no banco.
 * A chave secreta só entra na assinatura: nenhuma mensagem deste arquivo a imprime.
 */

const ENDPOINT = 'https://open-api.affiliate.shopee.com.br/graphql';

/** Palavras usadas quando nenhuma é informada. */
export const PALAVRAS_DO_RADAR = ['panela', 'toalha', 'frigideira'];

export interface ProdutoDoRadar {
  itemId: number;
  productName: string;
  price: number;
  commissionRate: number;
  sales: number;
  ratingStar: number;
  productLink: string;
}

export interface OpcoesDoRadar {
  appId: string;
  secret: string;
  palavras: string[];
  /** Produtos por página (máximo da API: 50). */
  limite?: number;
  /** Páginas por palavra. */
  paginas?: number;
}

export interface ResultadoDoRadar {
  produtos: ProdutoDoRadar[];
  porPalavra: { palavra: string; itens: number; erro?: string }[];
}

const num = (v: unknown): number => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};

/** Lê a lista de palavras ("panela, toalha;frigideira"): separa por vírgula, ponto e vírgula ou quebra de linha. */
export function lerPalavras(texto: string | undefined): string[] {
  const lista = (texto ?? '').split(/[,;\n]/).map((p) => p.trim()).filter(Boolean);
  return [...new Set(lista)];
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
export function converterParaRadar(item: any): ProdutoDoRadar | undefined {
  if (!item?.itemId || !item?.productName || !item?.productLink) return undefined;
  return {
    itemId: num(item.itemId),
    productName: String(item.productName),
    price: num(item.priceMin),
    commissionRate: num(item.commissionRate),
    sales: num(item.sales),
    ratingStar: num(item.ratingStar),
    productLink: String(item.productLink),
  };
}

/** Busca cada palavra ordenando por vendas (sortType 2), junta sem repetir produto e ordena tudo por vendas. */
export async function buscarRadar(opcoes: OpcoesDoRadar, fetchFn: typeof fetch = fetch): Promise<ResultadoDoRadar> {
  const limite = Math.min(50, Math.max(1, opcoes.limite ?? 50));
  const paginas = Math.max(1, opcoes.paginas ?? 1);
  const vistos = new Map<number, ProdutoDoRadar>();
  const porPalavra: ResultadoDoRadar['porPalavra'] = [];

  for (const palavra of opcoes.palavras) {
    let itens = 0;
    try {
      for (let p = 1; p <= paginas; p++) {
        const dados = await consultar(
          opcoes.appId,
          opcoes.secret,
          `{ productOfferV2(keyword: ${JSON.stringify(palavra)}, sortType: 2, page: ${p}, limit: ${limite}) { nodes { itemId productName priceMin commissionRate sales ratingStar productLink } pageInfo { hasNextPage } } }`,
          fetchFn,
        );
        const r = dados?.productOfferV2;
        for (const item of r?.nodes ?? []) {
          const produto = converterParaRadar(item);
          if (!produto) continue;
          itens++;
          if (!vistos.has(produto.itemId)) vistos.set(produto.itemId, produto);
        }
        if (!r?.pageInfo?.hasNextPage) break;
      }
      porPalavra.push({ palavra, itens });
    } catch (e) {
      porPalavra.push({ palavra, itens, erro: (e as Error).message });
    }
  }

  const produtos = [...vistos.values()].sort((a, b) => b.sales - a.sales);
  return { produtos, porPalavra };
}

/** Roda o comando: lê as chaves do ambiente, busca e grava o arquivo. Devolve o texto do resumo. */
export async function exportarRadar(argv: string[], env: NodeJS.ProcessEnv = process.env, fetchFn: typeof fetch = fetch, arquivo = 'produtos.json'): Promise<{ ok: boolean; texto: string }> {
  const appId = (env.SHOPEE_APP_ID ?? '').trim();
  const secret = (env.SHOPEE_SECRET ?? '').trim();
  if (!appId || !secret) return { ok: false, texto: 'Cadastre SHOPEE_APP_ID e SHOPEE_SECRET (Settings → Secrets and variables → Actions).' };

  const valor = (nome: string) => argv.find((a) => a.startsWith(`--${nome}=`))?.slice(nome.length + 3);
  const palavras = lerPalavras(valor('palavras') ?? env.RADAR_PALAVRAS);
  const lista = palavras.length ? palavras : PALAVRAS_DO_RADAR;
  const paginas = num(valor('paginas') ?? env.RADAR_PAGINAS) || 1;

  const r = await buscarRadar({ appId, secret, palavras: lista, paginas }, fetchFn);
  writeFileSync(arquivo, `${JSON.stringify(r.produtos, null, 2)}\n`);

  const linhas = [`### Radar da Shopee`, '', `${r.produtos.length} produtos gravados em ${arquivo} (ordenados por vendas).`, ''];
  for (const p of r.porPalavra) linhas.push(`- ${p.palavra}: ${p.erro ? `falhou (${p.erro})` : `${p.itens} produtos`}`);
  const ok = r.porPalavra.some((p) => !p.erro);
  return { ok, texto: linhas.join('\n') };
}
