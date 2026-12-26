/**
 * O que é eletrônico: o PRODUTO é um aparelho ou componente (liga na tomada, tem bateria ou circuito). Celular, fone, TV, carregador, SSD.
 * O que só serve para um aparelho (capinha, película, suporte, cabo, pulseira, mochila) não é, mesmo citando "iPhone" ou "Bluetooth".
 * Decide pelo nome que aparece primeiro no título, porque o anúncio começa pelo produto. Escreva sem acento e em minúsculas.
 */
export const APARELHOS = [
  'celular', 'smartphone', 'telefone', 'iphone', 'galaxy', 'xiaomi', 'redmi', 'poco', 'realme', 'motorola', 'moto g', 'moto e', 'moto edge', 'jovi', 'oppo',
  'notebook', 'laptop', 'macbook', 'chromebook', 'computador', 'mini pc', 'tablet', 'ipad', 'tab', 'kindle', 'monitor', 'tv', 'smart tv', 'fire tv', 'fire tv stick', 'tv box', 'chromecast', 'roku', 'projetor', 'mini projetor',
  'fone', 'headset', 'headphone', 'earbuds', 'earpods', 'airpods', 'airdots', 'tws', 'caixa de som', 'caixinha de som', 'caixa caixinha', 'speaker', 'soundbar', 'subwoofer', 'boombox', 'partybox', 'jbl', 'echo dot', 'echo pop', 'echo show', 'radio', 'microfone', 'gravador',
  'smartwatch', 'smart watch', 'relogio smartwatch', 'relogio inteligente', 'smart band', 'smartband', 'mi band', 'apple watch',
  'carregador', 'carregador portatil', 'power bank', 'powerbank', 'bateria portatil', 'bateria externa', 'fonte carregador', 'fonte turbo', 'fonte usb', 'fonte apple', 'nobreak', 'no break', 'estabilizador de energia',
  'teclado', 'mouse', 'webcam', 'impressora', 'scanner', 'ssd', 'hd externo', 'hd ssd', 'disco solido', 'pendrive', 'pen drive', 'flash drive', 'cartao de memoria', 'cartao memoria', 'micro sd', 'processador', 'placa de video', 'placa mae', 'placa-mae', 'motherboard', 'water cooler', 'watercooler', 'memoria ram', 'gabinete', 'hub usb', 'hub',
  'roteador', 'repetidor', 'adaptador wifi', 'adaptador wi-fi', 'adaptador bluetooth', 'camera', 'baba eletronica', 'drone', 'gopro', 'gimbal', 'ring light', 'multimidia', 'tomada inteligente', 'tomada wifi', 'smart plug', 'interruptor inteligente', 'lampada inteligente', 'fechadura inteligente', 'comunicador', 'radio comunicador',
];

/** Peça de proteger ou vestir o aparelho: citada em qualquer ponto do título já define o produto ("iPhone 15 capinha"), menos quando vem junto ("tablet com capa"). */
const PROTECAO = ['capa', 'capinha', 'case', 'pelicula', 'pulseira', 'skin'];

const NAO_E_APARELHO = [
  ...PROTECAO, 'suporte', 'base', 'apoio', 'stand', 'cabo', 'adaptador', 'conversor', 'extensao', 'leitor de cartao', 'leitor de cartoes', 'caneta', 'stylus', 'controle remoto', 'tripe', 'pau de selfie', 'selfie stick', 'bastao', 'estabilizador',
  'mouse pad', 'mousepad', 'mochila', 'bolsa', 'maleta', 'pasta', 'estojo', 'cordao', 'cordinha', 'chaveiro', 'adesivo', 'kit limpeza', 'limpador', 'soprador', 'mini soprador', 'mobilador', 'gatilho', 'dedeira', 'antena', 'pilha', 'bateria recarregavel', 'filtro de linha', 'tela de projecao',
  'carregador de bateria', 'carregador bateria', 'auxiliar de partida', 'monitor digital de pressao', 'monitor de pressao', 'medidor', 'balanca', 'luminaria', 'abajur', 'lampiao', 'lanterna', 'refletor',
  'mesa', 'escrivaninha', 'cadeira', 'painel para tv', 'painel tv', 'rack', 'tenis', 'camiseta', 'camisa', 'oculos', 'brinquedo', 'boneco', 'almofada',
];

const escapar = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const LIGA = '(?:para|pra|p/|compativel com|compativeis com|compativel|serve em|serve para|de|do|da)';

/** Onde a lista aparece primeiro no título: posição e tamanho da palavra (no mesmo lugar, a expressão mais longa vence). */
function primeiro(t: string, palavras: string[]): { em: number; tamanho: number } | undefined {
  let melhor: { em: number; tamanho: number } | undefined;
  for (const p of palavras) {
    const m = new RegExp(`(?<![a-z0-9])${escapar(p)}s?(?![a-z0-9])`).exec(t);
    if (m && (!melhor || m.index < melhor.em || (m.index === melhor.em && p.length > melhor.tamanho))) melhor = { em: m.index, tamanho: p.length };
  }
  return melhor;
}

/** O título (sem acento, em minúsculas) é de um aparelho eletrônico? `extras` são as palavras que o dono acrescentou ao nicho. */
export function ehEletronico(titulo: string, extras: string[] = []): boolean {
  const t = titulo.replace(/\s+/g, ' ');
  // "para iPhone", "compatível com notebook": o aparelho é de quem compra, não o produto.
  const aparelhos = [...APARELHOS, ...extras];
  const soDoProduto = t.replace(new RegExp(`(?<![a-z0-9])${LIGA} (?:todos os |todos |seu |o |a )?(?:${aparelhos.map(escapar).join('|')})s?(?![a-z0-9])`, 'g'), (m) => '#'.repeat(m.length));
  const aparelho = primeiro(soDoProduto, aparelhos);
  if (!aparelho) return false;
  const outro = primeiro(t, NAO_E_APARELHO);
  if (outro && (outro.em < aparelho.em || (outro.em === aparelho.em && outro.tamanho > aparelho.tamanho))) return false;
  const avulsa = new RegExp(`(?<!(?:com|e|mais|gratis|brinde|\\+|c/) ?(?:[a-z0-9]+ ){0,2})(?<![a-z0-9])(?:${PROTECAO.filter((p) => p !== 'case').join('|')})s?(?![a-z0-9])`);
  // Depois de um "+" ou "com", a capa é brinde do aparelho; solta no título, ela é o produto.
  return !avulsa.test(t);
}

/** Aparelhos do nicho Games que também são eletrônicos (o jogo em si e as pecinhas de reposição não são). */
const APARELHOS_DE_GAME = ['console', 'videogame', 'video game', 'controle', 'joystick', 'gamepad', 'game pad', 'manete', 'dualsense', 'dualshock', 'volante gamer', 'fonte gamer'];
const JOGO = /^(?:jogo|game|tampa|botao|botoes|borracha|borrachinha|grip)s?(?![a-z0-9])|(?<![a-z0-9])(?:midia fisica|midia digital|fisico|(?:standard|deluxe|special|gold|ultimate) edition)(?![a-z0-9])/;
const CONSOLE_NO_COMECO = /^(?:novo |sony |microsoft )*(?:playstation [345]|ps[45]|xbox (?:series|one)|nintendo switch)(?![a-z0-9])/;

/** Produto de Games (título sem acento, em minúsculas) que é aparelho: videogame, controle, headset, mouse, teclado, monitor. Jogo, cadeira, capa e suporte não. */
export function ehAparelhoDeGame(titulo: string): boolean {
  const t = titulo.replace(/\s+/g, ' ').trim();
  if (JOGO.test(t)) return false;
  return ehEletronico(t, CONSOLE_NO_COMECO.test(t) ? [...APARELHOS_DE_GAME, 'playstation', 'ps4', 'ps5', 'xbox', 'nintendo switch'] : APARELHOS_DE_GAME);
}
