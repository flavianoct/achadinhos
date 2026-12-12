import React from 'react';
import { AbsoluteFill, Audio, Img, interpolate, Sequence, spring, staticFile, useCurrentFrame, useVideoConfig } from 'remotion';
import { carregarFonte } from './fonte';
import { FONTE, Logo, MARCA } from './marca';
import { FichaDaOferta, QUADROS_DA_FICHA, type Ficha } from './FichaDaOferta';
import { FimNaBio, QUADROS_DO_FIM_NA_BIO } from './FimNaBio';
import { Frase } from './Frase';
import { SeloDoNumero } from './SeloDoNumero';
import type { Variacao } from './Oferta';

carregarFonte();

/**
 * Formatos de Reel de UM produto com roteiro e composição próprios (12/12/2026: "cria mais Reels por dia, varia mais formatos"). Cada um
 * conta a oferta de um jeito diferente, para o Instagram, o Facebook e o YouTube não verem vídeos repetidos:
 *   busca    = tela clara de pesquisa: digita o que procura, aparece o resultado e a câmera passeia pelo produto com marcadores;
 *   conversa = troca de mensagens com uma amiga ("olha o que eu achei"), foto do produto no balão e abrindo em tela cheia;
 *   caixa    = caixa-surpresa que treme, abre com confete e revela o produto; cada prova vira um adesivo colado nele;
 *   mosaico  = 4 recortes do produto em grade; cada cena abre um deles em tela grande;
 *   placar   = os números da oferta contando na tela (nota, vendas, desconto/frete), com o produto em cima.
 * Mesmo tempo do Reel "oferta" sem galeria (gancho 57, 3 cenas de 50, fim 30 quadros), para os efeitos sonoros do robô caírem nos cortes.
 * No fim, a ficha da oferta (ou o "link na bio"). O número da oferta fica na tela do 1º quadro ao fim (capa).
 */
export type Formato = 'busca' | 'conversa' | 'caixa' | 'mosaico' | 'placar';
export const FORMATOS: Formato[] = ['busca', 'conversa', 'caixa', 'mosaico', 'placar'];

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

const REACOES = ['QUE ISSO?? 😍', 'MEU DEUS, EU QUERO 😍', 'AMEI!! 😱', 'PRECISO DISSO 😍', 'NÃO ACREDITO 😱'];
const PEDIDOS = ['onde acha??', 'manda o link!!', 'onde compra? 🙏', 'me passa o link'];

type Mensagem = { de: number; minha: boolean; texto?: string; foto?: boolean; digitando?: number };

const Conversa: React.FC<{ p: PropsDosFormatos }> = ({ p }) => {
  const f = useCurrentFrame();
  const { fps } = useVideoConfig();
  const d = destaqueDe(p);
  const s = semente(p.nome.join(' '));
  const fotos = fotosDe(p);
  const fim = p.codigo ? `Oferta nº ${p.codigo} no link da bio 👇` : 'Tá no link da bio 👇';
  const msgs: Mensagem[] = [
    { de: 6, minha: true, texto: sentenca(frase(p)) },
    { de: 26, minha: true, foto: true },
    { de: 64, minha: false, texto: REACOES[s % REACOES.length], digitando: 50 },
    { de: 84, minha: true, texto: p.provas[0] ?? p.fato },
    { de: 106, minha: true, texto: p.provas[1] ?? 'Chegou rapidinho' },
    { de: 140, minha: false, texto: PEDIDOS[s % PEDIDOS.length], digitando: 124 },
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
      <AbsoluteFill style={{ backgroundImage: `radial-gradient(${d}18 3px, transparent 4px)`, backgroundSize: '46px 46px' }} />
      {/* Cabeçalho */}
      <div style={{ position: 'absolute', top: 0, left: 0, right: 0, height: 250, background: '#1C232B', display: 'flex', alignItems: 'flex-end', padding: '0 40px 28px', gap: 26, boxShadow: '0 6px 20px rgba(0,0,0,.4)', zIndex: 2 }}>
        <div style={{ fontSize: 50, color: '#fff', fontFamily: TEXTO }}>‹</div>
        <div style={{ width: 96, height: 96, borderRadius: 48, background: `linear-gradient(135deg, ${p.cor}, ${d})`, display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: FONTE, fontSize: 48, color: '#fff' }}>A</div>
        <div style={{ fontFamily: TEXTO, color: '#fff' }}>
          <div style={{ fontSize: 42, fontWeight: 700 }}>Amiga 💛</div>
          <div style={{ fontSize: 28, color: digitandoAgora ? d : '#9AA4AF' }}>{digitandoAgora ? 'digitando…' : 'online'}</div>
        </div>
        <div style={{ marginLeft: 'auto', transform: 'scale(.7)', transformOrigin: 'right bottom' }}><Logo altura={52} /></div>
      </div>
      {/* Mensagens */}
      <div style={{ position: 'absolute', top: 290 - rolagemSuave, left: 0, right: 0 }}>
        {msgs.map((m, i) => {
          const visivel = f >= m.de;
          const pop = spring({ frame: f - m.de, fps, config: { damping: 13, stiffness: 220 } });
          const lado: React.CSSProperties = m.minha ? { right: 40, background: '#2B5A3E', borderRadius: '36px 36px 8px 36px' } : { left: 40, background: '#262D35', borderRadius: '36px 36px 36px 8px' };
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
      <AbsoluteFill style={{ backgroundImage: `repeating-conic-gradient(from ${f * 0.8}deg at 50% 40%, ${p.cor}55 0deg 10deg, transparent 10deg 24deg)` }} />
      <AbsoluteFill style={{ background: `radial-gradient(circle at 50% 40%, transparent 0%, ${MARCA.fundo} 75%)` }} />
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
      <AbsoluteFill style={{ background: `linear-gradient(160deg, ${p.cor}66 0%, ${MARCA.fundo} 50%, ${d}33 100%)` }} />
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
      <AbsoluteFill style={{ backgroundImage: `linear-gradient(${d}14 2px, transparent 2px), linear-gradient(90deg, ${d}14 2px, transparent 2px)`, backgroundSize: '72px 72px', backgroundPosition: `0 ${f * 1.5}px` }} />
      <AbsoluteFill style={{ background: `radial-gradient(ellipse 70% 40% at 50% 30%, ${p.cor}55 0%, transparent 70%)` }} />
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

/* ------------------------------------------------------------------ O REEL ----------------------------------------------------------------- */

const COMPONENTES: Record<Formato, React.FC<{ p: PropsDosFormatos }>> = { busca: Busca, conversa: Conversa, caixa: Caixa, mosaico: Mosaico, placar: Placar };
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
