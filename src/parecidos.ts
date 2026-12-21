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
export function palavrasDoProduto(titulo: string, nicho?: string): string[] {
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

/** O título é do mesmo tipo de algum dos recentes? Devolve o primeiro que bate. */
export function parecidoComAlgum(titulo: string, recentes: string[], nicho?: string): string | undefined {
  return recentes.find((r) => mesmoTipoDeProduto(titulo, r, nicho));
}
