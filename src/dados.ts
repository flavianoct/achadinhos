import { diaDe, type Banco } from './db.ts';
import { formatarVendas } from './mensagem.ts';
import { hashtagsDaCategoria, temWhatsapp, tituloParaArte } from './social.ts';
import { fichaDaOferta } from './remotion.ts';
import { CORES_DO_NICHO } from './moldes.ts';
import type { Efeito } from './musica.ts';
import type { Config } from './config.ts';
import { passaNoFiltroDoInstagram } from './instagram.ts';
import { mesmoTipoDeProduto, palavrasDoProduto } from './parecidos.ts';
import type { OfertaAvaliada } from './types.ts';

/**
 * Reels de dados (REEL_DE_DADOS): vídeos que contam o que SÓ o robô sabe, o histórico de preços que ele registra todo dia.
 *   historico = "esse preço caiu de verdade?": o gráfico do preço e o veredito (compra, preço de sempre ou espera);
 *   desconto  = "-69% é de verdade?": o "de" da loja ao lado do preço que o produto teve nos nossos registros;
 *   duelo     = dois anúncios do mesmo tipo de produto comparados em preço, nota e vendas.
 * Regra de ouro: só números registrados, sempre com o período, e nunca acusar a loja (o "de" pode ser de antes do nosso registro).
 */
export type TipoDeDados = 'historico' | 'desconto' | 'duelo';
/** A ordem do dia: o gráfico (o preferido do dono) sai em dobro. */
export const ORDEM_DOS_DADOS: TipoDeDados[] = ['historico', 'desconto', 'historico', 'duelo'];

export interface DiaDePreco { dia: string; preco: number }
export interface AnaliseDoPreco { dias: number; desde: string; atual: number; menor: number; maior: number; /** Mediana: o preço da maior parte dos dias. */ normal: number; /** Hoje contra o preço normal, em fração (-0,2 = 20% abaixo). */ variacao: number; /** Já custou isso (ou menos) antes desta queda? */ repetido: boolean }
export interface Veredito { tom: 'bom' | 'neutro' | 'ruim'; texto: string; motivo: string }

export const MINIMO_DE_DIAS = 15;
const pct = (n: number) => `${Math.round(Math.abs(n) * 100)}%`;

/** O resumo do histórico, ou undefined se ele não serve: poucos dias, sem preço de hoje, ou saltos de quem trocou a variação do anúncio. */
export function analisarPreco(serie: DiaDePreco[], o: { preco: number }, hoje: string): AnaliseDoPreco | undefined {
  if (serie.length < MINIMO_DE_DIAS || serie[serie.length - 1]!.dia !== hoje || o.preco <= 0) return undefined;
  const antes = serie.slice(0, -1).map((d) => d.preco).sort((a, b) => a - b);
  const meio = antes.length / 2;
  const normal = antes.length % 2 ? antes[Math.floor(meio)]! : (antes[meio - 1]! + antes[meio]!) / 2;
  const todos = [...antes, o.preco];
  const menor = Math.min(...todos);
  const maior = Math.max(...todos);
  if (maior > menor * 2.5 || Math.abs(o.preco / normal - 1) > 0.45) return undefined;
  // A queda de agora começa no fim da série; se houve preço igual ou menor antes dela, não é novidade: "voltou".
  let i = serie.length - 2;
  while (i >= 0 && serie[i]!.preco <= o.preco * 1.02) i--;
  const repetido = serie.slice(0, i + 1).some((d) => d.preco <= o.preco * 1.02);
  return { repetido, dias: serie.length, desde: serie[0]!.dia, atual: o.preco, menor, maior, normal, variacao: o.preco / normal - 1 };
}

export function vereditoDoHistorico(a: AnaliseDoPreco): Veredito {
  if (a.variacao <= -0.07 && a.atual <= a.menor * 1.02 && a.repetido) return { tom: 'bom', texto: 'VOLTOU AO MENOR PREÇO', motivo: `${pct(a.variacao)} abaixo do normal. Já custou isso antes` };
  if (a.variacao <= -0.07 && a.atual <= a.menor * 1.005) return { tom: 'bom', texto: 'CAIU DE VERDADE', motivo: `${pct(a.variacao)} abaixo do normal e no menor preço que a gente registrou` };
  if (a.variacao <= -0.05) return { tom: 'bom', texto: 'TÁ ABAIXO DO NORMAL', motivo: `${pct(a.variacao)} a menos, mas já esteve mais barato` };
  if (a.variacao >= 0.07) return { tom: 'ruim', texto: 'EU ESPERAVA', motivo: `Hoje está ${pct(a.variacao)} acima do preço normal` };
  return { tom: 'neutro', texto: 'É O PREÇO DE SEMPRE', motivo: 'Não caiu nem subiu: compra se precisar' };
}

/** O desconto que a loja anuncia e o que os nossos registros mostram. Undefined sem preço "de" que valha a conversa. */
export function analisarDesconto(o: OfertaAvaliada, a: AnaliseDoPreco): { de: number; anunciado: number; real: number; veredito: Veredito } | undefined {
  const de = o.precoOriginal ?? 0;
  const anunciado = de > 0 ? 1 - o.preco / de : 0;
  if (anunciado < 0.3 || anunciado > 0.9) return undefined;
  const real = Math.max(0, -a.variacao);
  const bateu = de <= a.maior * 1.05;
  if (!bateu && de < a.maior * 1.15) return undefined;
  const veredito: Veredito = bateu
    ? { tom: 'bom', texto: 'O "DE" EXISTIU', motivo: 'O produto já custou isso nos nossos registros' }
    : real >= 0.07
      ? { tom: 'bom', texto: `CAIU ${pct(real)}`, motivo: 'É a queda que os nossos registros mostram' }
      : a.variacao >= 0.07
        ? { tom: 'ruim', texto: 'EU ESPERAVA', motivo: `Hoje está ${pct(a.variacao)} acima do preço normal` }
        : { tom: 'neutro', texto: 'É O PREÇO DE SEMPRE', motivo: 'Vale pelo produto, não pelo desconto' };
  return { de, anunciado, real, veredito };
}

export interface RodadaDoDuelo { nome: 'PREÇO' | 'NOTA' | 'VENDAS'; ganhou: 0 | 1 | -1 }
/** Compara dois anúncios em preço, nota e vendas. Undefined se falta dado ou se ninguém vence com folga. */
export function compararOfertas(a: OfertaAvaliada, b: OfertaAvaliada): { rodadas: RodadaDoDuelo[]; vencedor: 0 | 1; placar: [number, number] } | undefined {
  if (!a.nota || !b.nota || !a.vendas || !b.vendas) return undefined;
  const decide = (x: number, y: number, folga: number): 0 | 1 | -1 => (Math.abs(x - y) <= folga ? -1 : x > y ? 0 : 1);
  const rodadas: RodadaDoDuelo[] = [
    { nome: 'PREÇO', ganhou: decide(-a.preco, -b.preco, Math.min(a.preco, b.preco) * 0.03) },
    { nome: 'NOTA', ganhou: decide(Math.round(a.nota * 10), Math.round(b.nota * 10), 0) },
    { nome: 'VENDAS', ganhou: decide(a.vendas, b.vendas, Math.min(a.vendas, b.vendas) * 0.1) },
  ];
  const placar: [number, number] = [rodadas.filter((r) => r.ganhou === 0).length, rodadas.filter((r) => r.ganhou === 1).length];
  if (placar[0] === placar[1]) return undefined;
  return { rodadas, vencedor: placar[0] > placar[1] ? 0 : 1, placar };
}

const medidas = (t: string) => (t.toLowerCase().match(/\d+(?:[.,]\d+)?/g) ?? []).sort().join(' ');
/** Dá para comparar? O mesmo tipo de produto, com as mesmas medidas/quantidades no título (kit de 6 não disputa com kit de 12). */
export function daParaComparar(a: OfertaAvaliada, b: OfertaAvaliada): boolean {
  // Roupa fica de fora: dois vestidos nunca são o mesmo produto, e o gosto decide mais que o número.
  if (a.loja !== b.loja || a.categoria !== b.categoria || a.categoria === 'moda' || (a.nomeLoja && a.nomeLoja === b.nomeLoja)) return false;
  if (medidas(a.titulo) !== medidas(b.titulo) || Math.max(a.preco, b.preco) > Math.min(a.preco, b.preco) * 1.8) return false;
  const pa = palavrasDoProduto(a.titulo);
  const pb = palavrasDoProduto(b.titulo);
  const comuns = pa.filter((p) => pb.includes(p)).length;
  return pa[0] !== undefined && pa[0] === pb[0] && comuns >= 3 && comuns / Math.max(pa.length, pb.length) >= 0.5 && mesmoTipoDeProduto(a.titulo, b.titulo);
}

export type EscolhaDeDados =
  | { tipo: 'historico'; oferta: OfertaAvaliada; serie: DiaDePreco[]; analise: AnaliseDoPreco; veredito: Veredito }
  | { tipo: 'desconto'; oferta: OfertaAvaliada; serie: DiaDePreco[]; analise: AnaliseDoPreco; veredito: Veredito; de: number; anunciado: number; real: number }
  | { tipo: 'duelo'; oferta: OfertaAvaliada; rival: OfertaAvaliada; rodadas: RodadaDoDuelo[]; placar: [number, number]; veredito: Veredito };

/** As melhores pautas de hoje para um tipo de Reel de dados, a mais forte primeiro (o que mais mexeu no preço prende mais). */
export function pautasDeDados(tipo: TipoDeDados, banco: Banco, config: Config, agora: Date): EscolhaDeDados[] {
  const produtos = banco.melhoresProdutos({ horas: 24, limite: 3000 }, agora).filter((o) => /^https:\/\//i.test(o.link) && /^https:\/\//i.test(o.imagem ?? '') && passaNoFiltroDoInstagram(o, config.instagram));
  if (tipo === 'duelo') {
    const pares: Array<EscolhaDeDados & { forca: number }> = [];
    const completos = produtos.filter((o) => o.nota && o.vendas);
    for (let i = 0; i < completos.length; i++) {
      for (let j = i + 1; j < completos.length; j++) {
        const [a, b] = [completos[i]!, completos[j]!];
        if (!daParaComparar(a, b)) continue;
        const r = compararOfertas(a, b);
        if (!r) continue;
        const [v, p] = r.vencedor === 0 ? [a, b] : [b, a];
        const rodadas = r.vencedor === 0 ? r.rodadas : r.rodadas.map((x) => ({ ...x, ganhou: (x.ganhou === -1 ? -1 : 1 - x.ganhou) as RodadaDoDuelo['ganhou'] }));
        const placar: [number, number] = r.vencedor === 0 ? r.placar : [r.placar[1], r.placar[0]];
        pares.push({ tipo: 'duelo', oferta: v, rival: p, rodadas, placar, veredito: { tom: 'bom', texto: `LEVA ESSE: ${placar[0]} A ${placar[1]}`, motivo: 'Em preço, nota e vendas de hoje' }, forca: placar[0] * 10 - placar[1] * 4 + Math.min(5, (v.vendas ?? 0) / 1000) });
      }
    }
    return pares.sort((a, b) => b.forca - a.forca).map(({ forca: _, ...e }) => e as EscolhaDeDados);
  }
  const hoje = diaDe(agora);
  const saida: Array<{ e: EscolhaDeDados; forca: number }> = [];
  for (const oferta of produtos) {
    const serie = banco.historicoDiario(oferta.loja, oferta.idProduto, 90, agora);
    const analise = analisarPreco(serie, oferta, hoje);
    if (!analise) continue;
    if (tipo === 'historico') {
      // Só vira vídeo o preço que mexeu: linha reta não tem história.
      if (Math.abs(analise.variacao) < 0.07) continue;
      saida.push({ e: { tipo, oferta, serie, analise, veredito: vereditoDoHistorico(analise) }, forca: (analise.variacao < 0 ? 1 : 0) + (analise.repetido ? 0 : 0.5) + Math.abs(analise.variacao) });
    } else {
      const d = analisarDesconto(oferta, analise);
      if (d) saida.push({ e: { tipo, oferta, serie, analise, ...d }, forca: d.anunciado + Math.min(0.3, (oferta.vendas ?? 0) / 20_000) + (d.real >= 0.07 ? 1 : 0) });
    }
  }
  return saida.sort((a, b) => b.forca - a.forca).map((s) => s.e);
}

/** As perguntas de abertura: a resposta só vem no carimbo do fim. */
export function perguntaDosDados(e: EscolhaDeDados, chave: string): string[] {
  const n = [...chave].reduce((t, c) => (t * 31 + c.charCodeAt(0)) >>> 0, 7);
  const lista = e.tipo === 'historico'
    ? [['ESSE PREÇO', 'CAIU MESMO?'], ['COMPRO AGORA', 'OU ESPERO?'], ['TÁ BARATO', 'DE VERDADE?']]
    : e.tipo === 'desconto'
      ? [[`${Math.round(e.anunciado * 100)}% OFF`, 'É ISSO MESMO?'], ['ESSE DESCONTO', 'É REAL?'], [`-${Math.round(e.anunciado * 100)}%:`, 'EU FUI CONFERIR']]
      : [['QUAL DOS DOIS', 'VALE MAIS?'], ['A OU B:', 'QUAL VOCÊ LEVA?'], ['PARECEM IGUAIS.', 'NÃO SÃO.']];
  return lista[n % lista.length]!;
}

/** Quadros do Reel de dados: os mesmos de QUADROS_DOS_DADOS em remotion/src/Dados.tsx (um teste confere). */
export const QUADROS_DOS_DADOS = { gancho: 66, prova: 120, conta: 96, veredito: 90 };

/** O Reel de dados guardado no banco até ser publicado. */
export interface DadosDoReelDeDados {
  formato: 'dados';
  titulo: string;
  escolha: EscolhaDeDados;
  imagem: string;
  imagemDoRival?: string;
}

const reais = (n: number) => `R$ ${n.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const diaCurto = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;

/** Os dados da composição "Dados" do Remotion. A ficha final sai sem o "de" e sem o % da loja: o vídeo acabou de conferir os dois. */
export function propsDosDados(d: DadosDoReelDeDados, chave: string, codigo?: number, direct = false) {
  const e = d.escolha;
  const { de: _de, desconto: _desconto, ...ficha } = fichaDaOferta(e.oferta);
  const lado = (o: OfertaAvaliada, imagem: string) => ({ nome: o.titulo, imagem, preco: o.preco, nota: o.nota, vendas: o.vendas });
  return {
    tipo: e.tipo,
    pergunta: perguntaDosDados(e, chave),
    nome: tituloParaArte(d.titulo, 22, 2),
    imagem: d.imagem,
    serie: e.tipo === 'duelo' ? [] : e.serie,
    ...(e.tipo === 'duelo' ? { lados: [lado(e.oferta, d.imagem), lado(e.rival, d.imagemDoRival ?? '')], rodadas: e.rodadas } : { analise: e.analise }),
    ...(e.tipo === 'desconto' ? { de: e.de, anunciado: e.anunciado } : {}),
    veredito: e.veredito,
    ...(codigo ? { codigo } : {}),
    direct,
    ficha,
    cor: CORES_DO_NICHO[e.oferta.categoria] ?? '#4CC9F0',
  };
}

/** Os efeitos nos cortes: whoosh nas passagens, pop em cada número que entra e ding no veredito. */
export function efeitosDosDados(tipo: TipoDeDados): Efeito[] {
  const q = QUADROS_DOS_DADOS;
  const p1 = q.gancho / 30;
  const p2 = p1 + q.prova / 30;
  const p3 = p2 + q.conta / 30;
  const fim = p3 + q.veredito / 30;
  const meio = tipo === 'duelo' ? [0, 1, 2].map((i) => p1 + (14 + 34 + i * Math.floor((q.prova + q.conta - 14) / 3)) / 30) : tipo === 'historico' ? [p2, p2 + 0.53, p2 + 1.07] : [p1 + 0.2, p1 + 1.53, p2, p2 + 0.73, p2 + 1.47];
  return [{ t: 0.3, tipo: 'pop' }, { t: p1 - 0.15, tipo: 'whoosh' }, ...meio.map((t) => ({ t, tipo: 'pop' as const })), { t: p3 - 0.12, tipo: 'whoosh' }, { t: p3 + 0.1, tipo: 'ding' }, { t: fim - 0.12, tipo: 'whoosh' }, { t: fim + 0.25, tipo: 'pop' }];
}

/** Legenda: a conta feita, com o período, e o convite para seguir quem confere preço. */
export function legendaDosDados(d: DadosDoReelDeDados, config: Config): string {
  const e = d.escolha;
  const o = e.oferta;
  const conta = e.tipo === 'duelo'
    ? [`🅰️ ${reais(o.preco)} · ⭐ ${String(o.nota).replace('.', ',')} · ${formatarVendas(o.vendas ?? 0)} vendidos`, `🅱️ ${reais(e.rival.preco)} · ⭐ ${String(e.rival.nota).replace('.', ',')} · ${formatarVendas(e.rival.vendas ?? 0)} vendidos`]
    : [
        `📊 Hoje: ${reais(e.analise.atual)}`,
        `Preço normal: ${reais(e.analise.normal)}`,
        `Menor e maior que a gente viu: ${reais(e.analise.menor)} e ${reais(e.analise.maior)}`,
        `(${e.analise.dias} dias registrados desde ${diaCurto(e.analise.desde)}; o "de" da loja pode ser de antes disso)`,
      ];
  const abre = e.tipo === 'duelo' ? 'Dois anúncios do mesmo tipo de produto. Qual vale mais?' : e.tipo === 'desconto' ? `O anúncio diz ${Math.round(e.anunciado * 100)}% OFF. Fui conferir.` : 'Esse preço está bom mesmo? Fui conferir.';
  return [
    `🔎 ${abre}`,
    `👉 ${d.titulo}`,
    '',
    ...conta,
    '',
    `Resultado: ${e.veredito.texto.toLowerCase()}.`,
    '',
    'Segue o @matapreco: aqui a gente confere o preço antes de indicar.',
    'Qual produto você quer que eu confira? Comenta aqui 👇',
    '',
    'Publi: link de afiliado. Preço e estoque podem mudar a qualquer momento.',
    '',
    hashtagsDaCategoria(o.categoria, temWhatsapp(config), o.titulo, o.loja).join(' '),
  ].join('\n');
}
