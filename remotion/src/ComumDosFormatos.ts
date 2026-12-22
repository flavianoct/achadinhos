import { staticFile } from 'remotion';
import { MARCA } from './marca';
import type { Ficha } from './FichaDaOferta';
import type { Variacao } from './Oferta';
import type { Formato } from './Formatos';

/** Tempos, tipos e ajudas usados por todos os formatos de Reel (Formatos.tsx e FormatosNovos.tsx). */
export const TEMPOS_DOS_FORMATOS = { gancho: 57, cena: 50, fim: 30 };
const T = TEMPOS_DOS_FORMATOS;
/** Começo de cada parte: gancho, cena 1, 2, 3, fim, ficha. */
export const INICIO = [0, T.gancho, T.gancho + T.cena, T.gancho + 2 * T.cena, T.gancho + 3 * T.cena, T.gancho + 3 * T.cena + T.fim];
export const travar = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;
export const foto = (src: string) => (/^(https?:|data:)/.test(src) ? src : staticFile(src));
export const caber = (s: string, base: number, largura: number) => Math.min(base, Math.floor(largura / (Math.max(1, s.length) * 0.66)));
/** Em qual parte do vídeo o quadro está: 0 gancho, 1-3 cenas, 4 fim, 5 ficha. */
export const parteDo = (f: number) => INICIO.filter((i) => f >= i).length - 1;
export const fotosDe = (p: PropsDosFormatos) => (p.fotos && p.fotos.length ? p.fotos : [p.imagem]);
export const destaqueDe = (p: PropsDosFormatos) => p.variacao?.destaque ?? MARCA.amarelo;
export const frase = (p: PropsDosFormatos) => (p.frase?.length ? p.frase : ['OLHA O QUE', 'EU ACHEI']);
export const semente = (s: string) => [...s].reduce((t, c) => (t * 31 + c.charCodeAt(0)) >>> 0, 7);
/** A semente do fundo gerado (vem do robô; sem ela, sai do nome do produto). */
export const sementeDoFundo = (p: PropsDosFormatos) => p.variacao?.semente ?? semente(p.nome.join(' ') + p.formato);

export type PropsDosFormatos = {
  formato: Formato;
  frase?: string[];
  nome: string[];
  imagem: string;
  fotos?: string[];
  fato: string;
  provas: string[];
  cor: string;
  /** O que a pessoa "digita" no formato busca. */
  termo?: string;
  /** Números crus para o placar. */
  numeros?: { nota?: number; vendas?: number; desconto?: number; frete?: boolean };
  codigo?: number;
  direct?: boolean;
  comentaQuero?: boolean;
  ficha?: Ficha;
  variacao?: Variacao;
  audio?: string;
  musica?: string;
};
