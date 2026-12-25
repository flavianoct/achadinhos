/**
 * "Marca contra marca": o melhor produto de cada marca, do mesmo tipo, lado a lado. Responde à dúvida de quem vai comprar
 * ("Mondial ou Britânia?") só com número que o robô viu: preço, tamanho, nota e vendas. Nada de opinião sobre o que não foi testado.
 */
import { elegivelParaGuia, pontuacaoDoGuia, tipoDeGuia } from './guias.ts';
import { normalizar } from './categoria.ts';
import { formatarPreco, formatarVendas } from './mensagem.ts';
import { ehMarca } from './precos.ts';
import type { Oferta } from './types.ts';

export interface ProdutoDaMarca {
  marca: string;
  tamanho?: string;
  oferta: Oferta;
  vistoEm: number;
}

/** Quantas marcas cabem na comparação sem virar outra lista comprida. */
export const MAXIMO_DE_MARCAS = 6;

const SIGLAS = new Set(['lg', 'aoc', 'tcl', 'hq', 'jbl', 'qcy', 'tgt', 'wap', 'dux', 'ftw', 'asus', 'hp']);

/** Nomes diferentes da mesma marca, e a escrita certa das que não são só a primeira letra maiúscula. */
const NOME_DA_MARCA: Record<string, string> = {
  redmi: 'Xiaomi', tapo: 'TP-Link', 'tp-link': 'TP-Link', titanium: 'Max Titanium', britania: 'Britânia', karcher: 'Kärcher',
  sony: 'Sony', integralmedica: 'Integralmédica', probiotica: 'Probiótica', gama: 'GA.MA', loreal: "L'Oréal", hyperx: 'HyperX', sandisk: 'SanDisk', playstation: 'PlayStation',
};
/** Em outros produtos, estes nomes são o aparelho em que ele funciona ("Headset P2 Xbox"). */
const SO_CONSOLE = new Set(['xbox', 'playstation', 'nintendo', 'dualshock', 'dualsense']);

/** A marca do produto pelo título, com a escrita certa para mostrar. "Fone para iPhone" não tem marca: ali ela é do aparelho. */
export function marcaDoTitulo(titulo: string, tipo = ''): string | undefined {
  const inicio = titulo.split(/\s(?:para|pra|p\/|compat[ií]ve(?:l|is)|tipo|estilo|similar)\s/i)[0]!;
  for (const palavra of inicio.split(/[\s,()|/]+/)) {
    const p = normalizar(palavra);
    if (!ehMarca(p) || (SO_CONSOLE.has(p) && tipo !== 'consoles-de-video-game')) continue;
    if (p === 'sony' && tipo === 'consoles-de-video-game') return 'PlayStation';
    return NOME_DA_MARCA[p] ?? (SIGLAS.has(p) ? p.toUpperCase() : p.charAt(0).toUpperCase() + p.slice(1));
  }
  return undefined;
}

/** A medida que separa produtos do mesmo tipo: litros, polegadas, GB, gramas ou mAh. Só a que faz sentido para o tipo. */
const MEDIDAS: Array<[tipos: string[], regra: RegExp, unidade: string]> = [
  [['air-fryers', 'liquidificadores', 'geladeiras', 'micro-ondas', 'panelas-eletricas', 'cafeteiras', 'aspiradores-de-po'], /(\d+(?:[.,]\d+)?)\s?(?:litros?|lts?|l)\b/, ' L'],
  [['smart-tvs', 'monitores', 'notebooks', 'tablets'], /(\d{2}(?:[.,]\d+)?)\s?(?:polegadas|pol\b|"|”|''|´´)/, ' polegadas'],
  [['ssds', 'celulares'], /(\d+)\s?(tb|gb)\b/, ''],
  [['whey-protein', 'creatinas'], /(\d+(?:[.,]\d+)?)\s?(kg|g)\b/, ''],
  [['power-banks'], /(\d+(?:\.\d{3})?)\s?mah\b/, ' mAh'],
  [['ventiladores'], /(\d{2})\s?cm\b/, ' cm'],
];

export function tamanhoDoTitulo(titulo: string, tipo: string): string | undefined {
  const regra = MEDIDAS.find(([tipos]) => tipos.includes(tipo));
  if (!regra) return undefined;
  const achadas = [...normalizar(titulo).matchAll(new RegExp(regra[1].source, 'g'))]
    // Em celular, "4GB" é a memória RAM; o tamanho é o armazenamento.
    .filter((m) => tipo !== 'celulares' || m[2] === 'tb' || Number(m[1]) >= 64)
    .map((m) => {
      if (regra[2] === ' mAh') return `${Number(m[1]!.replace('.', '')).toLocaleString('pt-BR')} mAh`;
      return `${m[1]!.replace('.', ',')}${m[2] ? ` ${m[2] === 'kg' || m[2] === 'g' ? m[2] : m[2].toUpperCase()}` : regra[2]}`;
    });
  // "Creatina 1kg, 500g, 300g": o anúncio tem várias opções e não dá para saber de qual é o preço.
  return new Set(achadas).size === 1 ? achadas[0] : undefined;
}

/** O melhor de cada marca (nota e vendas), as marcas mais fortes primeiro. Com menos de duas marcas não há o que comparar. */
export function compararMarcas(candidatos: Array<{ oferta: Oferta; vistoEm: number }>, tipo: string): ProdutoDaMarca[] {
  const porMarca = new Map<string, { oferta: Oferta; vistoEm: number }>();
  for (const c of candidatos) {
    if (!elegivelParaGuia(c.oferta) || tipoDeGuia(c.oferta.titulo)?.slug !== tipo) continue;
    const marca = marcaDoTitulo(c.oferta.titulo, tipo);
    if (!marca) continue;
    const atual = porMarca.get(marca);
    if (!atual || pontuacaoDoGuia(c.oferta) > pontuacaoDoGuia(atual.oferta)) porMarca.set(marca, c);
  }
  const lista = [...porMarca]
    .sort((a, b) => pontuacaoDoGuia(b[1].oferta) - pontuacaoDoGuia(a[1].oferta))
    .slice(0, MAXIMO_DE_MARCAS)
    .map(([marca, c]) => ({ marca, oferta: c.oferta, vistoEm: c.vistoEm, ...(tamanhoDoTitulo(c.oferta.titulo, tipo) ? { tamanho: tamanhoDoTitulo(c.oferta.titulo, tipo)! } : {}) }));
  return lista.length >= 2 ? lista : [];
}

const nota = (o: Oferta) => o.nota!.toFixed(1).replace('.', ',');

/** Até 3 respostas "X ou Y?": primeiro os pares do mesmo tamanho, que são a comparação justa. */
export function duvidasEntreMarcas(lista: ProdutoDaMarca[]): Array<{ pergunta: string; resposta: string }> {
  const pares = lista.flatMap((a, i) => lista.slice(i + 1).map((b, j) => ({ a, b, igual: Boolean(a.tamanho && a.tamanho === b.tamanho), ordem: i + j })));
  // Sem o mesmo tamanho, só vale comparar com nota dos dois e preço parecido: dizer apenas "custa menos" não tira dúvida de ninguém.
  const justos = pares.filter(({ a, b, igual }) => igual || (a.oferta.nota && b.oferta.nota && Math.max(a.oferta.preco, b.oferta.preco) / Math.min(a.oferta.preco, b.oferta.preco) <= 1.8));
  return justos
    .sort((x, y) => Number(y.igual) - Number(x.igual) || x.ordem - y.ordem)
    .slice(0, 3)
    .map(({ a, b, igual }) => {
      const [barato, caro] = a.oferta.preco <= b.oferta.preco ? [a, b] : [b, a];
      const frases: string[] = [];
      const diferenca = caro.oferta.preco - barato.oferta.preco;
      frases.push(diferenca >= caro.oferta.preco * 0.02 ? `${barato.marca} custa ${formatarPreco(diferenca)} a menos` : 'Os dois custam praticamente o mesmo');
      if (a.oferta.nota && b.oferta.nota) {
        const [melhor, outro] = a.oferta.nota >= b.oferta.nota ? [a, b] : [b, a];
        frases.push(nota(a.oferta) === nota(b.oferta) ? `a nota de quem comprou é igual (${nota(a.oferta)})` : `${melhor.marca} tem nota maior (${nota(melhor.oferta)} contra ${nota(outro.oferta)})`);
      }
      if (a.oferta.vendas && b.oferta.vendas) {
        const [mais, menos] = a.oferta.vendas >= b.oferta.vendas ? [a, b] : [b, a];
        if (mais.oferta.vendas! >= menos.oferta.vendas! * 1.2) frases.push(`${mais.marca} vendeu mais (${formatarVendas(mais.oferta.vendas!)} contra ${formatarVendas(menos.oferta.vendas!)})`);
      }
      const tamanhos = igual ? ` Os dois têm ${a.tamanho}.` : a.tamanho && b.tamanho ? ` Atenção ao tamanho: ${a.marca} tem ${a.tamanho} e ${b.marca} tem ${b.tamanho}.` : '';
      return { pergunta: `${a.marca} ou ${b.marca}?`, resposta: `${frases.join('; ')}.${tamanhos}` };
    });
}
