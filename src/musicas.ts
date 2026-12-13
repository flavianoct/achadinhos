import { copyFileSync, existsSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { GENEROS_DO_BATIDAO, gerarBatidao, type GeneroDoBatidao } from './batidao.ts';

/**
 * As músicas dos Reels: faixas instrumentais de 30 segundos geradas no Fenaky (pasta musicas/), de estilos leves (pop, house, funk) para
 * não cansar. Cada Reel usa uma, em rodízio (uma por Reel do dia, sem repetir em seguida). Sem nenhuma faixa na pasta, o robô usa a trilha
 * sintetizada por código (src/musica.ts), como antes.
 * Desde 13/12/2026 os Reels usam o sorteio de REEL_MUSICAS (escolherMusica, no fim deste arquivo): batidão gerado em código
 * (src/batidao.ts) em vários gêneros, misturado às faixas de batida forte desta pasta.
 */
export const PASTA_DAS_MUSICAS = 'musicas';

/** Os arquivos de música disponíveis, em ordem estável. */
export function musicasDisponiveis(raiz = process.cwd()): string[] {
  const pasta = join(raiz, PASTA_DAS_MUSICAS);
  if (!existsSync(pasta)) return [];
  return readdirSync(pasta).filter((n) => /\.(mp3|wav|m4a)$/i.test(n)).sort();
}

/** Número estável do Reel: o mesmo Reel sempre usa a mesma faixa, e Reels em sequência (inclusive os do mesmo dia) giram entre elas. */
export function posicaoDaMusica(chave: string, total: number): number {
  const m = /(\d{4})-(\d{2})-(\d{2})(?:-(\d+))?/.exec(chave);
  if (!m) {
    let h = 0;
    for (const c of chave) h = (h * 31 + c.charCodeAt(0)) >>> 0;
    return h % total;
  }
  const dia = Math.floor(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) / 86_400_000);
  const ordem = m[4] ? Number(m[4]) - 1 : 0;
  return (dia * 3 + ordem) % total;
}

/** Faixas com este começo de nome são as de batida forte: tocam em 2 de cada 3 Reels do dia. */
const BATIDA_FORTE = /^forte-/i;

/** A faixa do Reel: o 1º e o 2º do dia usam as de batida forte; o 3º varia com as outras. Sem um dos dois grupos, vale o rodízio de todas. */
export function faixaDoReel(chave: string, lista: string[]): string {
  const fortes = lista.filter((n) => BATIDA_FORTE.test(n));
  const outras = lista.filter((n) => !BATIDA_FORTE.test(n));
  if (!fortes.length || !outras.length) return lista[posicaoDaMusica(chave, lista.length)]!;
  const m = /\d{4}-\d{2}-\d{2}(?:-(\d+))?/.exec(chave);
  const ordem = m ? Number(m[1] ?? 1) - 1 : posicaoDaMusica(chave, 3);
  const grupo = ordem % 3 === 2 ? outras : fortes;
  return grupo[posicaoDaMusica(chave, grupo.length)]!;
}

/**
 * Escolhe a música do Reel e copia para a pasta public/ do Remotion (de onde ele lê). Devolve o nome do arquivo lá, ou undefined se não há
 * música (aí vale a trilha sintetizada).
 */
export function prepararMusica(chave: string, pastaDoRemotion: string, raiz = process.cwd(), trilhas?: TrilhasDoReel): string | undefined {
  if (trilhas) return prepararTrilha(chave, pastaDoRemotion, trilhas, raiz);
  const lista = musicasDisponiveis(raiz);
  if (!lista.length) return undefined;
  const arquivo = faixaDoReel(chave, lista);
  const destino = `musica-${arquivo}`;
  copyFileSync(join(raiz, PASTA_DAS_MUSICAS, arquivo), join(pastaDoRemotion, 'public', destino));
  return destino;
}

// ---------------------------------------------------------------- batidão variado (12/12/2026)

/**
 * O que entra no sorteio da música de cada Reel (REEL_MUSICAS): os gêneros do batidão gerado por código (src/batidao.ts) e
 * "biblioteca" (as faixas de batida forte da pasta musicas/, começando com "forte-") ou "leve" (as outras faixas da pasta).
 * Repetir um nome dá mais chance a ele. Padrão: os 9 gêneros gerados (funk, mandelão e phonk valendo 2) e a biblioteca valendo 3.
 */
export const MUSICAS_PADRAO = [...GENEROS_DO_BATIDAO, 'funk', 'mandelao', 'phonk', 'biblioteca', 'biblioteca', 'biblioteca'];

/** As últimas trilhas usadas (a mais nova no fim) e como guardar a nova. */
export interface TrilhasDoReel {
  recentes: string[];
  guardar: (assinatura: string) => void;
  /** REEL_MUSICAS (vazio = MUSICAS_PADRAO). */
  lista?: string[];
  /** Duração do vídeo, em segundos (o batidão gerado sai deste tamanho). */
  segundos: number;
}

export interface EscolhaDaMusica {
  tipo: 'gerada' | 'biblioteca';
  /** O nome sorteado da lista (gênero, "biblioteca" ou "leve"). */
  grupo: string;
  genero?: GeneroDoBatidao;
  arquivo?: string;
  /** Vai para o banco: "gerada:funk:<chave>" ou "biblioteca:forte-funk-1" (as duas metades de uma faixa contam como a mesma música). */
  assinatura: string;
}

/** As duas metades de uma faixa ("forte-funk-1" e "forte-z2-funk-1") são a mesma música. */
const musicaDoArquivo = (arquivo: string) => arquivo.replace(/\.(mp3|wav|m4a)$/i, '').replace(/-z\d+-/i, '-');
const grupoDaAssinatura = (a: string) => (a.startsWith('gerada:') ? a.split(':')[1]! : a.startsWith('biblioteca:') ? (BATIDA_FORTE.test(a.slice(11)) ? 'biblioteca' : 'leve') : '');

/** Quantos Reels uma mesma faixa da biblioteca espera para voltar (mais ou menos um dia de Reels). */
const ESPERA_DA_FAIXA = 12;

function sorteioDaChave(chave: string): () => number {
  let a = 2166136261;
  for (const c of chave) a = Math.imul(a ^ c.charCodeAt(0), 16777619) >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Sorteia a música do Reel: nunca o mesmo gênero (ou a biblioteca) do Reel anterior, e uma faixa da biblioteca só volta depois de
 * uns 12 Reels. O batidão gerado nunca repete (cada Reel tem a sua semente). Mesma chave e mesmo histórico, mesma escolha.
 */
export function escolherMusica(chave: string, recentes: string[], lista: string[] | undefined, arquivos: string[]): EscolhaDaMusica {
  const fortes = arquivos.filter((n) => BATIDA_FORTE.test(n));
  const leves = arquivos.filter((n) => !BATIDA_FORTE.test(n));
  const validos = (lista?.length ? lista : MUSICAS_PADRAO)
    .map((n) => n.trim().toLowerCase())
    .filter((n) => (GENEROS_DO_BATIDAO as readonly string[]).includes(n) || (n === 'biblioteca' && fortes.length) || (n === 'leve' && leves.length));
  const opcoes = validos.length ? validos : [...GENEROS_DO_BATIDAO];
  const anterior = recentes.length ? grupoDaAssinatura(recentes[recentes.length - 1]!) : '';
  const semRepetir = opcoes.filter((n) => n !== anterior);
  const r = sorteioDaChave(`${chave}:musica`);
  const grupo = (semRepetir.length ? semRepetir : opcoes)[Math.floor(r() * (semRepetir.length ? semRepetir : opcoes).length)]!;
  if (grupo !== 'biblioteca' && grupo !== 'leve') return { tipo: 'gerada', grupo, genero: grupo as GeneroDoBatidao, assinatura: `gerada:${grupo}:${chave}` };
  const faixas = grupo === 'biblioteca' ? fortes : leves;
  const ultimas = recentes.slice(-ESPERA_DA_FAIXA).filter((a) => a.startsWith('biblioteca:')).map((a) => a.slice(11));
  const livres = faixas.filter((f) => !ultimas.includes(musicaDoArquivo(f)));
  // Todas tocaram há pouco: vai a que tocou há mais tempo.
  const quando = (f: string) => recentes.lastIndexOf(`biblioteca:${musicaDoArquivo(f)}`);
  const arquivo = livres.length ? livres[Math.floor(r() * livres.length)]! : [...faixas].sort((a, b) => quando(a) - quando(b))[0]!;
  return { tipo: 'biblioteca', grupo, arquivo, assinatura: `biblioteca:${musicaDoArquivo(arquivo)}` };
}

/** Nome do arquivo do batidão gerado na pasta public/ do Remotion (apague depois de desenhar o vídeo). */
export const ehMusicaGerada = (nome: string | undefined) => Boolean(nome?.startsWith('musica-gerada-'));

function prepararTrilha(chave: string, pastaDoRemotion: string, trilhas: TrilhasDoReel, raiz: string): string {
  const escolha = escolherMusica(chave, trilhas.recentes, trilhas.lista, musicasDisponiveis(raiz));
  trilhas.guardar(escolha.assinatura);
  if (escolha.tipo === 'biblioteca') {
    const destino = `musica-${escolha.arquivo}`;
    copyFileSync(join(raiz, PASTA_DAS_MUSICAS, escolha.arquivo!), join(pastaDoRemotion, 'public', destino));
    console.log(`[reel] música (${chave}): biblioteca ${escolha.arquivo}`);
    return destino;
  }
  const batidao = gerarBatidao(chave, trilhas.segundos + 1, escolha.genero);
  const destino = `musica-gerada-${chave.replace(/[^a-z0-9-]/gi, '')}.wav`;
  writeFileSync(join(pastaDoRemotion, 'public', destino), batidao.wav);
  console.log(`[reel] música (${chave}): batidão gerado — ${batidao.descricao}`);
  return destino;
}
