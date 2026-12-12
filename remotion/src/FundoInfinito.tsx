import React from 'react';
import { AbsoluteFill, Img, staticFile, useCurrentFrame } from 'remotion';

/**
 * Fundo gerado por código a partir de uma semente (12/12/2026: "dá pra criar infinitos fundos, diferenciados?"). Cada Reel ganha a sua
 * combinação de camadas, todas sorteadas pela semente:
 *   1. paleta: uma das paletas prontas (natal, noite, neon, menta, pôr do sol, luxo...) ou cores inventadas na hora (matiz + harmonia);
 *   2. base: degradê linear, radial ou cônico, com ângulo e posição sorteados;
 *   3. luz: um ou dois focos de luz que passeiam devagar;
 *   4. desenho: raios girando, listras, bolinhas, grade, ondas, xadrez, losangos, círculos, meio-tom ou nenhum (tamanho, ângulo, velocidade);
 *   5. partículas: neve, confete, brilhos piscando, bolhas subindo, bokeh, estrelinhas, corações ou nenhuma (quantidade, tamanho, vento);
 *   6. vinheta e o escurecido de baixo, para os textos continuarem legíveis.
 * São bilhões de combinações: na prática nenhum vídeo repete o fundo. A mesma semente sempre dá o mesmo fundo (o vídeo é reproduzível).
 */

export type Desenho = 'raios' | 'listras' | 'bolinhas' | 'grade' | 'ondas' | 'xadrez' | 'losangos' | 'circulos' | 'meiotom' | 'nenhum';
export type Particula = 'neve' | 'confete' | 'brilho' | 'bolhas' | 'bokeh' | 'estrelas' | 'coracoes' | 'nenhuma';
export const DESENHOS: Desenho[] = ['raios', 'listras', 'bolinhas', 'grade', 'ondas', 'xadrez', 'losangos', 'circulos', 'meiotom', 'nenhum'];
export const PARTICULAS: Particula[] = ['neve', 'confete', 'brilho', 'bolhas', 'bokeh', 'estrelas', 'coracoes', 'nenhuma'];

/** Paletas prontas: [fundo escuro, cor principal, cor de apoio, luz]. */
const PALETAS: Array<[string, string, string, string]> = [
  ['#3A0508', '#C8102E', '#FF4D4D', '#FFD6A0'], // natal
  ['#050B24', '#1E3A8A', '#38BDF8', '#E0F2FE'], // noite
  ['#12002A', '#7C3AED', '#F72585', '#FDE68A'], // neon
  ['#03201B', '#0F766E', '#5EEAD4', '#ECFEFF'], // menta
  ['#2A0A00', '#EA580C', '#FACC15', '#FFF7D6'], // pôr do sol
  ['#1A1405', '#A16207', '#FDE047', '#FFFBEB'], // luxo dourado
  ['#2B0016', '#DB2777', '#F9A8D4', '#FFE4F1'], // chiclete
  ['#001A1F', '#0891B2', '#22D3EE', '#CFFAFE'], // turquesa
  ['#0B1A05', '#15803D', '#A3E635', '#F7FEE7'], // limão
  ['#1C0B2E', '#6D28D9', '#22D3EE', '#F5F3FF'], // galáxia
  ['#200A0A', '#B91C1C', '#F59E0B', '#FEF3C7'], // brasa
  ['#0A0A0A', '#3F3F46', '#FFD60A', '#FFFFFF'], // preto e amarelo
  ['#071B2B', '#0369A1', '#F97316', '#FFEDD5'], // praia
  ['#1B0A24', '#A21CAF', '#FB7185', '#FFE4E6'], // uva
];

/** Gerador de números da semente (mulberry32): sempre a mesma sequência para a mesma semente. */
function gerador(semente: number) {
  let a = semente >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const hsl = (h: number, s: number, l: number) => `hsl(${Math.round(((h % 360) + 360) % 360)}, ${Math.round(s)}%, ${Math.round(l)}%)`;

export type ReceitaDoFundo = {
  paleta: [string, string, string, string];
  base: 'linear' | 'radial' | 'conico';
  angulo: number;
  centro: [number, number];
  luzes: number;
  desenho: Desenho;
  escala: number;
  velocidade: number;
  opacidadeDoDesenho: number;
  particula: Particula;
  quantidade: number;
  tamanho: number;
  vento: number;
};

/** A receita do fundo a partir da semente. `desenho` e `particula` forçam um tipo (ex.: o formato caixa sempre com raios). */
export function receitaDoFundo(semente: number, opcoes: { desenho?: Desenho; particula?: Particula; cor?: string; destaque?: string } = {}): ReceitaDoFundo {
  const r = gerador(semente);
  const escolher = <T,>(l: readonly T[]) => l[Math.floor(r() * l.length)]!;
  let paleta: [string, string, string, string];
  const tipoDePaleta = r();
  if (tipoDePaleta < 0.45) paleta = escolher(PALETAS);
  else if (tipoDePaleta < 0.6 && opcoes.cor) paleta = ['#0E0E10', opcoes.cor, opcoes.destaque ?? '#FFD60A', '#FFFFFF'];
  else {
    // Cores inventadas: um matiz qualquer e uma harmonia (análoga, complementar ou tríade).
    const h = r() * 360;
    const passo = escolher([30, 180, 120, 150, 60]);
    paleta = [hsl(h, 55 + r() * 25, 6 + r() * 6), hsl(h, 70 + r() * 25, 38 + r() * 14), hsl(h + passo, 80 + r() * 20, 55 + r() * 12), hsl(h + passo / 2, 90, 88)];
  }
  return {
    paleta,
    base: escolher(['linear', 'radial', 'conico'] as const),
    angulo: Math.round(r() * 360),
    centro: [25 + r() * 50, 20 + r() * 35],
    luzes: 1 + Math.floor(r() * 2),
    desenho: opcoes.desenho ?? escolher(DESENHOS),
    escala: 0.6 + r() * 1.2,
    velocidade: (r() < 0.5 ? -1 : 1) * (0.3 + r() * 1.4),
    opacidadeDoDesenho: 0.18 + r() * 0.3,
    particula: opcoes.particula ?? escolher(PARTICULAS),
    quantidade: 40 + Math.floor(r() * 110),
    tamanho: 0.6 + r() * 1.1,
    vento: (r() - 0.5) * 2.4,
  };
}

/** O desenho repetido (a camada 4), em CSS animado pelo quadro. */
function estiloDoDesenho(rc: ReceitaDoFundo, f: number): React.CSSProperties {
  const [, c1, c2] = rc.paleta;
  const s = rc.escala;
  const v = rc.velocidade;
  const a = rc.angulo;
  switch (rc.desenho) {
    case 'raios': return { backgroundImage: `repeating-conic-gradient(from ${a + f * v * 0.6}deg at ${rc.centro[0]}% ${rc.centro[1]}%, ${c2} 0deg ${7 * s}deg, transparent ${7 * s}deg ${18 * s}deg)` };
    case 'listras': return { backgroundImage: `repeating-linear-gradient(${a}deg, ${c2} 0 ${30 * s}px, transparent ${30 * s}px ${80 * s}px)`, backgroundPosition: `${f * v * 2}px 0` };
    case 'bolinhas': return { backgroundImage: `radial-gradient(${c2} ${7 * s}px, transparent ${8 * s}px)`, backgroundSize: `${60 * s}px ${60 * s}px`, backgroundPosition: `${f * v}px ${f * v * 1.4}px` };
    case 'grade': return { backgroundImage: `linear-gradient(${c2} 2px, transparent 2px), linear-gradient(90deg, ${c2} 2px, transparent 2px)`, backgroundSize: `${72 * s}px ${72 * s}px`, backgroundPosition: `0 ${f * v * 1.5}px` };
    case 'ondas': return { backgroundImage: `repeating-radial-gradient(circle at ${50 + Math.sin(f / 50) * 30}% 120%, ${c2} 0 ${10 * s}px, transparent ${10 * s}px ${44 * s}px)` };
    case 'xadrez': return { backgroundImage: `conic-gradient(${c2} 25%, transparent 0 50%, ${c2} 0 75%, transparent 0)`, backgroundSize: `${120 * s}px ${120 * s}px`, backgroundPosition: `${f * v}px ${f * v}px`, transform: `rotate(${a % 45}deg) scale(1.5)` };
    case 'losangos': return { backgroundImage: `linear-gradient(135deg, ${c2} 25%, transparent 25%), linear-gradient(225deg, ${c2} 25%, transparent 25%), linear-gradient(45deg, ${c2} 25%, transparent 25%), linear-gradient(315deg, ${c2} 25%, transparent 25%)`, backgroundSize: `${90 * s}px ${90 * s}px`, backgroundPosition: `${f * v}px 0, ${f * v}px 0, ${f * v}px 0, ${f * v}px 0` };
    case 'circulos': return { backgroundImage: `repeating-radial-gradient(circle at ${rc.centro[0]}% ${rc.centro[1]}%, transparent 0 ${(30 * s + (f * v) % (60 * s) + 60 * s) % (60 * s)}px, ${c2} ${(30 * s + (f * v) % (60 * s) + 60 * s) % (60 * s)}px ${(30 * s + (f * v) % (60 * s) + 60 * s) % (60 * s) + 6}px, transparent ${(30 * s + (f * v) % (60 * s) + 60 * s) % (60 * s) + 6}px ${60 * s}px)` };
    case 'meiotom': return { backgroundImage: `radial-gradient(${c1} ${4 * s}px, transparent ${5 * s}px), radial-gradient(${c2} ${4 * s}px, transparent ${5 * s}px)`, backgroundSize: `${26 * s}px ${26 * s}px`, backgroundPosition: `0 0, ${13 * s}px ${13 * s}px`, maskImage: `linear-gradient(${a}deg, #000, transparent 80%)`, WebkitMaskImage: `linear-gradient(${a}deg, #000, transparent 80%)` };
    default: return {};
  }
}

/** As partículas (a camada 5): cada uma com posição inicial, velocidade, tamanho e balanço sorteados; a posição é função do quadro. */
const Particulas: React.FC<{ rc: ReceitaDoFundo; semente: number }> = ({ rc, semente }) => {
  const f = useCurrentFrame();
  if (rc.particula === 'nenhuma') return null;
  const r = gerador(semente ^ 0x9e3779b9);
  const [, c1, c2, luz] = rc.paleta;
  const total = rc.particula === 'bokeh' ? Math.round(rc.quantidade / 5) : rc.particula === 'confete' ? Math.round(rc.quantidade * 0.7) : rc.quantidade;
  const itens = Array.from({ length: total }, (_, i) => {
    const x0 = r() * 1080;
    const y0 = r() * 1920;
    const vel = 1.2 + r() * 3.2;
    const raio = (3 + r() * 9) * rc.tamanho;
    const fase = r() * Math.PI * 2;
    const giro = r() * 360;
    const cor = [luz, c2, c1, '#FFFFFF'][i % 4]!;
    let x = x0;
    let y = y0;
    let opacidade = 0.85;
    let el: React.ReactNode;
    switch (rc.particula) {
      case 'neve':
        y = (y0 + f * vel) % 1980 - 30;
        x = x0 + Math.sin(f / 22 + fase) * 22 + f * rc.vento;
        opacidade = 0.55 + (raio / 30);
        el = <div style={{ width: raio * 2, height: raio * 2, borderRadius: '50%', background: '#fff', filter: raio > 9 ? 'blur(2px)' : 'none' }} />;
        break;
      case 'confete':
        y = (y0 + f * vel * 1.3) % 1980 - 30;
        x = x0 + Math.sin(f / 15 + fase) * 30;
        el = <div style={{ width: raio * 2.4, height: raio * 1.1, background: cor, transform: `rotate(${giro + f * 8}deg) scaleX(${Math.cos(f / 6 + fase)})` }} />;
        break;
      case 'brilho':
        opacidade = Math.max(0, Math.sin(f / 9 + fase));
        el = <div style={{ width: raio * 3, height: raio * 3, background: `radial-gradient(circle, #fff 0 12%, ${luz}aa 13%, transparent 60%)`, clipPath: 'polygon(50% 0, 58% 42%, 100% 50%, 58% 58%, 50% 100%, 42% 58%, 0 50%, 42% 42%)' }} />;
        break;
      case 'bolhas':
        y = 1950 - ((1920 - y0 + f * vel) % 1990);
        x = x0 + Math.sin(f / 18 + fase) * 26;
        opacidade = 0.6;
        el = <div style={{ width: raio * 3, height: raio * 3, borderRadius: '50%', border: `3px solid ${luz}`, background: `radial-gradient(circle at 30% 30%, #ffffff88, transparent 55%)` }} />;
        break;
      case 'bokeh':
        x = x0 + Math.sin(f / 60 + fase) * 50;
        y = y0 + Math.cos(f / 70 + fase) * 40;
        opacidade = 0.25 + Math.max(0, Math.sin(f / 40 + fase)) * 0.3;
        el = <div style={{ width: raio * 14, height: raio * 14, borderRadius: '50%', background: cor, filter: 'blur(10px)' }} />;
        break;
      case 'estrelas':
        y = (y0 + f * vel * 0.4) % 1980 - 30;
        opacidade = 0.5 + Math.sin(f / 7 + fase) * 0.4;
        el = <div style={{ fontSize: raio * 4, color: cor, lineHeight: 1, transform: `rotate(${giro + f * 2}deg)` }}>★</div>;
        break;
      case 'coracoes':
        y = 1950 - ((1920 - y0 + f * vel * 0.8) % 1990);
        x = x0 + Math.sin(f / 20 + fase) * 30;
        opacidade = 0.7;
        el = <div style={{ fontSize: raio * 4, color: cor, lineHeight: 1 }}>♥</div>;
        break;
    }
    return <div key={i} style={{ position: 'absolute', left: ((x % 1140) + 1140) % 1140 - 30, top: y, opacity: Math.min(1, opacidade) }}>{el}</div>;
  });
  return <AbsoluteFill style={{ pointerEvents: 'none' }}>{itens}</AbsoluteFill>;
};

/**
 * O fundo inteiro. `foto`: com ela, a base é a própria foto bem desfocada (com a paleta por cima); sem ela, o degradê sorteado.
 * `escurecerBaixo`: escurece a parte de baixo, onde ficam o nome e o número da oferta.
 */
export const FundoInfinito: React.FC<{ semente: number; desenho?: Desenho; particula?: Particula; cor?: string; destaque?: string; foto?: string; escurecerBaixo?: boolean; intensidade?: number }> = ({ semente, desenho, particula, cor, destaque, foto, escurecerBaixo = true, intensidade = 1 }) => {
  const f = useCurrentFrame();
  const rc = receitaDoFundo(semente, { desenho, particula, cor, destaque });
  const [escuro, c1, c2, luz] = rc.paleta;
  const base =
    rc.base === 'linear' ? `linear-gradient(${rc.angulo + Math.sin(f / 60) * 12}deg, ${c1} 0%, ${escuro} 55%, ${c2} 130%)`
    : rc.base === 'radial' ? `radial-gradient(ellipse 90% 60% at ${rc.centro[0]}% ${rc.centro[1]}%, ${c1} 0%, ${escuro} 75%)`
    : `conic-gradient(from ${rc.angulo + f * rc.velocidade * 0.3}deg at ${rc.centro[0]}% ${rc.centro[1]}%, ${c1}, ${escuro}, ${c2}, ${escuro}, ${c1})`;
  const luzes = Array.from({ length: rc.luzes }, (_, i) => `radial-gradient(ellipse 55% 30% at ${50 + Math.sin(f / (45 + i * 13) + i * 2) * 28}% ${30 + i * 25 + Math.cos(f / (55 + i * 9)) * 10}%, ${i ? c2 : luz}${i ? '55' : '66'} 0%, transparent 70%)`).join(', ');
  const src = foto ? (/^(https?:|data:)/.test(foto) ? foto : staticFile(foto)) : undefined;
  return (
    <AbsoluteFill style={{ background: escuro, overflow: 'hidden' }}>
      {src ? <Img src={src} style={{ position: 'absolute', inset: -240, width: 'calc(100% + 480px)', height: 'calc(100% + 480px)', objectFit: 'cover', filter: 'blur(70px) saturate(1.5) brightness(0.5)', transform: `scale(${1.25 + Math.sin(f / 90) * 0.04})` }} /> : null}
      <AbsoluteFill style={{ background: base, opacity: (src ? 0.55 : 1) * intensidade }} />
      {rc.desenho !== 'nenhum' ? <AbsoluteFill style={{ ...estiloDoDesenho(rc, f), opacity: rc.opacidadeDoDesenho * intensidade, mixBlendMode: 'screen' }} /> : null}
      <AbsoluteFill style={{ background: luzes, mixBlendMode: 'screen', opacity: intensidade }} />
      <div style={{ position: 'absolute', inset: 0, opacity: intensidade }}><Particulas rc={rc} semente={semente} /></div>
      <AbsoluteFill style={{ background: 'radial-gradient(ellipse 85% 70% at 50% 45%, transparent 55%, rgba(0,0,0,.55) 100%)' }} />
      {escurecerBaixo ? <AbsoluteFill style={{ background: 'linear-gradient(180deg, transparent 0%, transparent 58%, rgba(10,10,12,.75) 78%, rgba(10,10,12,.92) 100%)' }} /> : null}
    </AbsoluteFill>
  );
};
