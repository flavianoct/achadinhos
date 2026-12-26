/** Separa a página de Moda em partes: sem isso, bolsa, óculos e vestido vinham misturados e a roupa masculina sumia. */
import { normalizar } from './categoria.ts';

export const PARTES_DA_MODA = [
  { chave: 'feminina', nome: 'Roupas femininas' },
  { chave: 'masculina', nome: 'Roupas masculinas' },
  { chave: 'unissex', nome: 'Roupas para todos' },
  { chave: 'calcados', nome: 'Calçados' },
  { chave: 'bolsas', nome: 'Bolsas e mochilas' },
  { chave: 'acessorios', nome: 'Relógios, óculos e acessórios' },
] as const;
export type ParteDaModa = (typeof PARTES_DA_MODA)[number]['chave'];

const plural = (palavras: string) => new RegExp(`\\b(${palavras})(s|es)?\\b`);
const CALCADO = plural('tenis|sapato|sapatilha|sandalia|rasteirinha|rasteira|chinelo|tamanco|bota|botinha|coturno|slide|papete|mocassim|sapatenis');
const BOLSA = plural('bolsa|bolsinha|mochila|mala|pochete|necessaire|carteira|sacola');
const ACESSORIO = plural('relogio|smartwatch|oculos|pulseira|colar|brinco|anel|aneis|bone|gorro|cinto|gravata|guarda-chuva|tiara|lenco|cachecol|corrente|palmilha|suspensorio|bijuteria');
const ROUPA = plural('vestido|saia|calca|macacao|macacoes|macaquinho|camiseta|camisa|t-shirt|tshirt|blusa|blusinha|bermuda|short|conjunto|conjuntinho|jaqueta|moletom|cueca|calcinha|sutia|sutias|pijama|baby doll|legging|cropped|body|regata|polo|biquini|maio|casaco|blazer|colete|camisola|lingerie|cardigan|kimono|meia|cinta|top|roupa');
const HOMEM = /\b(masculin[oa]s?|homem|homens|cuecas?|sungas?)\b/;
const MULHER = /\b(f[ei]m[ei]nin[oa]s?|mulher|mulheres|baby look|top|vestidos?|saias?|blusas?|blusinhas?|cropped|croppeds|calcinhas?|sutias?|biquinis?|maios?|camisolas?|lingeries?|macaquinhos?|macacao|macacoes|baby doll|gestante|pantalona|duna|legging|leggings)\b/;

/** Vale o que aparece primeiro no título: "Vestido com cinto" é roupa, "Bolsa para sapato" é bolsa. */
export function parteDaModa(titulo: string): ParteDaModa {
  const t = normalizar(titulo);
  const onde = (r: RegExp) => { const i = t.search(r); return i < 0 ? Number.POSITIVE_INFINITY : i; };
  const [tipo, posicao] = ([['roupa', onde(ROUPA)], ['calcados', onde(CALCADO)], ['bolsas', onde(BOLSA)], ['acessorios', onde(ACESSORIO)]] as Array<[string, number]>)
    .reduce((m, x) => (x[1] < m[1] ? x : m));
  if (posicao === Number.POSITIVE_INFINITY) return 'acessorios';
  if (tipo !== 'roupa') return tipo as ParteDaModa;
  const homem = HOMEM.test(t);
  const mulher = MULHER.test(t);
  return homem && !mulher ? 'masculina' : mulher && !homem ? 'feminina' : 'unissex';
}
