/**
 * As hashtags de cada post, no limite de 5 do Instagram. Elas dizem para quem é o conteúdo:
 * 1 do tipo do produto (quem procura aquilo), 2 do público do nicho (quem compra esse tipo de coisa),
 * 1 de quem caça achado na loja e #promocao. Hashtag pesa pouco no alcance; a legenda pesa mais.
 */

/** O tipo do produto, pelo título. A ordem importa: o mais específico vem antes ("panela de arroz" antes de "panela"). */
const TIPOS: Array<[palavras: RegExp, hashtag: string]> = [
  [/\b(air ?fryer|fritadeira)\b/, '#airfryer'],
  [/\bpanela (de |eletrica de )?arroz|\bpanela eletrica\b/, '#panelaeletrica'],
  [/\b(jogo|kit|conjunto) (de )?panelas?\b/, '#jogodepanelas'],
  [/\b(panela|cacarola|frigideira)s?\b/, '#panelas'],
  [/\b(fogao|cooktop)\b/, '#fogao'],
  [/\b(cafeteira)\b/, '#cafeteira'],
  [/\b(aspirador)\b/, '#aspiradordepo'],
  [/\b(saco|sacos) (de |para )?lixo\b|\blixeira\b/, '#limpezadecasa'],
  [/\b(organizador|organizadora|prateleira)s?\b/, '#organizacaodecasa'],
  [/\b(lencol|edredom|travesseiro|colcha|cobre ?leito)s?\b/, '#camaposta'],
  [/\b(roupinha|roupa)s? (de )?(pet|cachorro|gato)\b/, '#roupapet'],
  [/\b(cachorro|caes)\b/, '#cachorro'],
  [/\b(gato|gatos|arranhador)\b/, '#gato'],
  [/\b(pasta de dente|creme dental|clareador dental|clareador|dentes?)\b/, '#cuidadosbucais'],
  [/\b(shampoo|condicionador|cabelo|capilar|btx|progressiva|chapinha|secador|mascara (capilar|ouro|de hidratacao))s?\b/, '#cabelo'],
  [/\b(perfume|colonia)s?\b/, '#perfumes'],
  [/\b(maquiagem|batom|base liquida|rimel|delineador)\b/, '#maquiagem'],
  [/\b(protetor solar|hidratante|serum|skincare)\b/, '#skincare'],
  [/\b(vestido)s?\b/, '#vestidos'],
  [/\b(tenis)\b/, '#tenis'],
  [/\b(bolsa|mochila)s?\b/, '#bolsas'],
  [/\b(relogio|smartwatch)s?\b/, '#relogios'],
  [/\b(fone|headset|earbuds)s?\b/, '#fonebluetooth'],
  [/\b(celular|smartphone|iphone)\b/, '#celular'],
  [/\b(furadeira|parafusadeira)\b/, '#furadeira'],
  [/\b(brinquedo)s?\b/, '#brinquedos'],
  [/\b(fralda|mamadeira|bebe)s?\b/, '#bebe'],
];

/** O público de cada nicho: duas buscas que essa pessoa faz. */
const PUBLICO: Record<string, string[]> = {
  tech: ['#achadinhostech', '#tecnologia'],
  casa: ['#achadinhosdecasa', '#donadecasa'],
  beleza: ['#achadinhosdebeleza', '#autocuidado'],
  moda: ['#modafeminina', '#lookdodia'],
  esporte: ['#achadinhosfitness', '#treino'],
  games: ['#setupgamer', '#gamer'],
  bebe: ['#maternidade', '#maedeprimeiraviagem'],
  ferramentas: ['#ferramentas', '#facavocemesmo'],
  pet: ['#maedepet', '#petlovers'],
  impressao3d: ['#impressao3d', '#impressora3d'],
};

/** Moda que não é claramente feminina não leva hashtag feminina. */
const MODA_NEUTRA = ['#achadinhosdemoda', '#estilo'];
const FEMININA = /\b(feminin[oa]|vestido|sutia|saia|cropped|bolsa|salto|biquini)s?\b/;

/** Quando a categoria vem "geral", o tipo do produto ainda diz o nicho. */
const NICHO_DO_TIPO: Record<string, string> = Object.fromEntries(
  Object.entries({
    beleza: '#cabelo #perfumes #maquiagem #skincare #cuidadosbucais',
    casa: '#airfryer #panelaeletrica #jogodepanelas #panelas #fogao #cafeteira #aspiradordepo #limpezadecasa #organizacaodecasa #camaposta',
    pet: '#roupapet #cachorro #gato',
  }).flatMap(([nicho, tags]) => tags.split(' ').map((tag) => [tag, nicho])),
);

const DA_LOJA: Record<string, string> = { shopee: '#achadinhosshopee', mercadolivre: '#achadosmercadolivre', amazon: '#achadosamazon' };

const semAcento = (t: string) => t.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

export function hashtagsDaCategoria(categoria: string, comGrupo = true, titulo = '', loja = ''): string[] {
  const t = semAcento(titulo);
  const doTipo = TIPOS.find(([re]) => re.test(t))?.[1];
  const nicho = PUBLICO[categoria] || categoria === 'moda' ? categoria : (NICHO_DO_TIPO[doTipo ?? ''] ?? categoria);
  const publico = nicho === 'moda' && t && !FEMININA.test(t) ? MODA_NEUTRA : (PUBLICO[nicho] ?? ['#ofertasdodia', '#economia']);
  const todas = [...(doTipo ? [doTipo] : []), ...publico, DA_LOJA[loja] ?? '#achadinhos', '#promocao', ...(comGrupo ? ['#grupodepromocoes'] : [])];
  return [...new Set(todas)].slice(0, 5);
}
