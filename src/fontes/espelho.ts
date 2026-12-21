import type { Fonte, Oferta } from '../types.ts';
import { expandirLink, idDoProdutoML, limparLinkML, mesmoProduto, produtoDaVitrineML, type Afiliados } from './promobit.ts';
import { linkAfiliadoML } from './mercadolivre.ts';

type Fetch = typeof fetch;

/**
 * Espelho de grupos de WhatsApp (ideia do modo "Espelho" do pega-oferta). O enviador na VPS escuta os grupos de ofertas em que o
 * número já está e publica na branch "espelho" (espelho.json) as mensagens com UM produto do ML e preço claro. Aqui o robô lê esse
 * arquivo, descobre qual é o produto (o link do concorrente leva à vitrine de afiliado dele; só lemos qual produto é) e monta o
 * link limpo com o SEU código. O link do concorrente nunca é postado. Só Mercado Livre; a Amazon segue fora.
 */

const NAVEGADOR = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36';
const CABECALHOS = { 'user-agent': NAVEGADOR, 'accept-language': 'pt-BR,pt;q=0.9' };
const pausa = (ms: number) => new Promise((r) => setTimeout(r, ms));
const ENTIDADES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
/** O og:title da vitrine vem com entidades HTML (&quot;, &#x27;, &amp;): volta ao texto normal. */
export const desescaparHtml = (t: string) =>
  t.replace(/&(#x[\da-f]+|#\d+|\w+);/gi, (m, e: string) => {
    if (e[0] === '#') {
      const n = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : Number(e.slice(1));
      return Number.isFinite(n) && n > 0 ? String.fromCodePoint(n) : m;
    }
    return ENTIDADES[e.toLowerCase()] ?? m;
  });

/**
 * O preço "de" (riscado) do produto destacado na vitrine /social/ do ML. A vitrine lista vários cartões; o primeiro preço anterior
 * ("previous_price") e o primeiro "discount_pct" depois dele são do produto do link. Só vale se os três números conversam:
 * o desconto calculado com o preço atual bate (até 4 pontos) com o que o ML mostra. Senão, undefined (melhor sem "de" que com "de" errado).
 */
export function precoAnteriorDaVitrine(html: string, precoAtual: number | undefined): number | undefined {
  if (!precoAtual || !(precoAtual > 0)) return undefined;
  const m = /"previous_price"\s*:\s*\{\s*"value"\s*:\s*([\d.]+)/.exec(html);
  if (!m) return undefined;
  const anterior = Number(m[1]);
  if (!Number.isFinite(anterior) || anterior <= precoAtual) return undefined;
  const pct = /"discount_pct"\s*:\s*(\d+)/.exec(html.slice(m.index, m.index + 4000));
  if (!pct) return undefined;
  const calculado = (1 - precoAtual / anterior) * 100;
  return Math.abs(calculado - Number(pct[1])) <= 4 ? anterior : undefined;
}

/** Um item como o enviador o publica. */
export interface ItemEspelho {
  id: string;
  criadoEm: number;
  grupo?: string;
  titulo: string;
  preco: number;
  precoOriginal?: number;
  link: string;
  /** Endereço da foto (raw.githubusercontent.com), quando a mensagem tinha foto. */
  imagem?: string;
}

/** Valida o JSON do espelho: ignora item com campo faltando em vez de derrubar a coleta. */
export function lerEspelho(json: unknown): ItemEspelho[] {
  const lista = (json as { itens?: unknown[] } | undefined)?.itens;
  if (!Array.isArray(lista)) return [];
  const itens: ItemEspelho[] = [];
  for (const i of lista as Array<Record<string, unknown>>) {
    if (!i || typeof i.id !== 'string' || typeof i.titulo !== 'string' || typeof i.link !== 'string') continue;
    const preco = Number(i.preco);
    const criadoEm = Number(i.criadoEm);
    if (!Number.isFinite(preco) || preco <= 0 || !Number.isFinite(criadoEm)) continue;
    const antigo = Number(i.precoOriginal);
    itens.push({
      id: i.id,
      criadoEm,
      titulo: i.titulo,
      preco,
      precoOriginal: Number.isFinite(antigo) && antigo > preco ? antigo : undefined,
      link: i.link,
      imagem: typeof i.imagem === 'string' && i.imagem.startsWith('https://') ? i.imagem : undefined,
    });
  }
  return itens;
}

/**
 * Monta a Oferta do robô. `linkDoProduto` é o endereço do produto no ML (já descoberto); `precoNaLoja`, o preço da vitrine do ML,
 * que vale mais que o da mensagem do grupo. Se os dois preços diferem demais, a mensagem estava velha ou errada: descarta.
 */
export function converterItemEspelho(item: ItemEspelho, linkDoProduto: string, afiliados: Afiliados, precoNaLoja?: number): Oferta | undefined {
  if (!afiliados.mercadolivre) return undefined;
  const idProduto = idDoProdutoML(linkDoProduto);
  if (!idProduto) return undefined;
  const preco = Math.round((precoNaLoja ?? item.preco) * 100) / 100;
  if (precoNaLoja && Math.abs(precoNaLoja - item.preco) / precoNaLoja > 0.3) return undefined;
  const precoOriginal = item.precoOriginal && item.precoOriginal > preco ? item.precoOriginal : undefined;
  return {
    loja: 'mercadolivre',
    idProduto,
    titulo: item.titulo.replace(/\s+/g, ' ').trim(),
    preco,
    precoOriginal,
    desconto: precoOriginal ? Math.round((1 - preco / precoOriginal) * 100) : undefined,
    imagem: item.imagem,
    link: linkAfiliadoML(limparLinkML(linkDoProduto), afiliados.mercadolivre.mattWord, afiliados.mercadolivre.mattTool),
    nomeLoja: 'Mercado Livre',
  };
}

export interface OpcoesEspelho {
  /** Endereço do espelho.json (raw.githubusercontent.com/DONO/REPO/espelho/espelho.json). */
  url: string;
  afiliados: Afiliados;
  maximo?: number;
  idadeMaximaMin?: number;
  intervaloMs?: number;
  agora?: number;
}

export interface ColetaEspelho {
  ofertas: Oferta[];
  lidos: number;
  semProduto: number;
  erro?: string;
  conferencia: Array<{ mensagem: string; ml?: string; link?: string }>;
}

export async function coletarEspelho(opcoes: OpcoesEspelho, fetchFn: Fetch = fetch): Promise<ColetaEspelho> {
  const r: ColetaEspelho = { ofertas: [], lidos: 0, semProduto: 0, conferencia: [] };
  if (!opcoes.afiliados.mercadolivre?.mattWord || !opcoes.afiliados.mercadolivre.mattTool) {
    r.erro = 'sem ML_MATT_WORD/ML_MATT_TOOL para montar o link';
    return r;
  }
  let itens: ItemEspelho[];
  try {
    const resp = await fetchFn(`${opcoes.url}?t=${Date.now()}`, { signal: AbortSignal.timeout(20_000), headers: { 'cache-control': 'no-cache' } });
    if (resp.status === 404) {
      r.erro = 'o espelho ainda não publicou nada (branch espelho não existe)';
      return r;
    }
    if (!resp.ok) throw new Error(`o GitHub respondeu ${resp.status}`);
    itens = lerEspelho(await resp.json());
  } catch (e) {
    r.erro = (e as Error).message;
    return r;
  }
  return identificarItens(itens, opcoes, r, fetchFn);
}

/**
 * Parte comum do espelho e dos canais públicos do Telegram: pega os itens recentes, descobre qual é o produto do ML de cada um
 * (o link de quem divulgou leva à vitrine dele; só lemos qual produto é) e monta a oferta com o SEU código.
 */
export async function identificarItens(
  itens: ItemEspelho[],
  opcoes: Pick<OpcoesEspelho, 'afiliados' | 'maximo' | 'idadeMaximaMin' | 'intervaloMs' | 'agora'> & { tituloLivre?: boolean },
  r: ColetaEspelho,
  fetchFn: Fetch = fetch,
): Promise<ColetaEspelho> {
  const agora = opcoes.agora ?? Date.now();
  const idade = (opcoes.idadeMaximaMin ?? 180) * 60_000;
  const recentes = itens.filter((i) => agora - i.criadoEm <= idade).sort((a, b) => b.criadoEm - a.criadoEm).slice(0, Math.max(0, opcoes.maximo ?? 15));
  r.lidos = recentes.length;
  const intervalo = opcoes.intervaloMs ?? 1500;
  const vistos = new Set<string>();
  let n = 0;
  for (const item of recentes) {
    if (n++) await pausa(intervalo);
    let produto: string | undefined;
    let precoNaLoja: number | undefined;
    let tituloML: string | undefined;
    let precoAnterior: number | undefined;
    let fotoML: string | undefined;
    try {
      const final = await expandirLink(item.link, fetchFn);
      produto = final;
      // O link de quem divulgou leva à vitrine dele (/social/...): lê qual é o produto em destaque e o preço atual.
      if (final && new URL(final).pathname.startsWith('/social/')) {
        const v = await fetchFn(final, { headers: CABECALHOS, redirect: 'follow', signal: AbortSignal.timeout(15_000) });
        const html = v.ok ? await v.text() : '';
        // Canal que abre com frase de efeito ("2 LITROS PRA FACILITAR A LAVAGEM!") em vez do nome: vale o produto que o próprio
        // link destaca na vitrine (og:title), desde que o preço bata de perto com o da mensagem.
        const p = html ? (produtoDaVitrineML(html, item.titulo) ?? (opcoes.tituloLivre ? produtoDaVitrineML(html) : undefined)) : undefined;
        const precoBate = !!p?.preco && Math.abs(p.preco - item.preco) / p.preco <= 0.15;
        produto = p && (mesmoProduto(item.titulo, p.titulo) || (opcoes.tituloLivre && precoBate)) ? p.url : undefined;
        precoNaLoja = p?.preco;
        tituloML = p?.titulo ? desescaparHtml(p.titulo) : undefined;
        // A foto do ML é a do mesmo produto do título oficial (og:title/og:image) e nunca falta: a mensagem do canal pode vir sem
        // foto (só texto, vídeo, álbum) ou com a arte de quem divulgou. A foto da mensagem fica só como reserva.
        fotoML = produto ? p?.imagem : undefined;
        // Muitos canais só dão o "por": o "de" vem da própria vitrine do ML (sem ele o filtro corta por falta de desconto).
        if (produto && !item.precoOriginal) precoAnterior = precoAnteriorDaVitrine(html, p?.preco);
      }
    } catch {
      produto = undefined;
    }
    // O nome oficial do ML é mais limpo que o da mensagem (sem enfeite nem frase de efeito).
    const ajustado = { ...item, ...(tituloML ? { titulo: tituloML } : {}), ...(precoAnterior ? { precoOriginal: precoAnterior } : {}), ...(fotoML ? { imagem: fotoML } : {}) };
    const oferta = produto ? converterItemEspelho(ajustado, produto, opcoes.afiliados, precoNaLoja) : undefined;
    r.conferencia.push({ mensagem: item.titulo, ml: tituloML, link: oferta?.link });
    if (!oferta) {
      r.semProduto++;
      continue;
    }
    const chave = oferta.idProduto;
    if (vistos.has(chave)) continue;
    vistos.add(chave);
    r.ofertas.push(oferta);
  }
  if (!r.ofertas.length && !r.erro) r.erro = r.lidos ? `li ${r.lidos} itens, mas nenhum produto foi identificado` : 'nenhum item novo';
  return r;
}

/** A fonte "espelho": liga com ESPELHO_ATIVO (independe de ML_ATIVO). */
export class FonteEspelho implements Fonte {
  nome = 'espelho' as const;
  private opcoes: OpcoesEspelho;
  private fetchFn: Fetch;
  private aviso?: string;

  constructor(opcoes: OpcoesEspelho, fetchFn: Fetch = fetch) {
    this.opcoes = opcoes;
    this.fetchFn = fetchFn;
  }

  avisoDaColeta(): string | undefined {
    return this.aviso;
  }

  async coletar(): Promise<Oferta[]> {
    this.aviso = undefined;
    const r = await coletarEspelho(this.opcoes, this.fetchFn);
    console.log(`[espelho] ${r.lidos} itens recentes, ${r.ofertas.length} com link de afiliado, ${r.semProduto} sem produto identificado.`);
    // Sem item novo não é falha: o grupo pode estar quieto. Só erro de verdade derruba a coleta.
    if (!r.ofertas.length && r.erro && !/nenhum item novo/.test(r.erro)) throw new Error(r.erro);
    return r.ofertas;
  }
}
