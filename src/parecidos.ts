/**
 * "Mesmo tipo de produto": anúncios diferentes (outro vendedor, outro id) da mesma coisa, como três chapas de policarbonato.
 * A trava por id não pega esses casos, e o canal fica repetitivo.
 */

/** Palavras que não dizem o que o produto é (ligações, marketing, medidas). */
const GENERICAS = new Set(
  [
    'para', 'com', 'sem', 'de', 'da', 'do', 'das', 'dos', 'em', 'por', 'uma', 'uns', 'umas', 'pelo', 'pela', 'mais', 'menos', 'muito', 'super', 'ultra', 'mega',
    'kit', 'conjunto', 'combo', 'par', 'unidade', 'unidades', 'peca', 'pecas', 'novo', 'nova', 'novos', 'novas', 'original', 'premium', 'profissional', 'top',
    'promocao', 'oferta', 'ofertas', 'frete', 'gratis', 'pronta', 'pronto', 'entrega', 'envio', 'imediato', 'lancamento', 'barato', 'qualidade', 'resistente',
    'preto', 'preta', 'branco', 'branca', 'azul', 'verde', 'vermelho', 'vermelha', 'rosa', 'cinza', 'cores', 'cor', 'transparente', 'grande', 'pequeno', 'pequena', 'medio',
    'tamanho', 'modelo', 'universal', 'compativel', 'versao', 'linha', 'marca',
  ],
);

function semAcento(s: string): string {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '');
}

/**
 * Palavras que, dentro de um nicho, todo título tem e não dizem que produto é. No grupo de impressão 3D quase tudo é
 * "Filamento ... para Impressora 3D": sem tirar essas palavras, um PLA Silk da Sol3D e um PETG da Masterprint contavam como o
 * mesmo produto e só saía um filamento por dia. O que diferencia fica: material (pla, petg, silk, velvet), marca e peça.
 */
const COMUNS_DO_NICHO: Record<string, Set<string>> = {
  impressao3d: new Set(['filamento', 'impressora', 'impressao', 'imprimir', 'alta', 'precisao', 'rolo', 'para', 'efeito', 'fdm', 'importado', 'diversa', 'variada', 'varia', 'varias', 'facil', 'acabamento']),
};

/** Palavras curtas (menos de 4 letras) que, no nicho, dizem que produto é: o material do filamento (PLA e ABS são produtos diferentes). */
const CURTAS_DO_NICHO: Record<string, Set<string>> = {
  impressao3d: new Set(['pla', 'abs', 'asa', 'tpu', 'pet', 'hips', 'pva', 'a1', 'p1s', 'x1c', 'k1']),
};

/** Parte das palavras do título mais curto que o outro precisa ter. Era 50%, mas cortava mais de 70% dos bons produtos de um dia; 60% ainda pega "Telha/Chapa Policarbonato Alveolar" (2 de 3). */
const RAZAO_MINIMA = 0.6;

/** As palavras que identificam o produto: só letras, 4 ou mais, sem as genéricas e sem plural ("telhas" = "telha"). */
function separarPalavras(titulo: string, nicho?: string): string[] {
  const comuns = nicho ? COMUNS_DO_NICHO[nicho] : undefined;
  const vistas = new Set<string>();
  for (const bruta of semAcento(titulo.toLowerCase()).split(nicho ? /[^a-z0-9]+/ : /[^a-z]+/)) {
    if (/[0-9]/.test(bruta) && !CURTAS_DO_NICHO[nicho ?? '']?.has(bruta)) continue;
    if (bruta.length < 4) {
      if (nicho && CURTAS_DO_NICHO[nicho]?.has(bruta)) vistas.add(bruta);
      continue;
    }
    const p = bruta.length > 4 && bruta.endsWith('s') ? bruta.slice(0, -1) : bruta;
    if (!GENERICAS.has(p) && !GENERICAS.has(bruta) && !comuns?.has(p) && !comuns?.has(bruta)) vistas.add(p);
  }
  return [...vistas];
}

/** O mesmo título é comparado com muitos outros ao montar o site: guarda o resultado. */
const PALAVRAS_JA_VISTAS = new Map<string, string[]>();
export function palavrasDoProduto(titulo: string, nicho?: string): string[] {
  const chave = `${nicho ?? ''}|${titulo}`;
  let palavras = PALAVRAS_JA_VISTAS.get(chave);
  if (!palavras) {
    if (PALAVRAS_JA_VISTAS.size > 20_000) PALAVRAS_JA_VISTAS.clear();
    PALAVRAS_JA_VISTAS.set(chave, (palavras = separarPalavras(titulo, nicho)));
  }
  return palavras;
}

/**
 * Os dois títulos falam do mesmo tipo de produto? Sim quando dividem pelo menos 2 palavras que identificam o produto e pelo menos
 * metade das palavras do mais curto ("Telha Policarbonato Alveolar" e "Chapa Policarbonato Alveolar Cristal" sim; "Fone Bluetooth"
 * e "Caixa de Som Bluetooth" não, porque só dividem "bluetooth"). Título de uma palavra só compara essa palavra.
 */
export function mesmoTipoDeProduto(a: string, b: string, nicho?: string): boolean {
  const pa = palavrasDoProduto(a, nicho);
  const pb = palavrasDoProduto(b, nicho);
  if (!pa.length || !pb.length) return false;
  const conjuntoB = new Set(pb);
  const comuns = pa.filter((p) => conjuntoB.has(p)).length;
  const menor = Math.min(pa.length, pb.length);
  // No nicho, um título genérico ("Filamento PLA 1kg") tem uma palavra só e bateria com todo PLA: lá são precisas 2 em comum.
  return comuns >= (nicho ? 2 : Math.min(2, menor)) && comuns / menor >= RAZAO_MINIMA;
}

/**
 * Melhor vendedor entre anúncios do mesmo tipo: a maior nota ganha; empate pela quantidade de vendas e, depois, pela pontuação.
 * Só compara nota (ou vendas) quando os DOIS têm esse dado: o Mercado Livre pela API vem sem nota e sem vendas, e não pode perder
 * para a Shopee só por isso; nesse caso decide a pontuação.
 */
export function melhorVendedor<T extends { nota?: number; vendas?: number; pontos: number }>(ofertas: T[]): T {
  const melhorDe = (a: T, b: T): T => {
    if (a.nota && b.nota && a.nota !== b.nota) return a.nota > b.nota ? a : b;
    if (a.vendas && b.vendas && a.vendas !== b.vendas) return a.vendas > b.vendas ? a : b;
    return b.pontos > a.pontos ? b : a;
  };
  return ofertas.reduce(melhorDe);
}

const MEDIDA = /^\d+([.,]\d+)?(ml|l|lt|litros?|kg|g|mg|cm|mm|m|w|v|gb|tb|mah|hz|pol|un|und|pcs|pc|k|x|d|h|a|em|in|cores|pecas|\d*x\d+\w*)$/;

/** Código de modelo no título ("a55", "520bt", "af30"): dois modelos diferentes não são o mesmo produto, mesmo com nome parecido. */
function modelos(titulo: string): string[] {
  return semAcento(titulo.toLowerCase()).split(/[^a-z0-9]+/).filter((p) => /[a-z]/.test(p) && /\d/.test(p) && p.length > 2 && !MEDIDA.test(p));
}

function modelosDiferentes(a: string, b: string): boolean {
  const ma = modelos(a);
  const mb = modelos(b);
  return ma.length > 0 && mb.length > 0 && !ma.some((m) => mb.includes(m));
}

/**
 * Tira os anúncios repetidos de uma lista já ordenada: mesmo produto, mesmo link, mesma foto, mesmo título ou mesmo tipo de produto
 * vendido por outra loja. Fica o de melhor nota e vendas, no lugar em que o primeiro deles aparecia. `soIguais` não junta os parecidos.
 */
export function semRepetidos<T extends { loja: string; idProduto: string; titulo: string; link: string; imagem?: string; categoria: string; nota?: number; vendas?: number; pontos: number }>(ofertas: T[], soIguais = false): T[] {
  const chaves = (o: T) => [`p:${o.loja}:${o.idProduto}`, `l:${o.link}`, `t:${semAcento(o.titulo.toLowerCase()).replace(/[^a-z0-9]+/g, ' ').trim()}`, ...(o.imagem ? [`i:${o.imagem}`] : [])];
  const grupos: T[][] = [];
  const donoDaChave = new Map<string, T[]>();
  for (const o of ofertas) {
    const grupo = chaves(o).map((c) => donoDaChave.get(c)).find(Boolean) ?? (soIguais ? undefined : grupos.find((g) => !modelosDiferentes(g[0]!.titulo, o.titulo) && mesmoTipoDeProduto(g[0]!.titulo, o.titulo, o.categoria)));
    if (grupo) grupo.push(o);
    else grupos.push([o]);
    const dono = grupo ?? grupos[grupos.length - 1]!;
    for (const c of chaves(o)) if (!donoDaChave.has(c)) donoDaChave.set(c, dono);
  }
  return grupos.map((g) => (soIguais ? g[0]! : melhorVendedor(g)));
}

/** O título é do mesmo tipo de algum dos recentes? Devolve o primeiro que bate. */
export function parecidoComAlgum(titulo: string, recentes: string[], nicho?: string): string | undefined {
  return recentes.find((r) => mesmoTipoDeProduto(titulo, r, nicho));
}
