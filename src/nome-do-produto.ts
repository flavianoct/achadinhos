/**
 * O nicho pelo NOME do produto. O anúncio começa dizendo o que vende ("Suporte de parede para secador", "Garrafa térmica academia"),
 * e as palavras soltas do resto do título confundem a contagem ("secador" é beleza, "academia" é esporte). Aqui vale o nome que aparece
 * primeiro, antes de "para"; no mesmo lugar, a expressão mais longa vence. Sem nenhum nome conhecido, quem decide é a contagem de palavras.
 * Escreva sem acento e em minúsculas. Só nomes que não deixam dúvida.
 */
const NOMES: Record<string, string[]> = {
  // Acessório de celular e miudeza: não é de nicho nenhum.
  geral: ['suporte celular', 'suporte de celular', 'suporte para celular', 'suporte carro celular', 'suporte para telefone', 'suporte smartphone', 'suporte veicular', 'suporte magnetico', 'capinha', 'pelicula', 'cabo hdmi', 'cabo usb', 'cabo carregador', 'pau de selfie', 'tripe de selfie', 'capa celular', 'capa para celular', 'capa de celular', 'revitalizador de farol'],
  casa: [
    'cozinha', 'colchonete', 'alvejante', 'limpadores perfumados', 'egg cooker', 'copo', 'garrafa', 'garrafa termica', 'garrafa inox', 'copo termico', 'caneca', 'jarra', 'chaleira', 'cafeteira', 'chopeira', 'pipoqueira', 'multiprocessador', 'processador de alimentos', 'batedeira', 'mixer', 'batedor', 'misturador mixer', 'espremedor', 'liquidificador', 'sanduicheira', 'air fryer', 'airfryer', 'fritadeira', 'cooktop', 'fogao', 'forno', 'micro-ondas', 'microondas', 'geladeira', 'frigobar', 'freezer', 'lavadora', 'aspirador', 'robo aspirador', 'ventilador', 'climatizador', 'ar condicionado', 'umidificador', 'purificador', 'cozedor', 'maquina de cozinhar ovos', 'maquina eletrica cozedor',
    'panela', 'frigideira', 'faqueiro', 'talheres', 'colher', 'bowl', 'pote', 'potes hermeticos', 'tampas', 'marmita', 'tabua', 'assadeira', 'escorredor', 'porta tempero',
    'jogo de cama', 'jogo de lencol', 'lencol', 'colcha', 'cobre leito', 'edredom', 'cobertor', 'travesseiro', 'toalha', 'cortina', 'tapete', 'almofada', 'capa de sofa', 'cabeceira', 'colchao',
    'mesa', 'cadeira', 'cadeira de escritorio', 'cadeira escritorio', 'sofa', 'estante', 'prateleira', 'armario', 'guarda roupa', 'rack', 'painel tv', 'arara', 'sapateira', 'cabideiro', 'cabide', 'varal', 'cesto', 'lixeira', 'organizador', 'espelho', 'quadro', 'papel de parede', 'luminaria', 'abajur', 'lampada', 'lustre', 'cascata cortina', 'chuveiro', 'chuveirao', 'torneira', 'piscina', 'vaso',
    'churrasqueira', 'ferro a vapor', 'ferro de passar', 'lava-loucas', 'lava-louca', 'lava loucas', 'taca', 'cuba', 'ralo inteligente', 'guarda sol', 'humidificador', 'torre de chopp', 'maquina de gelo', 'papa bolinha', 'removedor de bolinha', 'sabao liquido', 'sabao em po', 'amaciante', 'caixa termica', 'cooler termico', 'bolsa termica', 'saca rolhas', 'abridor de vinho',
    'suporte de shampoo', 'suporte porta shampoo', 'porta shampoo', 'suporte de parede', 'esfregador', 'escova limpeza', 'escova limpador', 'mop', 'vassoura', 'rodo', 'balde',
  ],
  beleza: [
    'perfume', 'parfum', 'deo parfum', 'eau de toilette', 'edt', 'edp', 'kaiak', 'antiolheiras', 'kit presente natura', 'modelador de barril', 'body spray', 'body mist', 'locao corporal', 'locao hidratante', 'creme corporal', 'hair protein', 'proteina capilar', 'mascara wella', 'skincare', 'fps60', 'fps50', 'body splash', 'colonia', 'shampoo', 'condicionador', 'mascara teia', 'mascara capilar', 'mascara de nutricao', 'cronograma capilar', 'oleo nutritivo', 'mascara de hidratacao', 'mascara facial', 'mascara desmaia', 'hidratacao ouro', 'hidratacao', 'marroquina', 'progressiva', 'renovadores faciais', 'finalizador', 'oleo finalizador', 'leave-in', 'clareador', 'hidratante', 'protetor solar', 'serum', 'eye cream', 'retinal', 'sabonete', 'desodorante',
    'gloss', 'glosslicious', 'batom', 'corretivo', 'rimel', 'maquiagem', 'cilios', 'esmalte', 'alicate de cuticula', 'cortador de unha', 'chapinha', 'prancha alisadora', 'prancha de cabelo', 'modelador triondas', 'modelador de cachos', 'triondas', 'babyliss', 'secador de cabelo', 'secador', 'escova secadora', 'escova rotativa', 'escova alisadora', 'barbeador', 'aparador', 'maquina de barbear', 'maquina de cortar cabelo', 'depilador',
  ],
  pet: ['bifinho', 'racao', 'petisco'],
  esporte: ['whey', 'whey protein', 'creatina', 'beta alanina', 'bcaa', 'glutamina', 'pre treino', 'proteina', 'protein', 'blend protein', 'barra de proteina', 'pasta de amendoim', 'termogenico', 'halter', 'kettlebell', 'anilha', 'esteira', 'bicicleta ergometrica', 'tapete de yoga', 'bola de futebol', 'bola de volei', 'bola basquete', 'bola de basquete', 'chuteira', 'hipercalorico', 'omega 3', 'colageno hidrolisado', 'multivitaminico', 'barra fixa', 'tenis corrida', 'tenis de corrida', 'luva de boxe', 'barraca', 'corda de pular'],
  moda: [
    'vestido', 'blusa', 'camisa', 'camiseta', 't-shirt', 'regata', 'cropped', 'top feminino', 'top fitness', 'top esportivo', 'top halter', 'top puma', 'top lupo', 'saia', 'short', 'bermuda', 'calca', 'legging', 'guarda-chuva', 'body feminino', 'macacao', 'macaquinho', 'conjunto feminino', 'conjunto masculino', 'jaqueta', 'casaco', 'moletom', 'blazer', 'pijama', 'camisola', 'lingerie', 'sutia', 'calcinha', 'cueca', 'boxer', 'meia', 'biquini', 'maio', 'cinta modeladora', 'pantufa',
    'tenis', 'sapato', 'sapatilha', 'sandalia', 'rasteirinha', 'chinelo', 'tamanco', 'bota', 'mochila', 'bolsa', 'mala', 'pochete', 'carteira', 'necessaire', 'cinto', 'bone', 'bracelete', 'pulseira de prata', 'corrente de prata', 'oculos de sol', 'relogio feminino', 'relogio masculino',
  ],
  games: ['the legend of zelda', 'super mario', 'pokemon legends', 'mario kart', 'metroid prime', 'jogo ps5', 'jogo ps4', 'jogo nintendo', 'jogo xbox'],
  tech: ['fonte de alimentacao', 'fonte redragon', 'nobreak'],
  bebe: ['triciclo', 'velotrol', 'carrinhos de friccao', 'pista de carrinhos', 'boneco', 'boneca', 'funko', 'brinquedo', 'massinha', 'jogo detetive', 'jogo de tabuleiro', 'blocos de montar', 'mattel', 'hot wheels', 'lego'],
  ferramentas: ['parafusadeira', 'furadeira', 'martelete', 'esmerilhadeira', 'lixadeira', 'serra', 'chave de impacto', 'jogo de chave', 'jogo de bits', 'jogo de soquetes', 'jogo de ferramentas', 'kit de ferramentas', 'jogo de alicates', 'misturador de tinta', 'discos diamantado', 'disco diamantado', 'filtro de linha', 'soprador', 'mini soprador', 'macarico', 'tinta latex', 'wd40', 'wd-40', 'desengripante', 'refletores', 'refletor', 'lanterna', 'trena', 'multimetro'],
};

const TODOS: Array<[nicho: string, nome: string, regra: RegExp]> = Object.entries(NOMES).flatMap(([nicho, nomes]) =>
  nomes.map((n): [string, string, RegExp] => [nicho, n, new RegExp(`(?<![a-z0-9])${n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}s?(?![a-z0-9])`)]),
);

/** `titulo` sem acento e em minúsculas. Devolve o nicho e o nome que decidiu, ou undefined. */
export function nichoPeloNome(titulo: string): { nicho: string; nome: string } | undefined {
  const t = titulo.replace(/\s+/g, ' ');
  // Depois de "para" vem quem usa ou onde usa, e não o produto.
  const corte = t.search(/ (?:para|pra|p\/|compativel|compativeis) /);
  const inicio = corte > 0 ? t.slice(0, corte) : t;
  let melhor: { nicho: string; nome: string; em: number } | undefined;
  for (const [nicho, nome, regra] of TODOS) {
    // Nome que já traz o "para" ("suporte para celular") procura no título inteiro.
    const m = regra.exec(nome.includes(' para ') ? t : inicio);
    if (m && (!melhor || m.index < melhor.em || (m.index === melhor.em && nome.length > melhor.nome.length))) melhor = { nicho, nome, em: m.index };
  }
  return melhor && { nicho: melhor.nicho, nome: melhor.nome };
}
