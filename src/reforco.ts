/**
 * Reforço dos guias para o Google. Os quatro que já estavam perto da primeira página (Search Console, 01/01/2027) têm título e perguntas próprios:
 * título e descrição com as palavras que as pessoas pesquisam, e respostas curtas logo no começo.
 * As respostas com produto e preço saem dos dados do próprio guia; as fixas não afirmam nada sobre um produto específico.
 */
import type { PerguntaFrequente } from './guias.ts';
import { formatarPreco, formatarVendas } from './mensagem.ts';

export interface ProdutoDoReforco {
  titulo: string;
  preco: number;
  nota?: number;
  vendas?: number;
  /** O robô viu este preço há pouco: só estes entram em frase com preço. */
  recente: boolean;
}

interface Reforco {
  titulo?: (ano: string, quantos: number) => string;
  /** "mouse gamer": como a pessoa digita. */
  nome: string;
  artigo: 'o' | 'a';
  fixas: PerguntaFrequente[];
}

/** Os outros guias: o nome no singular e o gênero bastam para as respostas que saem dos dados. */
const NOMES: Record<string, [nome: string, artigo: 'o' | 'a']> = {
  'fones-bluetooth': ['fone de ouvido bluetooth', 'o'],
  smartwatches: ['smartwatch', 'o'],
  celulares: ['celular', 'o'],
  notebooks: ['notebook', 'o'],
  'smart-tvs': ['smart TV', 'a'],
  monitores: ['monitor', 'o'],
  ssds: ['SSD', 'o'],
  'air-fryers': ['air fryer', 'a'],
  'aspiradores-robo': ['aspirador robô', 'o'],
  'aspiradores-de-po': ['aspirador de pó', 'o'],
  cafeteiras: ['cafeteira', 'a'],
  liquidificadores: ['liquidificador', 'o'],
  ventiladores: ['ventilador', 'o'],
  geladeiras: ['geladeira', 'a'],
  'micro-ondas': ['micro-ondas', 'o'],
  'cadeiras-gamer': ['cadeira gamer', 'a'],
  'cadeiras-de-escritorio': ['cadeira de escritório', 'a'],
  colchoes: ['colchão', 'o'],
  'whey-protein': ['whey protein', 'o'],
  creatinas: ['creatina', 'a'],
  'tenis-de-corrida': ['tênis de corrida', 'o'],
  'teclados-mecanicos': ['teclado mecânico', 'o'],
  'headsets-gamer': ['headset gamer', 'o'],
  'roteadores-wifi': ['roteador wi-fi', 'o'],
  'power-banks': ['power bank', 'o'],
  tablets: ['tablet', 'o'],
  'cameras-de-seguranca': ['câmera de segurança', 'a'],
  furadeiras: ['furadeira e parafusadeira', 'a'],
  'panelas-eletricas': ['panela elétrica', 'a'],
  'secadores-de-cabelo': ['secador de cabelo', 'o'],
  'barbeadores-eletricos': ['barbeador elétrico', 'o'],
  'consoles-de-video-game': ['console de videogame', 'o'],
  'tenis-casuais': ['tênis casual', 'o'],
  'relogios-masculinos': ['relógio masculino', 'o'],
  'relogios-femininos': ['relógio feminino', 'o'],
  'oculos-de-sol': ['óculos de sol', 'o'],
  'bolsas-femininas': ['bolsa feminina', 'a'],
  'chinelos-e-sandalias': ['chinelo ou sandália', 'o'],
  vestidos: ['vestido', 'o'],
  'conjuntos-femininos': ['conjunto feminino', 'o'],
  'blusas-femininas': ['blusa feminina', 'a'],
  'calcas-femininas': ['calça feminina', 'a'],
  'camisetas-masculinas': ['camiseta masculina', 'a'],
  'calcas-masculinas': ['calça masculina', 'a'],
};

export const REFORCOS: Record<string, Reforco> = {
  ...Object.fromEntries(Object.entries(NOMES).map(([slug, [nome, artigo]]) => [slug, { nome, artigo, fixas: [] }])),
  'mouses-gamer': {
    titulo: (ano, n) => `Mouse gamer: os ${n} melhores de ${ano}, com preço`,
    nome: 'mouse gamer',
    artigo: 'o',
    fixas: [
      { pergunta: 'Quantos DPI um mouse gamer precisa ter?', resposta: 'Menos do que os anúncios fazem parecer. DPI é a sensibilidade do ponteiro, e número alto não significa mouse melhor. Mais importante é poder ajustar a sensibilidade e ter um sensor preciso.' },
      { pergunta: 'Mouse gamer com fio ou sem fio?', resposta: 'Com fio costuma custar menos, não depende de bateria e tem atraso mínimo. Sem fio dá mais liberdade na mesa, e os de boa marca já são rápidos o bastante para a maioria das pessoas.' },
    ],
  },
  'bermudas-masculinas': {
    titulo: (ano, n) => `Bermudas masculinas: as ${n} melhores de ${ano}, com preço`,
    nome: 'bermuda masculina',
    artigo: 'a',
    fixas: [
      { pergunta: 'Qual é o melhor tecido para bermuda masculina?', resposta: 'Depende do uso. Tactel, poliéster e poliamida secam rápido e vão bem no treino e na praia. Algodão e moletom são mais confortáveis no dia a dia. Jeans e sarja servem melhor para sair.' },
      { pergunta: 'Como acertar o tamanho da bermuda pela internet?', resposta: 'Meça a cintura e o comprimento de uma bermuda que já serve bem e compare com a tabela do vendedor, em centímetros. O mesmo "M" muda de um fabricante para outro.' },
    ],
  },
  mochilas: {
    titulo: (ano, n) => `Mochilas: as ${n} melhores de ${ano} e as mais vendidas`,
    nome: 'mochila',
    artigo: 'a',
    fixas: [
      { pergunta: 'Quantos litros deve ter uma mochila para o dia a dia?', resposta: 'Cerca de 20 a 30 litros costuma bastar para escola, faculdade e trabalho. Viagens curtas pedem mais espaço. Se for levar notebook, confira o tamanho de tela que cabe no compartimento.' },
      { pergunta: 'Mochila impermeável protege mesmo da chuva?', resposta: 'O tecido segura a chuva leve, mas a água pode entrar pelos zíperes e costuras. Para chuva forte ou aparelho eletrônico, use também uma capa de chuva para mochila.' },
    ],
  },
  'caixas-de-som-bluetooth': {
    titulo: (ano, n) => `Melhores caixas de som bluetooth de ${ano}: top ${n} e preços`,
    nome: 'caixa de som bluetooth',
    artigo: 'a',
    fixas: [
      { pergunta: 'Caixa de som bluetooth pode molhar?', resposta: 'Só se o fabricante informar a proteção. IPX5 aguenta respingos e chuva. Para piscina ou praia, procure IPX7 ou maior. Sem essa informação no anúncio, trate a caixa como se não pudesse molhar.' },
      { pergunta: 'Quantos watts precisa ter uma caixa de som bluetooth?', resposta: 'Para um quarto ou a mesa de trabalho, uma caixa pequena já resolve. Compare sempre a potência em RMS, porque o número em PMPO costuma ser inflado. No grave, o tamanho da caixa pesa mais do que os watts.' },
    ],
  },
};

/** O título que aparece no Google. Passando de 60 letras, ele seria cortado: fica a forma curta. */
export function tituloReforcado(slug: string, plural: string, ano: string, quantos: number): string {
  const proprio = REFORCOS[slug]?.titulo?.(ano, quantos);
  if (proprio) return proprio;
  const comPreco = `Melhores ${plural} de ${ano}: top ${quantos} e preços`;
  return comPreco.length <= 60 ? comPreco : `Melhores ${plural} de ${ano} (Top ${quantos})`;
}

const comNota = (p: ProdutoDoReforco) => [p.nota ? `nota ${p.nota.toFixed(1).replace('.', ',')}` : '', p.vendas ? `${formatarVendas(p.vendas)} vendidos` : ''].filter(Boolean).join(' e ');
const maisBarato = (itens: ProdutoDoReforco[]) => itens.filter((p) => p.recente && (p.nota ?? 0) >= 4.7).sort((a, b) => a.preco - b.preco)[0];

export function respostasRapidas(slug: string, itens: ProdutoDoReforco[], marcas: string[]): PerguntaFrequente[] {
  const r = REFORCOS[slug];
  if (!r) return [];
  const o = r.artigo;
  const lista: PerguntaFrequente[] = [];
  const vendido = itens.filter((p) => p.vendas).sort((a, b) => b.vendas! - a.vendas!)[0];
  if (vendido) lista.push({ pergunta: `Qual é ${o} ${r.nome} mais vendid${o}?`, resposta: `Entre os produtos deste guia, ${o} mais vendid${o} é "${vendido.titulo}", com ${comNota(vendido)} na loja.` });
  const barato = maisBarato(itens);
  if (barato) lista.push({ pergunta: `Qual ${r.nome} é bo${o === 'a' ? 'a' : 'm'} e barat${o}?`, resposta: `O menor preço entre os bem avaliados é o de "${barato.titulo}", que vimos por ${formatarPreco(barato.preco)}, com ${comNota(barato)}. O preço pode mudar a qualquer momento.` });
  if (marcas.length >= 2) lista.push({ pergunta: `Qual é a melhor marca de ${r.nome}?`, resposta: `Não há uma melhor para todo mundo. Nas ofertas que acompanhamos aparecem ${marcas.slice(0, -1).join(', ')} e ${marcas.at(-1)}. Compare o preço de cada uma na tabela "Marca contra marca" e escolha pelo seu uso e pelo quanto quer gastar.` });
  return [...lista, ...r.fixas];
}

export function descricaoReforcada(slug: string, itens: ProdutoDoReforco[], ano: string): string | undefined {
  const r = REFORCOS[slug];
  if (!r) return undefined;
  const barato = maisBarato(itens);
  const nome = r.nome[0]!.toUpperCase() + r.nome.slice(1);
  return `${nome}${barato ? ` a partir de ${formatarPreco(barato.preco)}` : ''}: compare ${itens.length} opções de ${ano} por nota, vendas e preço. Veja ${r.artigo} mais vendid${r.artigo}, ${r.artigo} mais barat${r.artigo} e como escolher.`;
}
