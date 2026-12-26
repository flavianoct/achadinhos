import { ehEletronico } from './eletronicos.ts';
import { parteDoProduto } from './partes.ts';
import { nichoPeloNome } from './nome-do-produto.ts';

/**
 * Classifica a oferta por palavras do título, em dois passos:
 *  1. cada categoria soma pontos pelas palavras que aparecem (palavra inteira, sem acento, plural simples);
 *     palavra nas 4 primeiras do título vale o dobro, porque o nome do produto vem primeiro;
 *  2. vence a categoria com mais pontos; no empate, a que vem primeiro na lista abaixo.
 * Assim "Relógio Smartwatch Bluetooth" vira tech (2 palavras) e não moda (1), e anúncio sem palavra
 * conhecida fica em "geral" em vez de ser chutado.
 * Escreva as palavras sem acento e em minúsculas.
 */
const REGRAS: Array<[categoria: string, palavras: string[]]> = [
  // Impressão 3D vem antes de tech: "Impressora 3D" é do nicho, não de eletrônicos (a palavra "impressora" sozinha continua em tech).
  // Palavras ambíguas fora do nicho (abs = freio, tpu = capinha de celular, resina = unha e artesanato) só valem com o complemento.
  [
    'impressao3d',
    ['impressora 3d', 'impressao 3d', 'impressoras 3d', 'filamento', 'pla', 'petg', 'filamento abs', 'filamento tpu', 'filamento asa', 'resina 3d', 'resina uv', 'resina lavavel', 'resina para impressora', 'bambu lab', 'bambulab', 'creality', 'elegoo', 'anycubic', 'prusa', 'flashforge', 'sovol', 'kingroon', 'ender 3', 'ender-3', 'hotend', 'extrusora', 'extrusor', 'nozzle', 'mesa pei', 'placa pei', 'chapa pei', 'cama aquecida', 'secador de filamento', 'caneta 3d', 'scanner 3d'],
  ],
  ['games', ['playstation', 'ps5', 'ps4', 'xbox', 'nintendo', 'gamer', 'joystick', 'gamepad', 'videogame']],
  ['pet', ['pet', 'cachorro', 'gato', 'racao', 'coleira', 'arranhador', 'caes']],
  ['bebe', ['bebe', 'fralda', 'infantil', 'mamadeira', 'chupeta', 'brinquedo']],
  [
    'tech',
    ['celular', 'smartphone', 'iphone', 'galaxy', 'xiaomi', 'notebook', 'tablet', 'fone', 'headset', 'bluetooth', 'ssd', 'pendrive', 'carregador', 'smartwatch', 'monitor', 'teclado', 'mouse', 'tv', 'smart tv', 'caixa de som', 'roteador', 'camera', 'power bank', 'cabo usb', 'echo dot', 'alexa', 'kindle', 'notebook gamer', 'webcam', 'impressora', 'fone de ouvido', 'earbuds'],
  ],
  [
    'casa',
    ['air fryer', 'fritadeira', 'panela', 'liquidificador', 'aspirador', 'cafeteira', 'ventilador', 'geladeira', 'micro-ondas', 'microondas', 'lencol', 'toalha', 'travesseiro', 'organizador', 'cozinha', 'luminaria', 'cadeira', 'mesa', 'colchao', 'lavadora', 'ferro de passar', 'sanduicheira', 'garrafa termica', 'pote', 'frigideira', 'edredom', 'cortina', 'talher', 'cobertor', 'lixeira', 'jogo de panelas', 'airfryer'],
  ],
  ['beleza', ['perfume', 'maquiagem', 'batom', 'shampoo', 'creme', 'hidratante', 'secador', 'chapinha', 'barbeador', 'protetor solar', 'skincare', 'serum', 'esmalte', 'condicionador', 'sabonete', 'desodorante', 'rimel', 'base facial']],
  ['esporte', ['academia', 'halter', 'bicicleta', 'bike', 'corrida', 'whey', 'creatina', 'suplemento', 'yoga', 'futebol', 'chuteira', 'esteira', 'kettlebell', 'bola de futebol', 'luva de boxe', 'tapete de yoga']],
  ['moda', ['tenis', 'camiseta', 'camisa', 'calca', 'vestido', 'bolsa', 'mochila', 'relogio', 'oculos', 'jaqueta', 'sandalia', 'meia', 'cueca', 'sutia', 'moletom', 'bermuda', 'blusa', 'chinelo', 'cinto', 'carteira', 'pijama', 'legging']],
  ['ferramentas', ['furadeira', 'parafusadeira', 'ferramenta', 'chave de fenda', 'serra', 'trena', 'alicate']],
];

/**
 * Palavras a mais de cada nicho (produtos que caíam em "geral" e escondiam moda, beleza e outros nichos dos grupos).
 * Ficam separadas da lista principal só para ser fácil acrescentar mais.
 */
const PALAVRAS_EXTRAS: Record<string, string[]> = {
  impressao3d: ['3d printer', 'fdm', 'msla', 'impressora de resina', 'bico de impressora', 'bico para impressora', 'bicos 0.4', 'tubo ptfe', 'heatbreak', 'termistor', 'cartucho de aquecimento', 'fep', 'lavagem e cura', 'wash and cure', 'sunlu', 'esun', 'voolt', '3dlab', '3d lab', 'polymaker', 'kobra', 'ams lite', 'k1 max', 'a1 mini', 'p1s', 'x1 carbon', 'bico endurecido', 'carretel de filamento'],
  pet: ['cao', 'gaiola', 'calopsita', 'periquito', 'passaro', 'viveiro', 'aquario', 'caixa de transporte', 'comedouro', 'bebedouro', 'tapete higienico', 'granulado', 'formula natural'],
  bebe: ['babador', 'berco', 'enxoval', 'mordedor', 'pelucia', 'boneca', 'carrinho de bebe', 'cadeirinha', 'lenco umedecido', 'banheira', 'quebra-cabeca', 'lego', 'educativo'],
  tech: ['placa mae', 'placa-mae', 'motherboard', 'water cooler', 'watercooler', 'soundbar', 'laptop', 'boombox', 'partybox', 'smart band', 'smart watch', 'radio portatil', 'impressora multifuncional', 'hub usb', 'hd externo', 'nobreak', 'no break', 'estabilizador', 'pilha', 'bateria recarregavel', 'adaptador', 'projetor', 'tela de projecao', 'comunicador', 'radio comunicador', 'cartao de memoria', 'micro sd', 'pen drive', 'placa de video', 'processador', 'gabinete', 'tomada inteligente', 'drone', 'gopro', 'airpods', 'relogio inteligente', 'controle remoto',
    // Celular e acessórios (grupo de celular e eletrônicos). Só palavras que não confundem com casa: "samsung" e "lg" sozinhos também são geladeira e lavadora.
    'redmi', 'poco x', 'poco f', 'poco m', 'xiaomi poco', 'realme', 'motorola', 'moto g', 'moto e', 'capinha', 'capa para celular', 'capa de celular', 'capa celular', 'pelicula', 'pelicula de vidro', 'carregador turbo', 'cabo usb-c', 'cabo tipo c', 'cabo lightning', 'carregador por inducao', 'carregador portatil', 'ipad', 'macbook', 'apple watch', 'mi band', 'jbl', 'headphone', 'tws', 'roteador wifi', 'repetidor', 'repetidor wifi', 'fire tv', 'chromecast', 'ring light', 'microfone', 'gimbal', 'lampada inteligente', 'camera wifi', 'camera de seguranca'],
  casa: ['almofada', 'futon', 'colchonete', 'chaleira', 'jarra', 'limpeza', 'vassoura', 'rodo', 'mop', 'balde', 'tapete', 'espelho', 'prateleira', 'varal', 'cabide', 'caneca', 'copo', 'marmita', 'faca', 'tabua', 'ralador', 'assadeira', 'umidificador', 'purificador', 'piscina', 'sofa', 'estante', 'armario', 'decoracao', 'quadro', 'vaso', 'travesseiros', 'alvejante', 'detergente'],
  beleza: ['prancha', 'alisador', 'alisadora', 'modeladora', 'cacheadora', 'cilios', 'gloss', 'mascara facial', 'mascara capilar', 'depilador', 'escova secadora', 'cabelo', 'unha', 'corretivo', 'pincel', 'sombra', 'delineador', 'tonico', 'tintura', 'leave-in', 'oleo capilar', 'acido hialuronico', 'vitamina c', 'eye cream', 'cream', 'lip', 'maquina de cortar', 'aparador', 'body splash', 'colonia', 'kit capilar', 'finalizador', 'gel'],
  esporte: ['bola', 'basquete', 'volei', 'boxe', 'muaythai', 'protetor bucal', 'corda de pular', 'faixa elastica', 'caneleira', 'shaker', 'patins', 'skate', 'natacao', 'barraca', 'camping', 'pesca', 'anilha', 'proteina', 'pre treino', 'joelheira', 'luva de academia', 'garrafa academia', 'squeeze'],
  moda: ['short', 'saia', 'cropped', 'regata', 'camisola', 'biquini', 'maio', 'macacao', 'cardigan', 'casaco', 'blazer', 'jeans', 'bone', 'gorro', 'cachecol', 'gravata', 'mala', 'sapato', 'sapatilha', 'bota', 'tamanco', 'rasteirinha', 'slide', 'lingerie', 'calcinha', 'colete', 'polo', 'suspensorio', 'pulseira', 'colar', 'brinco', 'anel', 'bijuteria', 'tiara', 'lenco', 'pochete', 'necessaire', 'bolsa transversal', 'carteira masculina'],
  ferramentas: ['talha', 'terminal', 'conector eletrico', 'pontas', 'bits', 'soquete', 'maleta de ferramentas', 'martelo', 'esmerilhadeira', 'lixadeira', 'compressor', 'solda', 'multimetro', 'fita isolante', 'refletor', 'holofote', 'lanterna', 'nivel', 'parafuso', 'broca', 'pulverizador', 'bomba submersa', 'mangueira', 'cadeado', 'fechadura', 'extensao eletrica', 'disco de corte', 'chave'],
};

/**
 * Palavra de pet quase nunca é ambígua ("cachorro", "gato", "pet"), então vale em dobro contra as palavras de casa e moda do mesmo anúncio (cama colchonete almofada PARA CACHORRO).
 * Impressão 3D também: "filamento", "PETG", "Creality" só aparecem em anúncio do nicho, mesmo com "mesa", "bico" ou "impressora" no título.
 */
const PESO_DO_NICHO: Record<string, number> = { pet: 2, impressao3d: 2 };

/** Minúsculas e sem acento, para comparar texto. */
export function normalizar(texto: string): string {
  return texto
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '');
}

function escapar(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Verdadeiro se `palavra` aparece como palavra inteira (não como pedaço de outra). */
export function contemPalavra(textoNormalizado: string, palavra: string): boolean {
  const re = new RegExp(`(^|[^a-z0-9])${escapar(normalizar(palavra))}s?([^a-z0-9]|$)`);
  return re.test(textoNormalizado);
}

/** Nome para mostrar de cada categoria (nicho) nos painéis e nas mensagens. */
export const NICHOS: Record<string, { nome: string; emoji: string }> = {
  tech: { nome: 'Eletrônicos', emoji: '📱' },
  games: { nome: 'Games', emoji: '🎮' },
  moda: { nome: 'Moda', emoji: '👕' },
  casa: { nome: 'Casa & Cozinha', emoji: '🏠' },
  esporte: { nome: 'Esportes', emoji: '🏋️' },
  beleza: { nome: 'Beleza', emoji: '💄' },
  bebe: { nome: 'Bebê & Infantil', emoji: '🧸' },
  pet: { nome: 'Pet', emoji: '🐶' },
  ferramentas: { nome: 'Ferramentas', emoji: '🔧' },
  impressao3d: { nome: 'Impressão 3D', emoji: '🖨️' },
  geral: { nome: 'Geral', emoji: '🛍️' },
};

/** Todas as chaves de categoria que o robô conhece. */
export const CATEGORIAS: string[] = Object.keys(NICHOS);

/** As chaves dos nichos que já vêm com o robô (sem os criados pelo dono). */
export const NICHOS_DE_FABRICA: string[] = [...CATEGORIAS];

export interface NichoNovo {
  chave: string;
  nome: string;
  emoji: string;
  /** Servem para reconhecer a oferta pelo título e também como buscas na loja. */
  palavras: string[];
}

let novos: NichoNovo[] = [];

/** As palavras de busca de um nicho criado pelo dono (vazio para os de fábrica). */
export function buscasDoNichoNovo(chave: string): string[] {
  return novos.find((n) => n.chave === chave)?.palavras ?? [];
}

/**
 * NICHOS_NOVOS=perfumaria:Perfumaria:🌸:perfume importado;body splash,vinhos:Vinhos:🍷:vinho tinto;taca de vinho
 * Nichos criados pelo dono (página Configurar), separados por vírgula. O que estiver errado vira aviso e fica de fora.
 */
export function lerNichosNovos(texto: string | undefined, avisos: string[] = []): NichoNovo[] {
  const lidos: NichoNovo[] = [];
  for (const item of (texto ?? '').split(',').map((x) => x.trim()).filter(Boolean)) {
    const [chave = '', nome = '', emoji = '', lista = ''] = item.split(':').map((x) => x.trim());
    const palavras = [...new Set(lista.split(';').map((p) => p.trim().toLowerCase()).filter((p) => p.length > 1))];
    if (!/^[a-z][a-z0-9]{1,23}$/.test(chave) || !nome) avisos.push(`NICHOS_NOVOS: "${item.slice(0, 40)}" precisa ser chave:Nome:emoji:palavra;palavra.`);
    else if (NICHOS_DE_FABRICA.includes(chave) || lidos.some((n) => n.chave === chave)) avisos.push(`NICHOS_NOVOS: o nicho "${chave}" já existe.`);
    else if (!palavras.length) avisos.push(`NICHOS_NOVOS: o nicho "${chave}" está sem palavras.`);
    else lidos.push({ chave, nome, emoji: emoji || '🏷️', palavras });
  }
  return lidos;
}

/** Põe os nichos do dono em vigor (troca os de antes). As listas são as mesmas em todo o robô, por isso mudam no lugar. */
export function definirNichosNovos(lista: NichoNovo[]): void {
  for (const n of novos) delete NICHOS[n.chave];
  novos = lista;
  for (const n of novos) NICHOS[n.chave] = { nome: n.nome, emoji: n.emoji };
  // "geral" continua por último: é o que não se encaixa em nenhum.
  CATEGORIAS.splice(0, CATEGORIAS.length, ...NICHOS_DE_FABRICA.filter((c) => c !== 'geral'), ...novos.map((n) => n.chave), 'geral');
}

export function nomeDoNicho(categoria: string): string {
  return NICHOS[categoria]?.nome ?? categoria;
}

/**
 * Ajustes das palavras vindos do ajustes.env (NICHO_PALAVRAS_MODA=cropped,biquini,-relogio):
 * palavra comum soma à lista do nicho; com "-" na frente, tira a palavra do nicho.
 */
let ajustes: Record<string, { mais: string[]; menos: string[] }> = {};

export function definirPalavrasDosNichos(porNicho: Record<string, string[]>): void {
  ajustes = {};
  for (const [nicho, lista] of Object.entries(porNicho)) {
    const mais = lista.filter((p) => !p.startsWith('-')).map(normalizar);
    const menos = lista.filter((p) => p.startsWith('-')).map((p) => normalizar(p.slice(1)));
    ajustes[nicho] = { mais, menos };
  }
}

function regrasEmVigor(): Array<[string, string[]]> {
  // Os nichos do dono vêm primeiro: no empate, vence o que ele criou.
  const base: Array<[string, string[]]> = [...novos.map((n): [string, string[]] => [n.chave, n.palavras]), ...REGRAS];
  const regras: Array<[string, string[]]> = base.map(([c, palavras]) => {
    const a = ajustes[c];
    const todas = [...palavras, ...(PALAVRAS_EXTRAS[c] ?? [])];
    return [c, a ? [...todas.filter((p) => !a.menos.includes(p)), ...a.mais] : todas];
  });
  // Palavras para "geral" não fazem sentido (é o que sobra); nicho fora da lista não existe.
  return regras;
}

/** Pontos de cada categoria que casou com o título (só as que casaram). Serve para entender e testar a decisão. */
export function pontuarCategorias(titulo: string): Array<{ categoria: string; pontos: number }> {
  const t = normalizar(titulo);
  const inicio = t.split(/\s+/).slice(0, 4).join(' ');
  const resultado: Array<{ categoria: string; pontos: number }> = [];
  for (const [categoria, palavras] of regrasEmVigor()) {
    let pontos = 0;
    for (const p of palavras) {
      if (!contemPalavra(t, p)) continue;
      pontos += (contemPalavra(inicio, p) ? 2 : 1) * (PESO_DO_NICHO[categoria] ?? (novos.some((n) => n.chave === categoria) ? 2 : 1));
    }
    if (pontos > 0) resultado.push({ categoria, pontos });
  }
  return resultado;
}

/** Casos que citam o assunto do nicho sem ser dele: bicho de pelúcia não é produto para pet, e enfeite impresso em 3D não é material de impressão. */
const FORA_DO_NICHO: Record<string, RegExp> = {
  tech: /\bprocessador\b.*\b(carnes?|legumes|alho|alimentos?|verduras)\b|\b(triturador|picador|processador) (eletrico )?(de )?(alimentos?|carnes?|legumes)\b|\bpicador triturador\b|\bcaixas? (para|de) (telefone|celular|smartphone)\b|\binvolucros?\b|\bcontrole (bluetooth |gamer |sem fio |joystick )*(para|pra) (celular|telefone|smartphone)\b/,
  pet: /\b(gato|gatinho|cachorro|cachorrinho|cao)s? de pelucia\b|\blavar loucas?\b|\bpetisqueiras?\b|\b(adesivos?|stickers?)\b|\bair ?tag\b/,
  impressao3d: /\b(em|por) impressao 3d\b|\b(impress[oa]|feit[oa])s? em 3d\b/,
};

/** Título que diz ser de criança: o nicho Bebê & Infantil fica com ele, mesmo sendo mochila, tênis ou garrafa. */
const DE_CRIANCA = /\b(bebe|bebes|infantil|infantis|crianca|criancas|brinquedo|brinquedos|montessori|maternidade|menino|menina)\b/;

export function categorizar(titulo: string): string {
  const t = normalizar(titulo);
  // "Vestido de Malha para Cachorro": roupa de bicho é de pet, por mais palavras de moda que o título tenha.
  if (/\bpara (cachorr[oa]s?|cao|caes|gat[oa]s?|pets?)\b/.test(t) && ['roupa', 'vestido', 'fantasia', 'casaco', 'camiseta'].some((p) => contemPalavra(t, p))) return 'pet';
  let melhor: { categoria: string; pontos: number } | undefined;
  // Capinha, película e suporte citam o aparelho, mas não são eletrônicos: vão para o nicho seguinte que casar, ou para o geral.
  const eletronico = ehEletronico(t, ajustes.tech?.mais);
  for (const c of pontuarCategorias(titulo)) {
    if (c.categoria === 'tech' && !eletronico) continue;
    if (FORA_DO_NICHO[c.categoria]?.test(t)) continue;
    if (!melhor || c.pontos > melhor.pontos) melhor = c; // empate: fica a primeira da lista
  }
  const pelosPontos = melhor?.categoria ?? 'geral';
  // Nestes a contagem já é segura: palavra de pet, de impressão 3D, de gamer ou de criança, aparelho eletrônico e nicho criado pelo dono.
  // Pet e impressão 3D têm grupo só deles (eletrônicos também, com a regra própria em src/eletronicos.ts): sem reconhecer o tipo do produto (src/partes.ts), ele vai para o geral.
  if (['pet', 'impressao3d'].includes(pelosPontos) && parteDoProduto(pelosPontos, titulo) === 'outros' && !ajustes[pelosPontos]?.mais.some((p) => contemPalavra(t, p))) return 'geral';
  if (['pet', 'impressao3d', 'games'].includes(pelosPontos) || novos.some((n) => n.chave === pelosPontos)) return pelosPontos;
  if (pelosPontos === 'bebe' && DE_CRIANCA.test(t)) return pelosPontos;
  if (pelosPontos === 'tech') return pelosPontos;
  // Palavra que o dono pôs ou tirou de um nicho (página Configurar) manda mais que os nomes de fábrica.
  if (Object.values(ajustes).some((a) => a.mais.some((p) => contemPalavra(t, p)))) return pelosPontos;
  const nome = nichoPeloNome(t);
  if (!nome || FORA_DO_NICHO[nome.nicho]?.test(t) || ajustes[nome.nicho]?.menos.some((p) => contemPalavra(nome.nome, p))) return pelosPontos;
  return nome.nicho;
}

/**
 * O nicho de um produto guardado, com as regras de hoje: o banco ainda tem a decisão antiga (capinha em eletrônicos).
 * Título que não diz nada às regras fica com o nicho que já tinha.
 */
export function categoriaAtual(titulo: string, guardada: string): string {
  const agora = categorizar(titulo);
  return agora === 'geral' && !pontuarCategorias(titulo).length && !nichoPeloNome(normalizar(titulo)) ? guardada : agora;
}
