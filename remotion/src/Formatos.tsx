import React from 'react';
import { AbsoluteFill, Audio, Img, interpolate, Sequence, spring, staticFile, useCurrentFrame, useVideoConfig } from 'remotion';
import { carregarFonte } from './fonte';
import { FONTE, Logo, MARCA } from './marca';
import { FichaDaOferta, QUADROS_DA_FICHA, type Ficha } from './FichaDaOferta';
import { FimNaBio, QUADROS_DO_FIM_NA_BIO } from './FimNaBio';
import { Frase } from './Frase';
import { SeloDoNumero } from './SeloDoNumero';
import type { Variacao } from './Oferta';
import { FundoInfinito } from './FundoInfinito';

carregarFonte();

/**
 * Formatos de Reel de UM produto com roteiro e composição próprios (12/12/2026: "cria mais Reels por dia, varia mais formatos"). Cada um
 * conta a oferta de um jeito diferente, para o Instagram, o Facebook e o YouTube não verem vídeos repetidos:
 *   busca    = tela clara de pesquisa: digita o que procura, aparece o resultado e a câmera passeia pelo produto com marcadores;
 *   conversa = troca de mensagens com uma amiga ("olha o que eu achei"), foto do produto no balão e abrindo em tela cheia;
 *   caixa    = caixa-surpresa que treme, abre com confete e revela o produto; cada prova vira um adesivo colado nele;
 *   mosaico  = 4 recortes do produto em grade; cada cena abre um deles em tela grande;
 *   placar   = os números da oferta contando na tela (nota, vendas, desconto/frete), com o produto em cima;
 *   raspadinha = um bilhete prateado que a moeda raspa e revela o produto; cada prova vira um "prêmio";
 *   plantao  = "plantão de ofertas" de TV: vinheta, AO VIVO, tarja URGENTE com a manchete de cada cena e letreiro correndo;
 *   lista    = folha de caderno "lista de desejos": a foto presa com fita e cada prova escrita e marcada com ✓;
 *   cortina  = palco: a cortina vermelha abre, o produto aparece no holofote e as provas acendem em letreiros de lâmpadas.
 * Mesmo tempo do Reel "oferta" sem galeria (gancho 57, 3 cenas de 50, fim 30 quadros), para os efeitos sonoros do robô caírem nos cortes.
 * No fim, a ficha da oferta (ou o "link na bio"). O número da oferta fica na tela do 1º quadro ao fim (capa).
 */
export type Formato = 'busca' | 'conversa' | 'caixa' | 'mosaico' | 'placar' | 'raspadinha' | 'plantao' | 'lista' | 'cortina';
export const FORMATOS: Formato[] = ['busca', 'conversa', 'caixa', 'mosaico', 'placar', 'raspadinha', 'plantao', 'lista', 'cortina'];

export const TEMPOS_DOS_FORMATOS = { gancho: 57, cena: 50, fim: 30 };
const T = TEMPOS_DOS_FORMATOS;
/** Começo de cada parte: gancho, cena 1, 2, 3, fim, ficha. */
const INICIO = [0, T.gancho, T.gancho + T.cena, T.gancho + 2 * T.cena, T.gancho + 3 * T.cena, T.gancho + 3 * T.cena + T.fim];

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

export const duracaoDosFormatos = (p: { ficha?: Ficha; codigo?: number } = {}) => INICIO[5]! + (p.ficha ? QUADROS_DA_FICHA : p.codigo ? QUADROS_DO_FIM_NA_BIO : 0);

const travar = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;
const foto = (src: string) => (/^(https?:|data:)/.test(src) ? src : staticFile(src));
const caber = (s: string, base: number, largura: number) => Math.min(base, Math.floor(largura / (Math.max(1, s.length) * 0.66)));
const TEXTO = 'Arial, Helvetica, sans-serif';
const VERDE = '#25D366';
/** Em qual parte do vídeo o quadro está: 0 gancho, 1-3 cenas, 4 fim, 5 ficha. */
const parteDo = (f: number) => INICIO.filter((i) => f >= i).length - 1;
const fotosDe = (p: PropsDosFormatos) => (p.fotos && p.fotos.length ? p.fotos : [p.imagem]);
const destaqueDe = (p: PropsDosFormatos) => p.variacao?.destaque ?? MARCA.amarelo;
const focoDa = (p: PropsDosFormatos, k: number) => (p.variacao?.focos?.length === 3 ? p.variacao.focos[k] : ['30%', '50%', '72%'][k])!;
const frase = (p: PropsDosFormatos) => (p.frase?.length ? p.frase : ['OLHA O QUE', 'EU ACHEI']);
const sentenca = (linhas: string[]) => {
  const s = linhas.join(' ').toLowerCase();
  return s.charAt(0).toUpperCase() + s.slice(1);
};
/** A semente do fundo gerado (vem do robô; sem ela, sai do nome do produto). */
const sementeDoFundo = (p: PropsDosFormatos) => p.variacao?.semente ?? semente(p.nome.join(' ') + p.formato);
const semente = (s: string) => [...s].reduce((t, c) => (t * 31 + c.charCodeAt(0)) >>> 0, 7);

/** A foto do produto dentro de uma caixa, com zoom num ponto (a "câmera"). */
const FotoDoProduto: React.FC<{ src: string; zoom?: number; foco?: string; x?: number; y?: number; fundo?: string; raio?: number; style?: React.CSSProperties }> = ({ src, zoom = 1, foco = '50%', x = 0, y = 0, fundo = '#fff', raio = 0, style }) => (
  <div style={{ position: 'absolute', overflow: 'hidden', background: fundo, borderRadius: raio, ...style }}>
    <Img src={foto(src)} style={{ width: '100%', height: '100%', objectFit: 'contain', transform: `translate(${x}%, ${y}%) scale(${zoom})`, transformOrigin: `50% ${foco}` }} />
  </div>
);

/** Movimento de câmera da cena k (as câmeras sorteadas em REEL_VARIADO), t de 0 a 1. */
function camera(p: PropsDosFormatos, k: number, t: number) {
  const c = p.variacao?.cameras?.[k % (p.variacao.cameras.length || 1)] ?? 'aproxima';
  const ida = (a: number, b: number) => a + (b - a) * t;
  switch (c) {
    case 'afasta': return { zoom: ida(1.45, 1.1), x: 0, y: 0 };
    case 'esquerda': return { zoom: 1.3, x: ida(5, -5), y: 0 };
    case 'direita': return { zoom: 1.3, x: ida(-5, 5), y: 0 };
    case 'sobe': return { zoom: 1.3, x: 0, y: ida(5, -5) };
    case 'desce': return { zoom: 1.3, x: 0, y: ida(-5, 5) };
    default: return { zoom: ida(1.1, 1.45), x: 0, y: 0 };
  }
}

/* ------------------------------------------------------------------ BUSCA ------------------------------------------------------------------ */

const Busca: React.FC<{ p: PropsDosFormatos }> = ({ p }) => {
  const f = useCurrentFrame();
  const { fps } = useVideoConfig();
  const d = destaqueDe(p);
  const termo = (p.termo || p.nome.join(' ')).toLowerCase().slice(0, 30);
  const digitado = termo.slice(0, Math.max(0, Math.floor((f - 6) / 1.1)));
  const parte = parteDo(f);
  const fotos = fotosDe(p);
  // O resultado sobe depois do "enter" (quadro 42) e cresce na primeira cena.
  const sobe = spring({ frame: f - 42, fps, config: { damping: 14, stiffness: 150 } });
  const cresce = interpolate(f, [INICIO[1]!, INICIO[1]! + 10], [0, 1], travar);
  const top = interpolate(cresce, [0, 1], [760, 330]);
  const altura = interpolate(cresce, [0, 1], [520, 900]);
  const largura = interpolate(cresce, [0, 1], [880, 980]);
  const k = Math.min(2, Math.max(0, parte - 1));
  const t = parte >= 1 && parte <= 3 ? (f - INICIO[parte]!) / T.cena : parte > 3 ? 1 : 0;
  const cam = parte >= 1 && parte <= 3 ? camera(p, k, t) : { zoom: 1, x: 0, y: 0 };
  const chip = parte >= 1 && parte <= 3 ? p.provas[k] : undefined;
  const chipPop = spring({ frame: f - (INICIO[parte] ?? 0) - 4, fps, config: { damping: 9, stiffness: 240 } });
  const marcador = { x: [28, 70, 40][k]!, y: [30, 55, 74][k]! };
  // O cursor: vai até o botão no fim e "clica".
  const clique = interpolate(f, [INICIO[4]!, INICIO[4]! + 14], [0, 1], travar);
  const apertou = f >= INICIO[4]! + 14;
  return (
    <AbsoluteFill style={{ background: 'linear-gradient(180deg, #F4F5F8 0%, #E9ECF2 100%)' }}>
      <div style={{ position: 'absolute', top: 60, width: '100%', display: 'flex', justifyContent: 'center' }}><div style={{ padding: '6px 22px', borderRadius: 40, background: MARCA.fundo }}><Logo altura={52} /></div></div>
      {/* Barra de pesquisa */}
      <div style={{ position: 'absolute', top: 170, left: 60, right: 60, height: 120, borderRadius: 60, background: '#fff', boxShadow: '0 10px 30px rgba(20,30,60,.15)', border: `4px solid ${f > 40 ? d : '#D5D9E2'}`, display: 'flex', alignItems: 'center', padding: '0 40px', gap: 24 }}>
        <svg width="56" height="56" viewBox="0 0 24 24"><circle cx="10" cy="10" r="7" stroke="#6B7280" strokeWidth="2.6" fill="none" /><path d="M15.5 15.5 L21 21" stroke="#6B7280" strokeWidth="2.6" strokeLinecap="round" /></svg>
        <div style={{ fontFamily: TEXTO, fontSize: caber(termo, 50, 700), color: '#111827', whiteSpace: 'nowrap', overflow: 'hidden' }}>{digitado}<span style={{ opacity: Math.floor(f / 8) % 2 ? 0 : 1, color: d === '#FFD60A' ? '#111' : d }}>|</span></div>
      </div>
      {/* Gancho: a frase grande enquanto digita */}
      {f < INICIO[1]! ? (
        <div style={{ position: 'absolute', top: 360, left: 0, right: 0, textAlign: 'center', fontFamily: FONTE, fontWeight: 900, lineHeight: 1.08, opacity: interpolate(f, [36, 46], [1, 0], travar) }}>
          {frase(p).slice(0, 2).map((l, i) => <div key={i} style={{ fontSize: caber(l, 100, 900), color: i === 0 ? MARCA.fundo : MARCA.vermelho }}>{l}</div>)}
        </div>
      ) : null}
      {f > 40 && f < INICIO[1]! + 6 ? <div style={{ position: 'absolute', top: 320, left: 80, fontFamily: TEXTO, fontSize: 30, color: '#6B7280', opacity: 1 - cresce }}>Aproximadamente {(1200 + (semente(termo) % 8000)).toLocaleString('pt-BR')} resultados · o melhor:</div> : null}
      {/* O resultado */}
      {f >= 42 ? (
        <div style={{ position: 'absolute', top: top + (1 - sobe) * 600, left: (1080 - largura) / 2, width: largura, height: altura + (cresce < 1 ? 160 : 0), borderRadius: 34, background: '#fff', boxShadow: '0 24px 60px rgba(20,30,60,.22)', overflow: 'hidden', opacity: sobe }}>
          <FotoDoProduto src={parte >= 1 && parte <= 3 ? fotos[k % fotos.length]! : fotos[0]!} zoom={cam.zoom} x={cam.x} y={cam.y} foco={focoDa(p, k)} style={{ left: 0, top: 0, width: '100%', height: altura }} />
          {cresce < 1 ? (
            <div style={{ position: 'absolute', top: altura + 18, left: 34, right: 34, fontFamily: TEXTO, opacity: 1 - cresce }}>
              <div style={{ fontSize: 34, fontWeight: 700, color: '#1D4ED8', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{p.nome.join(' ')}</div>
              <div style={{ fontSize: 30, color: '#B45309', marginTop: 8 }}>{p.ficha?.nota ? `★★★★★ ${p.ficha.nota}` : '★★★★★'}{p.ficha?.vendas ? ` · ${p.ficha.vendas}` : ''}</div>
            </div>
          ) : null}
          {/* Marcador pulsando no detalhe da cena */}
          {chip ? (
            <div style={{ position: 'absolute', left: `${marcador.x}%`, top: `${marcador.y}%`, width: 0, height: 0 }}>
              <div style={{ position: 'absolute', left: -34, top: -34, width: 68, height: 68, borderRadius: 34, border: `6px solid ${d}`, transform: `scale(${1 + ((f % 24) / 24) * 0.8})`, opacity: 1 - (f % 24) / 24 }} />
              <div style={{ position: 'absolute', left: -16, top: -16, width: 32, height: 32, borderRadius: 16, background: d, border: '5px solid #fff', boxShadow: '0 4px 12px rgba(0,0,0,.4)' }} />
            </div>
          ) : null}
        </div>
      ) : null}
      {chip ? (
        <div style={{ position: 'absolute', top: 1260, left: 0, right: 0, display: 'flex', justifyContent: 'center', transform: `scale(${0.6 + chipPop * 0.4})`, opacity: chipPop }}>
          <div style={{ padding: '14px 36px', borderRadius: 18, background: MARCA.fundo, color: '#fff', fontFamily: FONTE, fontWeight: 900, fontSize: caber(chip, 50, 880), borderLeft: `14px solid ${d}`, whiteSpace: 'nowrap', boxShadow: '0 12px 30px rgba(0,0,0,.25)' }}>{chip}</div>
        </div>
      ) : null}
      {/* Fim: o botão "ver oferta" e o cursor clicando */}
      {parte >= 4 ? (
        <>
          <div style={{ position: 'absolute', top: 1255, left: 0, right: 0, display: 'flex', justifyContent: 'center' }}>
            <div style={{ padding: '22px 70px', borderRadius: 60, background: VERDE, color: '#06210F', fontFamily: FONTE, fontWeight: 900, fontSize: 56, transform: `scale(${apertou ? 0.94 : 1})`, boxShadow: apertou ? '0 0 0 18px rgba(37,211,102,.25)' : '0 12px 30px rgba(0,0,0,.25)' }}>VER OFERTA ▸</div>
          </div>
          <div style={{ position: 'absolute', left: interpolate(clique, [0, 1], [900, 640]), top: interpolate(clique, [0, 1], [1560, 1320]), fontSize: 90 }}>👆</div>
        </>
      ) : null}
    </AbsoluteFill>
  );
};

/* ----------------------------------------------------------------- CONVERSA ---------------------------------------------------------------- */

/** Com quem é a conversa (sorteado): o nome no topo, as reações e o pedido do link mudam junto. */
const CONTATOS: Array<{ nome: string; letra: string; reacoes: string[]; pedidos: string[] }> = [
  { nome: 'Amiga 💛', letra: 'A', reacoes: ['QUE ISSO?? 😍', 'MEU DEUS, EU QUERO 😍', 'AMEI!! 😱', 'PRECISO DISSO 😍'], pedidos: ['onde acha??', 'manda o link!!', 'me passa o link'] },
  { nome: 'Mãe ❤️', letra: 'M', reacoes: ['Que lindo filha 😍', 'Nossa, quero um pra mim', 'Isso é bom mesmo? 🤔'], pedidos: ['Compra um pra mim?', 'Me manda onde compra', 'Onde que acha isso?'] },
  { nome: 'Amor 😍', letra: '♥', reacoes: ['Gostei!! 😍', 'Bora pegar?', 'Isso a gente precisa'], pedidos: ['manda o link', 'pega dois 😂', 'onde compra?'] },
  { nome: 'Irmã 💕', letra: 'I', reacoes: ['MDS QUE ACHADO 😱', 'SOCORRO EU QUERO', 'para tudo 😍'], pedidos: ['link AGORA', 'me manda pfv 🙏', 'onde tá?'] },
  { nome: 'Família 👨‍👩‍👧', letra: 'F', reacoes: ['Tia Rose: que beleza 😍', 'Pai: quanto custa?', 'Vó: compra pra mim 🙏'], pedidos: ['Mãe: manda o link aqui', 'Tia: onde compra?', 'Primo: passa o link'] },
  { nome: 'Vizinha 🏡', letra: 'V', reacoes: ['Ai que lindo 😍', 'Eu tava procurando isso!', 'Nossa, que achado'], pedidos: ['me manda onde comprou', 'onde acha?', 'passa o link vizinha'] },
  { nome: 'Melhor amigo 🤙', letra: 'B', reacoes: ['BRABO 🔥', 'que isso mano', 'achado demais 😮'], pedidos: ['manda o link', 'onde tu achou?', 'passa aí'] },
];
/** A cor dos meus balões (sorteada). */
const BALOES = ['#2B5A3E', '#1F4E8C', '#5B2A86', '#8A2E4C', '#1E6B6B', '#7A4A12'];
/** A primeira mensagem: o gancho do roteiro ou um jeito de puxar conversa. */
const ABERTURAS = ['Olha o que eu achei 😱', 'Achei ISSO aqui 👀', 'Para tudo e olha isso', 'Olha que achado'];

type Mensagem = { de: number; minha: boolean; texto?: string; foto?: boolean; digitando?: number };

const Conversa: React.FC<{ p: PropsDosFormatos }> = ({ p }) => {
  const f = useCurrentFrame();
  const { fps } = useVideoConfig();
  const d = destaqueDe(p);
  const s = sementeDoFundo(p);
  const contato = CONTATOS[s % CONTATOS.length]!;
  const balao = BALOES[(s >>> 3) % BALOES.length]!;
  const fotos = fotosDe(p);
  const fim = p.codigo ? `Oferta nº ${p.codigo} no link da bio 👇` : 'Tá no link da bio 👇';
  // Metade das vezes abre com o gancho do roteiro; na outra, com uma frase de puxar conversa.
  const abertura = (s >>> 5) % 2 ? sentenca(frase(p)) : ABERTURAS[(s >>> 6) % ABERTURAS.length]!;
  const msgs: Mensagem[] = [
    { de: 6, minha: true, texto: abertura },
    { de: 26, minha: true, foto: true },
    { de: 64, minha: false, texto: contato.reacoes[(s >>> 8) % contato.reacoes.length], digitando: 50 },
    { de: 84, minha: true, texto: p.provas[0] ?? p.fato },
    { de: 106, minha: true, texto: p.provas[1] ?? 'Chegou rapidinho' },
    { de: 140, minha: false, texto: contato.pedidos[(s >>> 10) % contato.pedidos.length], digitando: 124 },
    { de: INICIO[4]! + 4, minha: true, texto: fim },
  ];
  const altura = (m: Mensagem) => (m.foto ? 640 : 120);
  // Rola a conversa para a última mensagem ficar acima do selo do número.
  let y = 0;
  const posicoes = msgs.map((m) => {
    const topo = y;
    if (f >= (m.digitando ?? m.de)) y += altura(m) + 26;
    return topo;
  });
  const limite = 1080;
  const rolagem = Math.max(0, y - limite);
  const rolagemSuave = rolagem; // A posição já anda de mensagem em mensagem; o spring de cada balão suaviza a entrada.
  const digitandoAgora = msgs.find((m) => m.digitando !== undefined && f >= m.digitando && f < m.de);
  // Cena 3: a foto abre em tela cheia (a pessoa "toca" na foto).
  const abre = f >= INICIO[3]! && f < INICIO[4]!;
  const tAbre = (f - INICIO[3]!) / T.cena;
  const cam = camera(p, 2, Math.max(0, Math.min(1, tAbre)));
  const entraTela = spring({ frame: f - INICIO[3]!, fps, config: { damping: 15, stiffness: 180 } });
  return (
    <AbsoluteFill style={{ background: '#101418' }}>
      <FundoInfinito semente={s} cor={p.cor} destaque={d} intensidade={0.55} escurecerBaixo={false} />
      <AbsoluteFill style={{ background: 'rgba(10,12,16,.35)' }} />
      {/* Cabeçalho */}
      <div style={{ position: 'absolute', top: 0, left: 0, right: 0, height: 250, background: '#1C232B', display: 'flex', alignItems: 'flex-end', padding: '0 40px 28px', gap: 26, boxShadow: '0 6px 20px rgba(0,0,0,.4)', zIndex: 2 }}>
        <div style={{ fontSize: 50, color: '#fff', fontFamily: TEXTO }}>‹</div>
        <div style={{ width: 96, height: 96, borderRadius: 48, background: `linear-gradient(135deg, ${p.cor}, ${d})`, display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: FONTE, fontSize: 48, color: '#fff' }}>{contato.letra}</div>
        <div style={{ fontFamily: TEXTO, color: '#fff' }}>
          <div style={{ fontSize: 42, fontWeight: 700 }}>{contato.nome}</div>
          <div style={{ fontSize: 28, color: digitandoAgora ? d : '#9AA4AF' }}>{digitandoAgora ? 'digitando…' : 'online'}</div>
        </div>
        <div style={{ marginLeft: 'auto', transform: 'scale(.7)', transformOrigin: 'right bottom' }}><Logo altura={52} /></div>
      </div>
      {/* Mensagens */}
      <div style={{ position: 'absolute', top: 290 - rolagemSuave, left: 0, right: 0 }}>
        {msgs.map((m, i) => {
          const visivel = f >= m.de;
          const pop = spring({ frame: f - m.de, fps, config: { damping: 13, stiffness: 220 } });
          const lado: React.CSSProperties = m.minha ? { right: 40, background: balao, borderRadius: '36px 36px 8px 36px' } : { left: 40, background: '#262D35ee', borderRadius: '36px 36px 36px 8px' };
          if (!visivel) {
            if (m.digitando !== undefined && f >= m.digitando) {
              return (
                <div key={i} style={{ position: 'absolute', top: posicoes[i], left: 40, padding: '30px 40px', borderRadius: '36px 36px 36px 8px', background: '#262D35', display: 'flex', gap: 14 }}>
                  {[0, 1, 2].map((b) => <div key={b} style={{ width: 22, height: 22, borderRadius: 11, background: '#9AA4AF', transform: `translateY(${Math.sin((f + b * 5) / 3) * 6}px)` }} />)}
                </div>
              );
            }
            return null;
          }
          return (
            <div key={i} style={{ position: 'absolute', top: posicoes[i], maxWidth: 860, padding: m.foto ? 14 : '26px 36px', boxShadow: '0 6px 16px rgba(0,0,0,.3)', transform: `scale(${0.6 + pop * 0.4})`, transformOrigin: m.minha ? 'right bottom' : 'left bottom', opacity: pop, ...lado }}>
              {m.foto ? (
                <div style={{ position: 'relative', width: 600, height: 600, borderRadius: 26, overflow: 'hidden', background: '#fff' }}>
                  <Img src={foto(fotos[0]!)} style={{ width: '100%', height: '100%', objectFit: 'contain' }} />
                </div>
              ) : (
                <div style={{ fontFamily: TEXTO, fontSize: caber(m.texto ?? '', 46, 1100), color: '#fff', fontWeight: 700, whiteSpace: 'nowrap' }}>{m.texto}<span style={{ fontSize: 24, color: '#B9C4CE', marginLeft: 18, fontWeight: 400 }}>{m.minha ? '✓✓' : ''}</span></div>
              )}
            </div>
          );
        })}
      </div>
      {/* A foto aberta em tela cheia */}
      {abre ? (
        <AbsoluteFill style={{ background: `rgba(0,0,0,${0.92 * entraTela})`, zIndex: 3 }}>
          <FotoDoProduto src={fotos[fotos.length > 1 ? 1 : 0]!} zoom={cam.zoom} x={cam.x} y={cam.y} foco={focoDa(p, 2)} raio={30} style={{ left: 50, top: 230, width: 980, height: 980, transform: `scale(${0.5 + entraTela * 0.5})`, opacity: entraTela }} />
          <div style={{ position: 'absolute', top: 1240, left: 0, right: 0, display: 'flex', justifyContent: 'center', opacity: entraTela }}>
            <div style={{ padding: '14px 36px', borderRadius: 50, background: d, color: MARCA.fundo, fontFamily: FONTE, fontWeight: 900, fontSize: caber(p.provas[2] ?? p.fato, 50, 900), whiteSpace: 'nowrap' }}>{p.provas[2] ?? p.fato}</div>
          </div>
        </AbsoluteFill>
      ) : null}
    </AbsoluteFill>
  );
};

/* ------------------------------------------------------------------- CAIXA ----------------------------------------------------------------- */

const Confete: React.FC<{ desde: number; cores: string[] }> = ({ desde, cores }) => {
  const f = useCurrentFrame() - desde;
  if (f < 0 || f > 60) return null;
  return (
    <>
      {Array.from({ length: 46 }, (_, i) => {
        const ang = (i * 137.5 * Math.PI) / 180;
        const vel = 18 + ((i * 7) % 13);
        const x = 540 + Math.cos(ang) * vel * f;
        const y = 760 + Math.sin(ang) * vel * f + 0.9 * f * f;
        return <div key={i} style={{ position: 'absolute', left: x, top: y, width: 22, height: 12, background: cores[i % cores.length], transform: `rotate(${f * 14 + i * 20}deg)`, opacity: interpolate(f, [40, 60], [1, 0], travar) }} />;
      })}
    </>
  );
};

const Caixa: React.FC<{ p: PropsDosFormatos }> = ({ p }) => {
  const f = useCurrentFrame();
  const { fps } = useVideoConfig();
  const d = destaqueDe(p);
  const ABRE = 40;
  const tremor = f < ABRE ? Math.sin(f * 1.9) * interpolate(f, [0, ABRE], [2, 14]) : 0;
  const tampa = interpolate(f, [ABRE, ABRE + 14], [0, 1], travar);
  const sai = spring({ frame: f - ABRE - 2, fps, config: { damping: 11, stiffness: 140, mass: 0.8 } });
  const parte = parteDo(f);
  const k = Math.min(2, Math.max(0, parte - 1));
  const t = parte >= 1 && parte <= 3 ? (f - INICIO[parte]!) / T.cena : 0;
  const cam = parte >= 1 && parte <= 3 ? camera(p, k, t) : { zoom: 1 + Math.max(0, f - ABRE) * 0.0015, x: 0, y: 0 };
  const fotos = fotosDe(p);
  const adesivos = [0, 1, 2].filter((i) => f >= INICIO[i + 1]! + 4 && p.provas[i]);
  const lugares = [{ left: 40, top: 300, rot: -9 }, { right: 40, top: 640, rot: 7 }, { left: 70, top: 1000, rot: -4 }];
  const balanco = Math.sin(f / 16) * 2;
  return (
    <AbsoluteFill style={{ background: MARCA.fundo, overflow: 'hidden' }}>
      <FundoInfinito semente={sementeDoFundo(p)} desenho="raios" cor={p.cor} destaque={d} />
      <div style={{ position: 'absolute', top: 60, width: '100%', display: 'flex', justifyContent: 'center' }}><Logo altura={60} /></div>
      {/* A caixa (some depois que abre) */}
      {f < ABRE + 20 ? (
        <div style={{ position: 'absolute', left: 270, top: 620, width: 540, height: 600, transform: `rotate(${tremor}deg) translateY(${tampa * 160}px)`, opacity: 1 - interpolate(f, [ABRE + 6, ABRE + 20], [0, 1], travar) }}>
          <div style={{ position: 'absolute', left: 0, top: 160, width: 540, height: 440, background: p.cor, borderRadius: 18, boxShadow: '0 30px 60px rgba(0,0,0,.6)' }}>
            <div style={{ position: 'absolute', left: 230, top: 0, width: 80, height: 440, background: d }} />
            <div style={{ position: 'absolute', left: 0, right: 0, top: 120, textAlign: 'center', fontFamily: FONTE, fontSize: 200, color: '#fff', textShadow: '0 8px 20px rgba(0,0,0,.4)' }}>?</div>
          </div>
          <div style={{ position: 'absolute', left: -30, top: 40, width: 600, height: 140, background: p.cor, filter: 'brightness(1.15)', borderRadius: 16, transform: `translate(${tampa * 260}px, ${-tampa * 700}px) rotate(${tampa * 50}deg)`, boxShadow: '0 12px 24px rgba(0,0,0,.4)' }}>
            <div style={{ position: 'absolute', left: 260, top: 0, width: 80, height: 140, background: d }} />
            <div style={{ position: 'absolute', left: 220, top: -90, width: 160, height: 100, borderRadius: '50% 50% 10px 10px', border: `22px solid ${d}`, borderBottom: 'none' }} />
          </div>
        </div>
      ) : null}
      {/* A frase do gancho, em cima da caixa */}
      {f < ABRE + 8 ? <Frase linhas={frase(p)} y={250} estilo={p.variacao?.abertura} destaque={d} /> : null}
      {/* O produto saindo da caixa */}
      {f >= ABRE ? (
        <div style={{ position: 'absolute', left: 90, top: 260 + (1 - sai) * 500, width: 900, height: 900, transform: `scale(${0.2 + sai * 0.8}) rotate(${balanco}deg)`, borderRadius: 40, background: '#fff', overflow: 'hidden', boxShadow: `0 0 0 10px ${d}, 0 40px 90px rgba(0,0,0,.6)` }}>
          <FotoDoProduto src={fotos[k % fotos.length]!} zoom={cam.zoom} x={cam.x} y={cam.y} foco={focoDa(p, k)} style={{ inset: 0, width: '100%', height: '100%' }} />
        </div>
      ) : null}
      {f >= ABRE && f < ABRE + 10 ? <AbsoluteFill style={{ background: '#fff', opacity: interpolate(f, [ABRE, ABRE + 10], [0.8, 0], travar) }} /> : null}
      <Confete desde={ABRE} cores={[d, '#fff', p.cor, MARCA.vermelho, VERDE]} />
      {/* Cada prova vira um adesivo colado no produto e fica até o fim */}
      {parte <= 4 ? adesivos.map((i) => {
        const bate = spring({ frame: f - INICIO[i + 1]! - 4, fps, config: { damping: 8, stiffness: 300 } });
        const l = lugares[i]!;
        const texto = p.provas[i]!;
        return (
          <div key={i} style={{ position: 'absolute', top: l.top, ...('left' in l ? { left: l.left } : { right: l.right }), transform: `scale(${2.2 - bate * 1.2}) rotate(${l.rot}deg)`, opacity: Math.min(1, bate * 2), padding: '16px 34px', borderRadius: 14, background: i === 1 ? MARCA.vermelho : d, color: i === 1 ? '#fff' : MARCA.fundo, border: '6px solid #fff', fontFamily: FONTE, fontWeight: 900, fontSize: caber(texto, 52, 760), whiteSpace: 'nowrap', boxShadow: '0 14px 30px rgba(0,0,0,.5)' }}>{texto}</div>
        );
      }) : null}
      {parte === 4 ? (
        <div style={{ position: 'absolute', top: 1190, left: 0, right: 0, textAlign: 'center', fontFamily: FONTE, fontWeight: 900, fontSize: 70, color: '#fff', textShadow: '0 6px 20px rgba(0,0,0,.7)', transform: `scale(${spring({ frame: f - INICIO[4]!, fps, config: { damping: 9 } })})` }}>ABRIU. <span style={{ color: d }}>GOSTOU?</span></div>
      ) : null}
    </AbsoluteFill>
  );
};

/* ------------------------------------------------------------------ MOSAICO ---------------------------------------------------------------- */

const Mosaico: React.FC<{ p: PropsDosFormatos }> = ({ p }) => {
  const f = useCurrentFrame();
  const { fps } = useVideoConfig();
  const d = destaqueDe(p);
  const fotos = fotosDe(p);
  const GRADE = { top: 250, lado: 480, gap: 20 };
  const casa = (i: number) => ({ left: 50 + (i % 2) * (GRADE.lado + GRADE.gap), top: GRADE.top + Math.floor(i / 2) * (GRADE.lado + GRADE.gap), width: GRADE.lado, height: GRADE.lado });
  const GRANDE = { left: 50, top: 220, width: 980, height: 980 };
  // Recortes: a mesma foto vista de 4 jeitos (ou as fotos do anúncio, quando há várias).
  const recortes = [0, 1, 2, 3].map((i) => ({ src: fotos[i % fotos.length]!, zoom: fotos.length > i ? 1 : [1, 1.7, 1.7, 2.2][i]!, foco: ['50%', '28%', '72%', '50%'][i]! }));
  const parte = parteDo(f);
  const aberta = parte >= 1 && parte <= 3 ? [3, 1, 2][parte - 1]! : -1;
  const tAbre = parte >= 1 && parte <= 3 ? interpolate(f - INICIO[parte]!, [0, 9], [0, 1], travar) : 0;
  const t = parte >= 1 && parte <= 3 ? (f - INICIO[parte]!) / T.cena : 0;
  const k = Math.max(0, parte - 1);
  const cam = camera(p, k, t);
  const chip = parte >= 1 && parte <= 3 ? p.provas[k] : undefined;
  const chipPop = spring({ frame: f - (INICIO[parte] ?? 0) - 6, fps, config: { damping: 9, stiffness: 240 } });
  const lerp = (a: number, b: number) => a + (b - a) * tAbre;
  return (
    <AbsoluteFill style={{ background: MARCA.fundo }}>
      <FundoInfinito semente={sementeDoFundo(p)} cor={p.cor} destaque={d} />
      <div style={{ position: 'absolute', top: 60, width: '100%', display: 'flex', justifyContent: 'center' }}><Logo altura={60} /></div>
      {recortes.map((r, i) => {
        const entra = spring({ frame: f - i * 4, fps, config: { damping: 13, stiffness: 190 } });
        const c = casa(i);
        const deX = (i % 2 ? 1 : -1) * 700;
        const deY = (i < 2 ? -1 : 1) * 500;
        const ehAberta = i === aberta;
        const pos = ehAberta ? { left: lerp(c.left, GRANDE.left), top: lerp(c.top, GRANDE.top), width: lerp(c.width, GRANDE.width), height: lerp(c.height, GRANDE.height) } : c;
        const zoom = ehAberta ? cam.zoom * r.zoom : r.zoom * (1 + Math.sin((f + i * 20) / 30) * 0.03);
        return (
          <FotoDoProduto key={i} src={r.src} zoom={zoom} foco={ehAberta ? focoDa(p, k) : r.foco} x={ehAberta ? cam.x : 0} y={ehAberta ? cam.y : 0} raio={ehAberta ? 36 : 24}
            style={{ ...pos, zIndex: ehAberta ? 2 : 1, transform: `translate(${(1 - entra) * deX}px, ${(1 - entra) * deY}px)`, boxShadow: ehAberta ? `0 0 0 8px ${d}, 0 30px 70px rgba(0,0,0,.6)` : '0 10px 24px rgba(0,0,0,.4)', filter: aberta >= 0 && !ehAberta ? 'brightness(.35) blur(2px)' : 'none' }} />
        );
      })}
      {/* Número de cada recorte na grade */}
      {f < INICIO[1]! || parte >= 4 ? [0, 1, 2, 3].map((i) => <div key={i} style={{ position: 'absolute', left: casa(i).left + 20, top: casa(i).top + 20, width: 64, height: 64, borderRadius: 32, background: d, color: MARCA.fundo, fontFamily: FONTE, fontSize: 40, display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 3 }}>{i + 1}</div>) : null}
      {f < INICIO[1]! ? <div style={{ position: 'absolute', top: 0, left: 0, right: 0, height: 1920, zIndex: 4 }}><Frase linhas={frase(p)} y={600} estilo={p.variacao?.abertura} destaque={d} /></div> : null}
      {chip ? (
        <div style={{ position: 'absolute', top: 1240, left: 0, right: 0, display: 'flex', justifyContent: 'center', zIndex: 4, transform: `translateY(${(1 - chipPop) * 40}px)`, opacity: chipPop }}>
          <div style={{ padding: '14px 40px', borderRadius: 50, background: 'rgba(14,14,16,.92)', border: `4px solid ${d}`, color: '#fff', fontFamily: FONTE, fontWeight: 900, fontSize: caber(chip, 50, 880), whiteSpace: 'nowrap' }}>{chip}</div>
        </div>
      ) : null}
      {parte >= 4 ? <div style={{ position: 'absolute', top: 1255, left: 60, right: 60, textAlign: 'center', fontFamily: FONTE, fontWeight: 900, fontSize: caber(p.nome.join(' '), 54, 960), color: '#fff', whiteSpace: 'nowrap', zIndex: 4 }}>{p.nome.join(' ')}</div> : null}
    </AbsoluteFill>
  );
};

/* ------------------------------------------------------------------- PLACAR ---------------------------------------------------------------- */

const formatarVendas = (n: number) => (n >= 1000 ? `${(n / 1000).toLocaleString('pt-BR', { maximumFractionDigits: n >= 10000 ? 0 : 1 })} mil` : String(Math.round(n)));

const Placar: React.FC<{ p: PropsDosFormatos }> = ({ p }) => {
  const f = useCurrentFrame();
  const { fps } = useVideoConfig();
  const d = destaqueDe(p);
  const n = p.numeros ?? {};
  const fotos = fotosDe(p);
  const parte = parteDo(f);
  const k = Math.min(2, Math.max(0, parte - 1));
  const t = parte >= 1 && parte <= 3 ? (f - INICIO[parte]!) / T.cena : 0;
  const cam = parte >= 1 && parte <= 3 ? camera(p, k, t) : { zoom: 1.02 + f * 0.001, x: 0, y: 0 };
  const entra = spring({ frame: f, fps, config: { damping: 13, stiffness: 160 } });
  const conta = (de: number, ate: number) => interpolate(f - (INICIO[parte] ?? 0), [4, 34], [de, ate], { ...travar, easing: (x) => 1 - Math.pow(1 - x, 3) });
  // As 3 linhas do placar: o que houver de nota, vendas, desconto, frete (e as provas para completar).
  type Linha = { rotulo: string; valor: (vivo: boolean) => string; estrelas?: number };
  const linhas: Linha[] = [];
  if (n.nota && n.nota >= 4) linhas.push({ rotulo: 'NOTA DE QUEM COMPROU', valor: (v) => `★ ${(v ? conta(0, n.nota!) : n.nota!).toFixed(1).replace('.', ',')}`, estrelas: n.nota });
  if (n.vendas && n.vendas >= 50) linhas.push({ rotulo: 'JÁ VENDIDOS', valor: (v) => formatarVendas(v ? conta(0, n.vendas!) : n.vendas!) });
  if (n.desconto && n.desconto >= 5) linhas.push({ rotulo: 'ABAIXO DO PREÇO DE ANTES', valor: (v) => `-${Math.round(v ? conta(0, n.desconto!) : n.desconto!)}%` });
  if (n.frete) linhas.push({ rotulo: 'ENTREGA', valor: () => 'FRETE GRÁTIS' });
  for (const prova of [...p.provas, p.fato]) if (linhas.length < 3 && prova && !linhas.some((l) => l.valor(false) === prova)) linhas.push({ rotulo: 'DETALHE', valor: () => prova });
  const atual = parte >= 1 && parte <= 3 ? linhas[k] : undefined;
  const pop = spring({ frame: f - (INICIO[parte] ?? 0), fps, config: { damping: 10, stiffness: 220 } });
  return (
    <AbsoluteFill style={{ background: '#0B0F1A' }}>
      <FundoInfinito semente={sementeDoFundo(p)} desenho="grade" cor={p.cor} destaque={d} />
      <div style={{ position: 'absolute', top: 60, width: '100%', display: 'flex', justifyContent: 'center' }}><Logo altura={60} /></div>
      {/* O produto em cima, numa tela com cantos de "mira" */}
      <div style={{ position: 'absolute', left: 140, top: 190, width: 800, height: 720, transform: `scale(${0.7 + entra * 0.3})`, opacity: entra }}>
        <FotoDoProduto src={fotos[k % fotos.length]!} zoom={cam.zoom} x={cam.x} y={cam.y} foco={focoDa(p, k)} raio={28} style={{ inset: 0, width: '100%', height: '100%' }} />
        {[[0, 0], [1, 0], [0, 1], [1, 1]].map(([x, y], i) => (
          <div key={i} style={{ position: 'absolute', [x ? 'right' : 'left']: -22, [y ? 'bottom' : 'top']: -22, width: 80, height: 80, borderColor: d, borderStyle: 'solid', borderWidth: 0, [`border${y ? 'Bottom' : 'Top'}Width`]: 10, [`border${x ? 'Right' : 'Left'}Width`]: 10 } as React.CSSProperties} />
        ))}
      </div>
      {f < INICIO[1]! ? <Frase linhas={frase(p)} y={960} estilo={p.variacao?.abertura} destaque={d} /> : null}
      {/* O número da cena, grande, contando */}
      {atual ? (
        <div style={{ position: 'absolute', top: 960, left: 0, right: 0, textAlign: 'center', transform: `scale(${0.7 + pop * 0.3})` }}>
          <div style={{ fontFamily: TEXTO, fontWeight: 700, fontSize: 36, letterSpacing: 4, color: '#9AA4C0' }}>{atual.rotulo}</div>
          <div style={{ fontFamily: FONTE, fontWeight: 900, fontSize: caber(atual.valor(false), 150, 980), color: d, textShadow: `0 0 30px ${d}66`, lineHeight: 1.15 }}>{atual.valor(true)}</div>
          {atual.estrelas ? <div style={{ fontSize: 60, letterSpacing: 8 }}>{[0, 1, 2, 3, 4].map((s) => <span key={s} style={{ color: conta(0, atual.estrelas!) >= s + 0.5 ? d : '#38405A' }}>★</span>)}</div> : null}
        </div>
      ) : null}
      {/* O fim: as 3 linhas juntas, como um placar */}
      {parte >= 4 ? (
        <div style={{ position: 'absolute', top: 950, left: 90, right: 90, display: 'flex', flexDirection: 'column', gap: 16 }}>
          {linhas.slice(0, 3).map((l, i) => {
            const e = spring({ frame: f - INICIO[4]! - i * 4, fps, config: { damping: 12 } });
            return (
              <div key={i} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '14px 30px', borderRadius: 16, background: 'rgba(255,255,255,.08)', border: `2px solid ${d}55`, transform: `translateX(${(1 - e) * 600}px)` }}>
                <div style={{ fontFamily: TEXTO, fontWeight: 700, fontSize: 28, color: '#9AA4C0' }}>{l.rotulo}</div>
                <div style={{ fontFamily: FONTE, fontSize: caber(l.valor(false), 50, 480), color: '#fff', whiteSpace: 'nowrap' }}>{l.valor(false)}</div>
              </div>
            );
          })}
        </div>
      ) : null}
    </AbsoluteFill>
  );
};


/* ---------------------------------------------------------------- RASPADINHA --------------------------------------------------------------- */

const Raspadinha: React.FC<{ p: PropsDosFormatos }> = ({ p }) => {
  const f = useCurrentFrame();
  const { fps } = useVideoConfig();
  const d = destaqueDe(p);
  const fotos = fotosDe(p);
  const parte = parteDo(f);
  const k = Math.min(2, Math.max(0, parte - 1));
  const t = parte >= 1 && parte <= 3 ? (f - INICIO[parte]!) / T.cena : 0;
  const cam = parte >= 1 && parte <= 3 ? camera(p, k, t) : { zoom: 1, x: 0, y: 0 };
  const C = { left: 110, top: 380, lado: 860 };
  // A moeda raspa em zigue-zague do quadro 8 ao 48; cada ponto do caminho abre um furo na película.
  const RASPA = [8, 48];
  const passos = 70;
  const caminho = Array.from({ length: passos }, (_, i) => {
    const u = i / (passos - 1);
    const linha = Math.floor(u * 7);
    const dentro = (u * 7) % 1;
    return { x: 60 + (linha % 2 ? 1 - dentro : dentro) * (C.lado - 120), y: 70 + (linha + dentro) * ((C.lado - 140) / 7), quadro: RASPA[0]! + u * (RASPA[1]! - RASPA[0]!) };
  });
  const feitos = caminho.filter((c) => f >= c.quadro);
  const ponta = feitos[feitos.length - 1];
  const somePelicula = interpolate(f, [RASPA[1]!, RASPA[1]! + 8], [1, 0], travar);
  const premio = parte >= 1 && parte <= 3 ? p.provas[k] : undefined;
  const carimbo = spring({ frame: f - (INICIO[parte] ?? 0) - 3, fps, config: { damping: 8, stiffness: 260 } });
  const id = `raspa-${sementeDoFundo(p)}`;
  return (
    <AbsoluteFill>
      <FundoInfinito semente={sementeDoFundo(p)} particula="brilho" cor={p.cor} destaque={d} />
      <div style={{ position: 'absolute', top: 60, width: '100%', display: 'flex', justifyContent: 'center' }}><Logo altura={60} /></div>
      {/* O bilhete */}
      <div style={{ position: 'absolute', left: C.left - 40, top: C.top - 170, width: C.lado + 80, height: C.lado + 230, borderRadius: 40, background: `linear-gradient(160deg, ${d}, #fff 45%, ${d})`, boxShadow: '0 30px 70px rgba(0,0,0,.6)', transform: `rotate(${Math.sin(f / 30) * 1.2}deg)` }}>
        <div style={{ position: 'absolute', top: 30, left: 0, right: 0, textAlign: 'center', fontFamily: FONTE, fontWeight: 900, fontSize: 64, color: MARCA.fundo, letterSpacing: 2 }}>{parte >= 1 ? 'VOCÊ GANHOU!' : 'RASPE E DESCUBRA'}</div>
        <div style={{ position: 'absolute', left: 40, top: 170, width: C.lado, height: C.lado, borderRadius: 24, overflow: 'hidden', background: '#fff' }}>
          <FotoDoProduto src={fotos[k % fotos.length]!} zoom={cam.zoom} x={cam.x} y={cam.y} foco={focoDa(p, k)} style={{ inset: 0, width: '100%', height: '100%' }} />
          {somePelicula > 0 ? (
            <svg width={C.lado} height={C.lado} style={{ position: 'absolute', inset: 0, opacity: somePelicula }}>
              <defs>
                <linearGradient id={`${id}-g`} x1="0" y1="0" x2="1" y2="1">
                  <stop offset="0" stopColor="#E6E8EC" /><stop offset=".45" stopColor="#A9AFB8" /><stop offset=".55" stopColor="#F4F5F7" /><stop offset="1" stopColor="#8E949D" />
                </linearGradient>
                <mask id={`${id}-m`}>
                  <rect width={C.lado} height={C.lado} fill="#fff" />
                  {feitos.map((c, i) => <circle key={i} cx={c.x} cy={c.y} r={95} fill="#000" />)}
                </mask>
              </defs>
              <g mask={`url(#${id}-m)`}>
                <rect width={C.lado} height={C.lado} fill={`url(#${id}-g)`} />
                <text x={C.lado / 2} y={C.lado / 2 + 30} textAnchor="middle" fontFamily={FONTE} fontSize="92" fill="#6B7280" opacity=".7">RASPE AQUI ✦</text>
              </g>
            </svg>
          ) : null}
        </div>
        {premio ? (
          <div style={{ position: 'absolute', left: 0, right: 0, top: C.lado + 100, display: 'flex', justifyContent: 'center', transform: `scale(${1.8 - carimbo * 0.8}) rotate(-3deg)`, opacity: Math.min(1, carimbo * 2) }}>
            <div style={{ padding: '12px 34px', borderRadius: 14, background: MARCA.vermelho, color: '#fff', border: '5px solid #fff', fontFamily: FONTE, fontWeight: 900, fontSize: caber(`PRÊMIO: ${premio}`, 50, 820), whiteSpace: 'nowrap', boxShadow: '0 10px 24px rgba(0,0,0,.4)' }}>PRÊMIO: {premio}</div>
          </div>
        ) : null}
      </div>
      {/* A moeda */}
      {ponta && somePelicula > 0 ? <div style={{ position: 'absolute', left: C.left + ponta.x - 20, top: C.top + ponta.y - 40, fontSize: 120, transform: `rotate(${f * 12}deg)` }}>🪙</div> : null}
      {f < RASPA[0]! + 20 ? <Frase linhas={frase(p)} y={640} estilo={p.variacao?.abertura} destaque={d} /> : null}
      {parte === 4 ? <div style={{ position: 'absolute', top: 1318, left: 0, right: 0, textAlign: 'center', fontFamily: FONTE, fontWeight: 900, fontSize: 64, color: '#fff', textShadow: '0 6px 20px rgba(0,0,0,.7)' }}>RASPOU, <span style={{ color: d }}>ACHOU!</span></div> : null}
    </AbsoluteFill>
  );
};

/* ------------------------------------------------------------------ PLANTÃO ---------------------------------------------------------------- */

const Plantao: React.FC<{ p: PropsDosFormatos }> = ({ p }) => {
  const f = useCurrentFrame();
  const { fps } = useVideoConfig();
  const fotos = fotosDe(p);
  const parte = parteDo(f);
  const k = Math.min(2, Math.max(0, parte - 1));
  const t = parte >= 1 && parte <= 3 ? (f - INICIO[parte]!) / T.cena : 0;
  const cam = parte >= 1 && parte <= 3 ? camera(p, k, t) : { zoom: 1 + f * 0.002, x: 0, y: 0 };
  const VERMELHO = '#D90429';
  // Vinheta: faixas vermelha e branca cruzando a tela (0-18), depois o estúdio.
  const vinheta = interpolate(f, [0, 9, 18], [0, 1, 2], travar);
  const manchete = parte === 0 ? frase(p).join(' ') : parte <= 3 ? (p.provas[k] ?? p.fato) : p.nome.join(' ');
  const entraManchete = spring({ frame: f - (parte === 0 ? 16 : INICIO[parte]!), fps, config: { damping: 15, stiffness: 200 } });
  const letreiro = [p.nome.join(' '), ...p.provas, p.fato, p.codigo ? `OFERTA Nº ${p.codigo} NO LINK DA BIO` : 'LINK NA BIO'].filter(Boolean).join('   •   ').toUpperCase();
  const hora = `${String(19 + Math.floor(f / 1800)).padStart(2, '0')}:${String(42 + Math.floor(f / 30) % 18).padStart(2, '0')}`;
  return (
    <AbsoluteFill style={{ background: '#06122B', overflow: 'hidden' }}>
      <FundoInfinito semente={sementeDoFundo(p)} particula="bokeh" desenho="nenhum" cor="#1D4ED8" destaque="#60A5FA" intensidade={0.8} escurecerBaixo={false} />
      <AbsoluteFill style={{ background: 'repeating-linear-gradient(115deg, rgba(255,255,255,.04) 0 2px, transparent 2px 60px)' }} />
      {/* Selo AO VIVO e relógio */}
      <div style={{ position: 'absolute', top: 70, left: 50, display: 'flex', gap: 16, alignItems: 'center' }}>
        <div style={{ padding: '8px 20px', borderRadius: 8, background: VERMELHO, color: '#fff', fontFamily: TEXTO, fontWeight: 900, fontSize: 34, display: 'flex', alignItems: 'center', gap: 10 }}><span style={{ width: 16, height: 16, borderRadius: 8, background: '#fff', opacity: Math.floor(f / 15) % 2 ? 0.3 : 1 }} />AO VIVO</div>
        <div style={{ padding: '8px 16px', borderRadius: 8, background: 'rgba(0,0,0,.5)', color: '#fff', fontFamily: TEXTO, fontWeight: 700, fontSize: 32 }}>{hora}</div>
      </div>
      <div style={{ position: 'absolute', top: 64, right: 50, transform: 'scale(.8)', transformOrigin: 'right top' }}><Logo altura={56} /></div>
      {/* A "tela" do estúdio com o produto */}
      <div style={{ position: 'absolute', left: 50, top: 190, width: 980, height: 820, borderRadius: 18, overflow: 'hidden', border: '6px solid rgba(255,255,255,.85)', boxShadow: '0 30px 70px rgba(0,0,0,.6)' }}>
        <FotoDoProduto src={fotos[k % fotos.length]!} zoom={cam.zoom} x={cam.x} y={cam.y} foco={focoDa(p, k)} style={{ inset: 0, width: '100%', height: '100%' }} />
        <div style={{ position: 'absolute', top: 18, right: 18, padding: '6px 16px', borderRadius: 6, background: 'rgba(0,0,0,.6)', color: '#fff', fontFamily: TEXTO, fontWeight: 700, fontSize: 26 }}>EXCLUSIVO</div>
      </div>
      {/* Tarja: URGENTE + manchete */}
      <div style={{ position: 'absolute', top: 1040, left: 0, right: 0, transform: `translateX(${(1 - entraManchete) * -1100}px)` }}>
        <div style={{ display: 'inline-block', marginLeft: 50, padding: '10px 28px', background: VERMELHO, color: '#fff', fontFamily: FONTE, fontWeight: 900, fontSize: 44, transform: 'skewX(-8deg)' }}>{parte >= 4 ? 'CORRE!' : 'URGENTE'}</div>
        <div style={{ margin: '0 50px', padding: '18px 30px', background: '#fff', color: '#0B1B3F', fontFamily: FONTE, fontWeight: 900, fontSize: caber(manchete.toUpperCase(), 58, 900), whiteSpace: 'nowrap', overflow: 'hidden', borderLeft: `14px solid ${VERMELHO}` }}>{manchete.toUpperCase()}</div>
      </div>
      {/* Letreiro correndo */}
      <div style={{ position: 'absolute', top: 1240, left: 0, right: 0, height: 74, background: '#0B1B3F', borderTop: `4px solid ${VERMELHO}`, overflow: 'hidden', display: 'flex', alignItems: 'center' }}>
        <div style={{ padding: '0 22px', height: '100%', display: 'flex', alignItems: 'center', background: VERMELHO, color: '#fff', fontFamily: FONTE, fontSize: 30, zIndex: 1 }}>ACHADOS</div>
        <div style={{ whiteSpace: 'nowrap', fontFamily: TEXTO, fontWeight: 700, fontSize: 34, color: '#fff', transform: `translateX(${1000 - f * 9}px)` }}>{letreiro}   •   {letreiro}</div>
      </div>
      {/* Vinheta de abertura */}
      {vinheta < 2 ? (
        <AbsoluteFill style={{ pointerEvents: 'none' }}>
          <div style={{ position: 'absolute', top: 0, bottom: 0, width: 1400, left: interpolate(vinheta, [0, 1, 2], [-1500, -160, 1200]), background: VERMELHO, transform: 'skewX(-18deg)' }} />
          <div style={{ position: 'absolute', top: 0, bottom: 0, width: 1400, left: interpolate(vinheta, [0, 1, 2], [-1700, -200, 1500]), background: '#fff', opacity: 0.9, transform: 'skewX(-18deg)', mixBlendMode: 'overlay' }} />
          <div style={{ position: 'absolute', top: 820, left: 0, right: 0, textAlign: 'center', fontFamily: FONTE, fontWeight: 900, fontSize: 110, color: '#fff', opacity: interpolate(vinheta, [0.6, 1, 1.5], [0, 1, 0], travar), fontStyle: 'italic' }}>PLANTÃO<br />DE OFERTAS</div>
        </AbsoluteFill>
      ) : null}
    </AbsoluteFill>
  );
};

/* ------------------------------------------------------------------- LISTA ----------------------------------------------------------------- */

const Lista: React.FC<{ p: PropsDosFormatos }> = ({ p }) => {
  const f = useCurrentFrame();
  const { fps } = useVideoConfig();
  const d = destaqueDe(p);
  const fotos = fotosDe(p);
  const parte = parteDo(f);
  const k = Math.min(2, Math.max(0, parte - 1));
  const t = parte >= 1 && parte <= 3 ? (f - INICIO[parte]!) / T.cena : 0;
  const cam = parte >= 1 && parte <= 3 ? camera(p, k, t) : { zoom: 1.02, x: 0, y: 0 };
  const CANETA = '#1E3A8A';
  const entra = spring({ frame: f, fps, config: { damping: 14, stiffness: 140 } });
  const itens = [0, 1, 2].map((i) => ({ texto: p.provas[i] ?? p.fato, de: INICIO[i + 1]! + 2 }));
  const escrito = (texto: string, de: number) => texto.slice(0, Math.max(0, Math.floor((f - de) / 0.8)));
  const titulo = frase(p).join(' ');
  return (
    <AbsoluteFill style={{ background: '#2B2118' }}>
      <FundoInfinito semente={sementeDoFundo(p)} desenho="nenhum" cor={p.cor} destaque={d} intensidade={0.7} escurecerBaixo={false} />
      {/* A folha de caderno */}
      <div style={{ position: 'absolute', left: 50, top: 140, width: 980, height: 1250, borderRadius: 10, background: '#FFFDF5', backgroundImage: 'repeating-linear-gradient(180deg, transparent 0 66px, #BFD4F2 66px 69px)', boxShadow: '0 30px 70px rgba(0,0,0,.55)', transform: `rotate(${-1 + (1 - entra) * -6}deg) translateY(${(1 - entra) * 300}px)`, overflow: 'hidden' }}>
        <div style={{ position: 'absolute', top: 0, bottom: 0, left: 110, width: 4, background: '#F28B8B' }} />
        {Array.from({ length: 9 }, (_, i) => <div key={i} style={{ position: 'absolute', left: 36, top: 70 + i * 135, width: 36, height: 36, borderRadius: 18, background: '#2B2118', boxShadow: 'inset 0 4px 6px rgba(0,0,0,.6)' }} />)}
        <div style={{ position: 'absolute', left: 140, top: 40, fontFamily: FONTE, fontSize: 44, color: '#B91C1C', fontStyle: 'italic' }}>Lista de desejos ✍️</div>
        <div style={{ position: 'absolute', left: 140, top: 110, right: 40, fontFamily: FONTE, fontSize: caber(titulo, 50, 800), color: CANETA, whiteSpace: 'nowrap' }}>{escrito(titulo, 6)}</div>
        {/* A foto presa com fita */}
        <div style={{ position: 'absolute', left: 190, top: 210, width: 640, height: 640, padding: 18, background: '#fff', boxShadow: '0 14px 30px rgba(0,0,0,.35)', transform: `rotate(${2 + Math.sin(f / 40)}deg)` }}>
          <FotoDoProduto src={fotos[k % fotos.length]!} zoom={cam.zoom} x={cam.x} y={cam.y} foco={focoDa(p, k)} style={{ left: 18, top: 18, width: 604, height: 604 }} />
          <div style={{ position: 'absolute', top: -26, left: 220, width: 200, height: 56, background: `${d}AA`, transform: 'rotate(-4deg)' }} />
        </div>
        {/* Os itens: escritos e marcados um por cena */}
        {itens.map((it, i) => {
          if (f < it.de) return null;
          const marca = interpolate(f - it.de, [it.texto.length * 0.8, it.texto.length * 0.8 + 10], [0, 1], travar);
          return (
            <div key={i} style={{ position: 'absolute', left: 140, top: 885 + i * 100, display: 'flex', alignItems: 'center', gap: 26 }}>
              <svg width="66" height="66" viewBox="0 0 66 66"><rect x="5" y="5" width="56" height="56" rx="8" fill="none" stroke={CANETA} strokeWidth="5" /><path d="M14 34 L28 48 L54 14" fill="none" stroke="#16A34A" strokeWidth="9" strokeLinecap="round" strokeLinejoin="round" strokeDasharray="70" strokeDashoffset={70 * (1 - marca)} /></svg>
              <div style={{ fontFamily: FONTE, fontSize: caber(it.texto, 54, 700), color: CANETA, whiteSpace: 'nowrap', textDecoration: marca >= 1 && parte >= 4 ? 'none' : 'none' }}>{escrito(it.texto, it.de)}</div>
            </div>
          );
        })}
        {parte >= 4 ? (
          <svg width="980" height="1250" style={{ position: 'absolute', inset: 0 }}>
            <ellipse cx="490" cy="535" rx="380" ry="360" fill="none" stroke="#DC2626" strokeWidth="9" strokeDasharray="2400" strokeDashoffset={2400 * (1 - interpolate(f - INICIO[4]!, [0, 18], [0, 1], travar))} transform="rotate(-6 490 535)" />
          </svg>
        ) : null}
      </div>
      {parte >= 4 ? <div style={{ position: 'absolute', top: 1010, right: 80, fontFamily: FONTE, fontSize: 96, color: '#DC2626', textShadow: '0 4px 0 #fff', transform: `rotate(-8deg) scale(${spring({ frame: f - INICIO[4]! - 10, fps, config: { damping: 8 } })})` }}>ESSE! ✓</div> : null}
      <div style={{ position: 'absolute', top: 40, right: 60, transform: 'scale(.75)', transformOrigin: 'right top' }}><Logo altura={56} /></div>
    </AbsoluteFill>
  );
};

/* ------------------------------------------------------------------ CORTINA ---------------------------------------------------------------- */

const Letreiro: React.FC<{ texto: string; cor: string; y: number; atraso: number }> = ({ texto, cor, y, atraso }) => {
  const f = useCurrentFrame();
  const { fps } = useVideoConfig();
  const pop = spring({ frame: f - atraso, fps, config: { damping: 10, stiffness: 220 } });
  const lampadas = 18;
  return (
    <div style={{ position: 'absolute', top: y, left: 0, right: 0, display: 'flex', justifyContent: 'center', transform: `scale(${0.5 + pop * 0.5})`, opacity: pop }}>
      <div style={{ position: 'relative', padding: '22px 50px', borderRadius: 20, background: '#1A0D05', border: `6px solid ${cor}`, boxShadow: `0 0 30px ${cor}88` }}>
        {Array.from({ length: lampadas }, (_, i) => {
          const lado = i < lampadas / 2;
          const pos = ((i % (lampadas / 2)) + 0.5) / (lampadas / 2);
          const aceso = (Math.floor(f / 4) + i) % 3 !== 0;
          return <div key={i} style={{ position: 'absolute', [lado ? 'top' : 'bottom']: -13, left: `${pos * 100}%`, width: 18, height: 18, marginLeft: -9, borderRadius: 9, background: aceso ? '#FFF3B0' : '#6B5B2B', boxShadow: aceso ? '0 0 12px #FFE066' : 'none' }} />;
        })}
        <div style={{ fontFamily: FONTE, fontWeight: 900, fontSize: caber(texto, 56, 820), color: '#FFF3B0', textShadow: `0 0 14px ${cor}`, whiteSpace: 'nowrap' }}>{texto}</div>
      </div>
    </div>
  );
};

const Cortina: React.FC<{ p: PropsDosFormatos }> = ({ p }) => {
  const f = useCurrentFrame();
  const { fps } = useVideoConfig();
  const d = destaqueDe(p);
  const fotos = fotosDe(p);
  const parte = parteDo(f);
  const k = Math.min(2, Math.max(0, parte - 1));
  const t = parte >= 1 && parte <= 3 ? (f - INICIO[parte]!) / T.cena : 0;
  const cam = parte >= 1 && parte <= 3 ? camera(p, k, t) : { zoom: 1, x: 0, y: 0 };
  const abre = interpolate(f, [26, 52], [0, 1], { ...travar, easing: (x) => x * x * (3 - 2 * x) });
  const sobe = spring({ frame: f - 34, fps, config: { damping: 12, stiffness: 120 } });
  const VELUDO = 'repeating-linear-gradient(90deg, #7A0010 0 26px, #B5001F 26px 52px, #8C0014 52px 70px, #5E000C 70px 90px)';
  const balanco = Math.sin(f / 12) * 6;
  return (
    <AbsoluteFill style={{ background: '#090405', overflow: 'hidden' }}>
      <FundoInfinito semente={sementeDoFundo(p)} desenho="nenhum" particula={parte >= 1 ? 'confete' : 'nenhuma'} cor="#7A0010" destaque={d} intensidade={0.6} />
      {/* Holofote */}
      <AbsoluteFill style={{ background: `conic-gradient(from 168deg at ${50 + Math.sin(f / 35) * 8}% -5%, transparent 0deg, rgba(255,240,200,.28) 6deg, rgba(255,240,200,.28) 18deg, transparent 24deg)`, opacity: abre }} />
      <div style={{ position: 'absolute', left: 240, top: 1180, width: 600, height: 90, borderRadius: '50%', background: 'radial-gradient(ellipse, rgba(255,240,200,.5), transparent 70%)', opacity: abre }} />
      {/* Pedestal + produto */}
      <div style={{ position: 'absolute', left: 290, top: 1150, width: 500, height: 120, borderRadius: '50%', background: 'linear-gradient(180deg, #3A2A20, #120A06)', boxShadow: '0 20px 40px rgba(0,0,0,.7)', opacity: abre }} />
      <div style={{ position: 'absolute', left: 140, top: 330 + (1 - sobe) * 400, width: 800, height: 800, borderRadius: 30, overflow: 'hidden', background: '#fff', boxShadow: `0 0 0 8px ${d}, 0 0 80px rgba(255,240,200,.45)`, transform: `scale(${0.6 + sobe * 0.4})`, opacity: Math.min(1, sobe * 1.5) }}>
        <FotoDoProduto src={fotos[k % fotos.length]!} zoom={cam.zoom} x={cam.x} y={cam.y} foco={focoDa(p, k)} style={{ inset: 0, width: '100%', height: '100%' }} />
      </div>
      {parte >= 1 && parte <= 3 && p.provas[k] ? <Letreiro key={k} texto={p.provas[k]!} cor={d} y={195} atraso={INICIO[parte]! + 2} /> : null}
      {parte >= 4 ? <Letreiro texto="APLAUSOS 👏👏👏" cor={d} y={195} atraso={INICIO[4]!} /> : null}
      {/* As cortinas */}
      <div style={{ position: 'absolute', top: 0, bottom: 0, left: -40 - abre * 470, width: 620, background: VELUDO, boxShadow: 'inset -30px 0 60px rgba(0,0,0,.6)', borderRadius: `0 0 ${abre * 260}px 0`, transform: `skewX(${abre * balanco * 0.4}deg)` }} />
      <div style={{ position: 'absolute', top: 0, bottom: 0, right: -40 - abre * 470, width: 620, background: VELUDO, boxShadow: 'inset 30px 0 60px rgba(0,0,0,.6)', borderRadius: `0 0 0 ${abre * 260}px`, transform: `skewX(${-abre * balanco * 0.4}deg)` }} />
      <div style={{ position: 'absolute', top: 0, left: 0, right: 0, height: 150, background: 'repeating-linear-gradient(90deg, #8C0014 0 60px, #B5001F 60px 120px)', borderBottom: '10px solid #D4A017', boxShadow: '0 12px 30px rgba(0,0,0,.6)', borderRadius: '0 0 50% 50% / 0 0 40px 40px' }} />
      <div style={{ position: 'absolute', top: 40, width: '100%', display: 'flex', justifyContent: 'center' }}><Logo altura={56} /></div>
      {f < 40 ? <Frase linhas={frase(p)} y={720} estilo={p.variacao?.abertura} destaque={d} /> : null}
    </AbsoluteFill>
  );
};

/* ------------------------------------------------------------------ O REEL ----------------------------------------------------------------- */

const COMPONENTES: Record<Formato, React.FC<{ p: PropsDosFormatos }>> = { busca: Busca, conversa: Conversa, caixa: Caixa, mosaico: Mosaico, placar: Placar, raspadinha: Raspadinha, plantao: Plantao, lista: Lista, cortina: Cortina };
const musicaComFade = (frame: number, total: number) => 0.8 * Math.min(1, frame / 15, Math.max(0, (total - frame) / 30));

export const Formatos: React.FC<PropsDosFormatos> = (p) => {
  const total = duracaoDosFormatos(p);
  const Corpo = COMPONENTES[p.formato] ?? Mosaico;
  const claro = p.formato === 'busca';
  return (
    <AbsoluteFill style={{ background: MARCA.fundo }}>
      <Sequence durationInFrames={INICIO[5]!}>
        <Corpo p={p} />
        {/* O número da oferta: do primeiro quadro ao fim (é o que aparece na capa) */}
        {p.codigo ? <div style={{ position: 'absolute', inset: 0, zIndex: 5 }}><SeloDoNumero codigo={p.codigo} topo={1420} escala={0.72} /></div> : null}
        <div style={{ position: 'absolute', left: 0, right: 0, top: 1640, display: 'flex', justifyContent: 'center', zIndex: 5 }}>
          <div style={{ padding: '8px 24px', borderRadius: 26, background: claro ? 'rgba(0,0,0,.7)' : 'rgba(0,0,0,.62)', fontFamily: TEXTO, fontWeight: 700, fontSize: 26, color: 'rgba(255,255,255,.92)', whiteSpace: 'nowrap' }}>Publi · link de afiliado · oferta pode ser alterada ou encerrada</div>
        </div>
      </Sequence>
      {p.ficha ? (
        <Sequence from={INICIO[5]!}><FichaDaOferta estilo={p.variacao?.ficha} ficha={p.ficha} nome={p.nome} imagem={p.imagem} cor={p.cor} destaque={p.variacao?.destaque} codigo={p.codigo} direct={p.direct} /></Sequence>
      ) : p.codigo ? (
        <Sequence from={INICIO[5]!}><FimNaBio codigo={p.codigo} imagem={p.imagem} direct={p.direct} /></Sequence>
      ) : null}
      {p.audio ? <Audio src={staticFile(p.audio)} /> : null}
      {p.musica ? <Audio src={staticFile(p.musica)} volume={(fr) => musicaComFade(fr, total) * 0.7} /> : null}
    </AbsoluteFill>
  );
};
