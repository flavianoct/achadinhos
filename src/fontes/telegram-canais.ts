import type { Fonte, Oferta } from '../types.ts';
import { identificarItens, type ColetaEspelho, type ItemEspelho } from './espelho.ts';
import type { Afiliados } from './promobit.ts';
// @ts-ignore: módulo .mjs puro, sem tipos
import { itemDaMensagem } from '../../enviador/espelho.mjs';

type Fetch = typeof fetch;

/**
 * Canais PÚBLICOS de ofertas do Telegram como fonte de produtos do Mercado Livre. O Telegram mostra as últimas mensagens de
 * qualquer canal público numa página aberta (t.me/s/NOME), feita para ser lida sem login. O robô lê essa página, separa as
 * mensagens com UM produto do ML e preço claro (mesmas regras do espelho do WhatsApp), descobre qual é o produto e monta o link
 * limpo com o SEU código. O link de quem divulgou nunca é postado. Só Mercado Livre; a Amazon segue fora.
 */

const NAVEGADOR = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36';

/** Uma mensagem do canal como a página pública do Telegram mostra. */
export interface MensagemDoCanal {
  /** "canal/123" */
  post: string;
  texto: string;
  criadoEm: number;
  imagem?: string;
}

const ENTIDADES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', '#39': "'" };
const decodificar = (t: string) =>
  t.replace(/&(#x[\da-f]+|#\d+|\w+);/gi, (m, e: string) => {
    if (e[0] === '#') {
      const n = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : Number(e.slice(1));
      return Number.isFinite(n) && n > 0 ? String.fromCodePoint(n) : m;
    }
    return ENTIDADES[e.toLowerCase()] ?? m;
  });

/** Texto da mensagem: <br> vira quebra de linha e cada link vira o endereço de verdade (o texto do link pode vir encurtado). */
export function textoDoHtml(html: string): string {
  return decodificar(
    html
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<a\s[^>]*href="([^"]+)"[^>]*>[\s\S]*?<\/a>/gi, (m, href: string) => (/^https?:\/\//i.test(decodificar(href)) && !/^https?:\/\/t\.me\//i.test(decodificar(href)) ? ` ${decodificar(href)} ` : m.replace(/<[^>]+>/g, '')))
      .replace(/<[^>]+>/g, ''),
  )
    .replace(/[ \t]+\n/g, '\n')
    .trim();
}

/** Lê a página t.me/s/NOME e devolve as mensagens (mais velha primeiro, como a página mostra). */
export function extrairMensagensDoCanal(html: string): MensagemDoCanal[] {
  const msgs: MensagemDoCanal[] = [];
  const partes = html.split(/(?=<div class="tgme_widget_message [^"]*"[^>]*data-post=")/);
  for (const parte of partes) {
    const post = /data-post="([^"]+)"/.exec(parte)?.[1];
    if (!post) continue;
    const corpo = /<div class="tgme_widget_message_text[^"]*"[^>]*>([\s\S]*?)<\/div>/.exec(parte)?.[1];
    if (!corpo) continue;
    const data = /<time[^>]*datetime="([^"]+)"/.exec(parte)?.[1];
    const criadoEm = data ? Date.parse(data) : NaN;
    if (!Number.isFinite(criadoEm)) continue;
    // Foto da mensagem; sem ela, a capa do vídeo ou a imagem da prévia do link (reserva: a foto do ML, quando acha o produto, vale mais).
    const foto = /tgme_widget_message_photo_wrap[^>]*background-image:url\('([^']+)'\)/.exec(parte)?.[1] ??
      /tgme_widget_message_video_thumb[^>]*background-image:url\('([^']+)'\)/.exec(parte)?.[1] ??
      /link_preview_(?:right_)?image[^>]*background-image:url\('([^']+)'\)/.exec(parte)?.[1];
    msgs.push({ post, texto: textoDoHtml(corpo), criadoEm, imagem: foto && foto.startsWith('https://') ? decodificar(foto) : undefined });
  }
  return msgs;
}

/** Lojas: link de uma delas junto com o do ML indica mensagem com ofertas de lojas diferentes (fica de fora). */
const LOJAS = /(?:^|\.)(?:amazon|amzn|shopee|magazineluiza|magalu|aliexpress|kabum|terabyteshop|pichau|casasbahia|americanas|shein|temu|netshoes|centauro|carrefour|onelink)(?:\.|$)/i;
const ehDoML = (host: string) => /(?:^|\.)(?:meli\.la|mercadolivre\.com(?:\.br)?|mercadolibre\.com)$/i.test(host);

/**
 * Ajusta o texto do canal ao formato que as regras do espelho entendem, sem afrouxar as regras:
 * - tira as linhas de convite/divulgação do próprio canal (link que não é de loja: "Encaminhe pra um amigo: promo.canal.com.br/...");
 * - tira as linhas das regras do cupom ("10% OFF acima de R$ 199, máx de R$ 100"), que traziam um segundo preço e tornavam a mensagem ambígua;
 * - tira linhas só de hashtag ("#MercadoLivre");
 * - "POR 849,91" e "DE 111 | POR 57,85" (sem R$, com barra no meio) viram "por R$ 849,91" e "de R$ 111 por R$ 57,85".
 */
export function normalizarTextoDoCanal(texto: string): string {
  const linhas: string[] = [];
  for (const linha of texto.split('\n')) {
    const links = linha.match(/https?:\/\/[^\s<>]+/gi) ?? [];
    const divulgacao = links.length > 0 && links.every((l) => {
      try {
        const host = new URL(l).hostname.toLowerCase();
        return !ehDoML(host) && !LOJAS.test(host);
      } catch {
        return false;
      }
    });
    if (divulgacao) continue;
    if (/%\s*off|acima de\s*R\$|m[aá]x(?:imo)?\.?\s*(?:de\s*)?R\$|limitado a\s*R\$|compras? (?:de|acima)/i.test(linha) && !links.length) continue;
    if (/^\s*(?:#[\p{L}\d_]+\s*)+$/u.test(linha)) continue;
    linhas.push(linha.replace(/\s*\|\s*(?=por\b)/i, ' ').replace(/\b(de|por)(\s*:?\s*)(?!R\$)(\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?|\d+,\d{1,2}|\d{2,})(?![\d,.]*\s*(?:x\b|%|vezes|parcelas))/gi, '$1$2R$ $3'));
  }
  return linhas.join('\n');
}

/** Os itens (mesmo formato do espelho) das mensagens que têm UM produto do ML, um preço claro e um título. */
export function itensDoCanal(msgs: MensagemDoCanal[], canal: string, palavrasBloqueadas: string[] = []): ItemEspelho[] {
  const itens: ItemEspelho[] = [];
  for (const m of msgs) {
    const item = itemDaMensagem(normalizarTextoDoCanal(m.texto), { grupo: canal, agora: m.criadoEm, palavrasBloqueadas }) as ItemEspelho | undefined;
    if (item) itens.push({ ...item, ...(m.imagem ? { imagem: m.imagem } : {}) });
  }
  return itens;
}

/** Aceita "nome", "@nome", "t.me/nome" ou "https://t.me/s/nome". */
export function nomeDoCanal(entrada: string): string | undefined {
  const n = entrada
    .trim()
    .replace(/^https?:\/\//i, '')
    .replace(/^(?:www\.)?t(?:elegram)?\.me\/(?:s\/)?/i, '')
    .replace(/^@/, '')
    .replace(/[/?#].*$/, '');
  return /^[A-Za-z][\w]{3,}$/.test(n) ? n : undefined;
}

export interface OpcoesCanais {
  canais: string[];
  afiliados: Afiliados;
  maximo?: number;
  idadeMaximaMin?: number;
  palavrasBloqueadas?: string[];
  intervaloMs?: number;
  agora?: number;
}

export interface ColetaCanais extends ColetaEspelho {
  /** Por canal: mensagens lidas, itens com produto do ML, ou o erro. */
  porCanal: Array<{ canal: string; mensagens: number; itens: number; erro?: string }>;
}

export async function coletarCanais(opcoes: OpcoesCanais, fetchFn: Fetch = fetch): Promise<ColetaCanais> {
  const r: ColetaCanais = { ofertas: [], lidos: 0, semProduto: 0, conferencia: [], porCanal: [] };
  if (!opcoes.afiliados.mercadolivre?.mattWord || !opcoes.afiliados.mercadolivre.mattTool) {
    r.erro = 'sem ML_MATT_WORD/ML_MATT_TOOL para montar o link';
    return r;
  }
  const canais = [...new Set(opcoes.canais.map(nomeDoCanal).filter((c): c is string => !!c))];
  if (!canais.length) {
    r.erro = 'nenhum canal em TELEGRAM_CANAIS';
    return r;
  }
  const todos = new Map<string, ItemEspelho>();
  for (const canal of canais) {
    try {
      const resp = await fetchFn(`https://t.me/s/${canal}`, { headers: { 'user-agent': NAVEGADOR, 'accept-language': 'pt-BR,pt;q=0.9' }, signal: AbortSignal.timeout(20_000) });
      if (!resp.ok) throw new Error(`o Telegram respondeu ${resp.status}`);
      const msgs = extrairMensagensDoCanal(await resp.text());
      const itens = itensDoCanal(msgs, canal, opcoes.palavrasBloqueadas);
      for (const i of itens) if (!todos.has(i.id)) todos.set(i.id, i);
      r.porCanal.push({ canal, mensagens: msgs.length, itens: itens.length, ...(msgs.length ? {} : { erro: 'página sem mensagens (canal privado ou sem prévia pública?)' }) });
    } catch (e) {
      r.porCanal.push({ canal, mensagens: 0, itens: 0, erro: (e as Error).message });
    }
  }
  if (r.porCanal.every((c) => c.erro && !c.mensagens)) {
    r.erro = `nenhum canal abriu: ${r.porCanal.map((c) => `${c.canal} (${c.erro})`).join('; ')}`;
    return r;
  }
  await identificarItens([...todos.values()], { ...opcoes, tituloLivre: true }, r, fetchFn);
  return r;
}

/** A fonte "canais": liga com TELEGRAM_CANAIS_ATIVO (independe de ML_ATIVO). Desligada por padrão. */
export class FonteCanaisTelegram implements Fonte {
  nome = 'canais' as const;
  private opcoes: OpcoesCanais;
  private fetchFn: Fetch;

  constructor(opcoes: OpcoesCanais, fetchFn: Fetch = fetch) {
    this.opcoes = opcoes;
    this.fetchFn = fetchFn;
  }

  async coletar(): Promise<Oferta[]> {
    const r = await coletarCanais(this.opcoes, this.fetchFn);
    const resumo = r.porCanal.map((c) => `${c.canal}: ${c.mensagens} msgs/${c.itens} do ML${c.erro ? ` (${c.erro})` : ''}`).join('; ');
    console.log(`[canais] ${resumo || '-'} | ${r.lidos} recentes, ${r.ofertas.length} com link de afiliado, ${r.semProduto} sem produto identificado.`);
    // Canal quieto não é falha; só erro de verdade (nenhum canal abriu, falta código) derruba a coleta.
    if (!r.ofertas.length && r.erro && !/nenhum item novo/.test(r.erro)) throw new Error(r.erro);
    return r.ofertas;
  }
}
