import React from 'react';
import { AbsoluteFill, Easing, Img, interpolate, Sequence, spring, useCurrentFrame, useVideoConfig } from 'remotion';
import { FONTE, Logo, MARCA } from './marca';
import { Frase } from './Frase';
import { FundoInfinito } from './FundoInfinito';
import { caber, destaqueDe, foto, fotosDe, frase, INICIO, parteDo, sementeDoFundo, travar, type PropsDosFormatos } from './ComumDosFormatos';

/**
 * Segunda leva de formatos (22/12/2026: "já meio que saturou, vamos criar algo novo que segure a atenção"). Os três primeiros deixam uma
 * pergunta aberta que só fecha no fim do vídeo; os outros três apostam em imagem bonita e ritmo próprio:
 *   misterio     = o produto escondido num foco de luz, cada cena dá uma pista e abre mais, e a revelação só vem no fim;
 *   palpite      = "quanto custa?": três preços na tela, cronômetro correndo e a resposta certa acendendo no fim;
 *   quebracabeca = as peças da foto voam e se encaixam em cada batida, até o produto ficar inteiro;
 *   vitrine      = um cubo 3D com as fotos do anúncio, que gira uma face por cena sobre um chão espelhado;
 *   revista      = página de revista clara e elegante, com o produto recortado e o texto grande entrando por máscara;
 *   trailer      = trailer de cinema: tarjas pretas, título com brilho e "em cartaz" no fim.
 * Mesmos tempos dos outros (Formatos.tsx). A área livre vai até y=1400: embaixo ficam o número da oferta e o aviso de publicidade.
 */
export type FormatoNovo = 'misterio' | 'palpite' | 'quebracabeca' | 'vitrine' | 'revista' | 'trailer';
type C = React.FC<{ p: PropsDosFormatos }>;

const suave = { ...travar, easing: Easing.inOut(Easing.cubic) };
const chega = { ...travar, easing: Easing.out(Easing.cubic) };
const provaDe = (p: PropsDosFormatos, k: number) => p.provas[k] ?? [p.fato, 'OLHA ESSE DETALHE', 'VALE O ZOOM'][k] ?? '';
const cenaDe = (f: number) => Math.min(2, Math.max(0, parteDo(f) - 1));

const Topo: React.FC<{ y?: number }> = ({ y = 62 }) => <div style={{ position: 'absolute', top: y, width: '100%', display: 'flex', justifyContent: 'center', zIndex: 4 }}><Logo altura={56} /></div>;

/** Texto que sobe de dentro de uma máscara (entra limpo, sem piscar). */
const Mascara: React.FC<{ texto: string; de: number; tamanho: number; cor: string; style?: React.CSSProperties }> = ({ texto, de, tamanho, cor, style }) => {
  const f = useCurrentFrame();
  const y = interpolate(f, [de, de + 14], [110, 0], chega);
  return <div style={{ overflow: 'hidden', lineHeight: 1.12, ...style }}><div style={{ fontFamily: FONTE, fontWeight: 900, fontSize: tamanho, color: cor, whiteSpace: 'nowrap', transform: `translateY(${y}%)` }}>{texto}</div></div>;
};

/* ---------------------------------------------------------------- MISTÉRIO ---------------------------------------------------------------- */

export const Misterio: C = ({ p }) => {
  const f = useCurrentFrame();
  const { fps } = useVideoConfig();
  const d = destaqueDe(p);
  const parte = parteDo(f);
  const k = cenaDe(f);
  const REVELA = INICIO[4]!;
  // O foco cresce em degraus: cada pista mostra mais um pedaço.
  const passo = (de: number, a: number, b: number) => interpolate(spring({ frame: f - de, fps, config: { damping: 16, stiffness: 120 } }), [0, 1], [a, b]) - a;
  const raio = 185 + passo(INICIO[1]!, 185, 225) + passo(INICIO[2]!, 225, 275) + passo(INICIO[3]!, 275, 330) + passo(REVELA, 330, 1300);
  const zoom = 2.8 + passo(INICIO[1]!, 2.8, 2.4) + passo(INICIO[2]!, 2.4, 2) + passo(INICIO[3]!, 2, 1.6) + passo(REVELA, 1.6, 1);
  const abre = interpolate(f, [REVELA, REVELA + 10], [0, 1], suave);
  const cx = interpolate(abre, [0, 1], [540 + Math.sin(f / 19) * 130, 540]);
  const cy = interpolate(abre, [0, 1], [760 + Math.cos(f / 23) * 90, 760]);
  const imagem = <div style={{ position: 'absolute', left: 90, top: 310, width: 900, height: 900, borderRadius: 40, overflow: 'hidden', background: '#fff' }}><Img src={foto(p.imagem)} style={{ width: '100%', height: '100%', objectFit: 'contain', transform: `scale(${zoom})`, transformOrigin: `${50 + Math.sin(f / 40) * 8}% 48%` }} /></div>;
  const pista = spring({ frame: f - INICIO[parte]! - 2, fps, config: { damping: 11, stiffness: 200 } });
  const pulsa = 1 + Math.sin(f / 5) * 0.03;
  const clarao = interpolate(f, [REVELA, REVELA + 4, REVELA + 16], [0, 0.85, 0], travar);
  return (
    <AbsoluteFill style={{ background: '#07070B', overflow: 'hidden' }}>
      <FundoInfinito semente={sementeDoFundo(p)} desenho="nenhum" particula="brilho" cor={p.cor} destaque={d} intensidade={0.5 + abre * 0.5} />
      <AbsoluteFill style={{ background: `rgba(5,5,10,${0.72 * (1 - abre)})` }} />
      {/* O contorno do que está escondido */}
      <div style={{ position: 'absolute', left: 90, top: 310, width: 900, height: 900, borderRadius: 40, border: `5px dashed ${d}66`, opacity: 1 - abre }} />
      <AbsoluteFill style={{ clipPath: `circle(${raio}px at ${cx}px ${cy}px)` }}>{imagem}</AbsoluteFill>
      <div style={{ position: 'absolute', left: cx - raio, top: cy - raio, width: raio * 2, height: raio * 2, borderRadius: '50%', border: `10px solid ${d}`, boxShadow: `0 0 70px ${d}99, inset 0 0 60px rgba(0,0,0,.45)`, opacity: 1 - abre }} />
      <Topo />
      {parte === 0 ? (
        <div style={{ position: 'absolute', top: 160, width: '100%', textAlign: 'center', fontFamily: FONTE, fontWeight: 900, color: '#fff', transform: `scale(${pulsa})`, textShadow: '0 8px 30px #000' }}>
          <div style={{ fontSize: 92, lineHeight: 1.05 }}>O QUE É <span style={{ color: d }}>ISSO?</span></div>
          <div style={{ fontSize: 38, marginTop: 8 }}>3 PISTAS E EU MOSTRO</div>
        </div>
      ) : null}
      {parte >= 1 && parte <= 3 ? (
        <div style={{ position: 'absolute', top: 1175, width: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center', transform: `translateY(${(1 - pista) * 90}px)`, opacity: pista }}>
          <div style={{ padding: '6px 30px', background: d, color: MARCA.fundo, borderRadius: '18px 18px 0 0', fontFamily: FONTE, fontSize: 38 }}>PISTA {k + 1} DE 3</div>
          <div style={{ padding: '20px 46px', background: '#fff', color: MARCA.fundo, borderRadius: 24, fontFamily: FONTE, fontSize: caber(provaDe(p, k), 62, 860), whiteSpace: 'nowrap', boxShadow: '0 20px 50px rgba(0,0,0,.6)' }}>{provaDe(p, k)}</div>
        </div>
      ) : null}
      {parte >= 1 && parte <= 3 ? <div style={{ position: 'absolute', top: 170, width: '100%', display: 'flex', justifyContent: 'center', gap: 18 }}>{[0, 1, 2].map((i) => <div key={i} style={{ width: 150, height: 16, borderRadius: 8, background: '#ffffff2a', overflow: 'hidden' }}><div style={{ width: `${interpolate(f, [INICIO[i + 1]!, INICIO[i + 2]!], [0, 100], travar)}%`, height: '100%', background: d }} /></div>)}</div> : null}
      {parte >= 4 ? <div style={{ position: 'absolute', top: 175, width: '100%', textAlign: 'center', fontFamily: FONTE, fontSize: 84, color: d }}>ERA ISSO!</div> : null}
      {parte >= 4 ? <div style={{ position: 'absolute', top: 1232, left: 0, right: 0, display: 'flex', flexDirection: 'column', alignItems: 'center' }}>{p.nome.slice(0, 2).map((l, i) => <Mascara key={i} texto={l} de={REVELA + 3 + i * 3} tamanho={caber(l, 68, 940)} cor={i ? d : '#fff'} />)}</div> : null}
      <AbsoluteFill style={{ background: '#fff', opacity: clarao }} />
    </AbsoluteFill>
  );
};

/* ----------------------------------------------------------------- PALPITE ---------------------------------------------------------------- */

const emReais = (n: number) => `R$ ${n.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
/** O preço da ficha ("R$ 1.234,56" ou "1.234,56") em número. */
export const precoEmNumero = (s?: string) => {
  const m = s?.replace(/[^0-9.,]/g, '').replace(/\./g, '').replace(',', '.');
  return m && Number(m) > 0 ? Number(m) : undefined;
};
/** Os três preços do palpite, do menor para o maior, com o certo numa posição sorteada pela semente. */
export function opcoesDoPalpite(certo: number, semente: number): { precos: number[]; certa: number } {
  const certa = semente % 3;
  const centavos = Math.round((certo % 1) * 100) / 100;
  const passo = [0.34, 0.42, 0.5][(semente >>> 4) % 3]!;
  const precos = [0, 1, 2].map((i) => (i === certa ? certo : Math.max(1, Math.round(certo * (1 + (i - certa) * passo * (i < certa ? 0.62 : 1)))) + centavos));
  return new Set(precos.map((n) => n.toFixed(2))).size === 3 && precos[0]! < precos[1]! && precos[1]! < precos[2]! ? { precos, certa } : { precos: [0, 1, 2].map((i) => certo + (i - certa) * Math.max(1, certo * 0.2)), certa };
}

export const Palpite: C = ({ p }) => {
  const f = useCurrentFrame();
  const { fps } = useVideoConfig();
  const d = destaqueDe(p);
  const s = sementeDoFundo(p);
  const { precos, certa } = opcoesDoPalpite(precoEmNumero(p.ficha?.preco) ?? 1, s);
  const RESPOSTA = INICIO[4]!;
  const revelou = f >= RESPOSTA;
  const entra = spring({ frame: f + 6, fps, config: { damping: 13, stiffness: 130 } });
  const tempo = interpolate(f, [INICIO[1]!, RESPOSTA], [1, 0], travar);
  const segundos = Math.max(0, Math.ceil((RESPOSTA - f) / 30));
  const aflito = !revelou && segundos <= 2 ? Math.sin(f * 1.7) * 5 : 0;
  const fotos = fotosDe(p);
  const k = cenaDe(f);
  return (
    <AbsoluteFill style={{ background: MARCA.fundo, overflow: 'hidden' }}>
      <FundoInfinito semente={s} desenho="raios" cor={p.cor} destaque={d} />
      <Topo />
      <div style={{ position: 'absolute', top: 150, width: '100%', textAlign: 'center', fontFamily: FONTE, fontWeight: 900, color: '#fff', textShadow: '0 8px 26px rgba(0,0,0,.7)', lineHeight: 1.05 }}>
        <div style={{ fontSize: 84 }}>{revelou ? 'ACERTOU?' : 'QUANTO CUSTA?'}</div>
        <div style={{ fontSize: 38, color: d, marginTop: 6 }}>{revelou ? 'CONTA NOS COMENTÁRIOS' : 'ESCOLHE ANTES DO TEMPO ACABAR'}</div>
      </div>
      <div style={{ position: 'absolute', left: 240, top: 320, width: 600, height: 600, borderRadius: 44, background: '#fff', overflow: 'hidden', border: '10px solid #fff', boxShadow: '0 30px 80px rgba(0,0,0,.55)', transform: `scale(${0.75 + entra * 0.25}) rotate(${Math.sin(f / 28) * 1.6 + aflito * 0.25}deg)` }}>
        <Img src={foto(fotos[k % fotos.length]!)} style={{ width: '100%', height: '100%', objectFit: 'contain', transform: `scale(${1 + (f % 60) * 0.0012})` }} />
      </div>
      {/* O cronômetro */}
      <div style={{ position: 'absolute', left: 790, top: 770, width: 180, height: 180, transform: `translateX(${aflito}px) scale(${revelou ? interpolate(f, [RESPOSTA, RESPOSTA + 8], [1, 0], travar) : 1})` }}>
        <svg width="180" height="180" viewBox="0 0 180 180"><circle cx="90" cy="90" r="78" fill={MARCA.fundo} stroke="#ffffff33" strokeWidth="16" /><circle cx="90" cy="90" r="78" fill="none" stroke={segundos <= 2 ? '#FF3B30' : d} strokeWidth="16" strokeLinecap="round" strokeDasharray={490} strokeDashoffset={490 * (1 - tempo)} transform="rotate(-90 90 90)" /></svg>
        <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: FONTE, fontSize: 82, color: '#fff' }}>{f < INICIO[1]! ? 5 : segundos}</div>
      </div>
      {/* As opções entram já no gancho: dá para escolher desde o começo */}
      {precos.map((preco, i) => {
        const vem = spring({ frame: f + 10 - i * 7, fps, config: { damping: 13, stiffness: 170 } });
        const certo = revelou && i === certa;
        const errado = revelou && i !== certa;
        const vez = !revelou && Math.floor(f / 7) % 3 === i;
        return (
          <div key={i} style={{ position: 'absolute', left: 130, width: 820, top: 975 + i * 142, height: 124, borderRadius: 34, display: 'flex', alignItems: 'center', gap: 34, padding: '0 34px', boxSizing: 'border-box', background: certo ? '#1DB954' : '#fff', border: `8px solid ${certo ? '#fff' : vez ? d : '#fff'}`, boxShadow: certo ? '0 0 70px #1DB954' : '0 14px 34px rgba(0,0,0,.4)', opacity: errado ? 0.32 : vem, transform: `translateX(${(1 - vem) * (i % 2 ? 900 : -900)}px) scale(${certo ? 1 + 0.07 * spring({ frame: f - RESPOSTA, fps, config: { damping: 7, stiffness: 200 } }) : 1})` }}>
            <div style={{ width: 82, height: 82, borderRadius: 24, background: certo ? '#fff' : MARCA.fundo, color: certo ? '#1DB954' : '#fff', fontFamily: FONTE, fontSize: 50, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>{certo ? '✓' : 'ABC'[i]}</div>
            <div style={{ fontFamily: FONTE, fontSize: 70, color: certo ? '#fff' : MARCA.fundo, whiteSpace: 'nowrap' }}>{emReais(preco)}</div>
          </div>
        );
      })}
    </AbsoluteFill>
  );
};

/* ------------------------------------------------------------- QUEBRA-CABEÇA -------------------------------------------------------------- */

export const QuebraCabeca: C = ({ p }) => {
  const f = useCurrentFrame();
  const { fps } = useVideoConfig();
  const d = destaqueDe(p);
  const s = sementeDoFundo(p);
  const L = 300;
  // A ordem das peças muda por produto; o miolo (4), que entrega o produto, é sempre a última.
  const ordem = [0, 1, 2, 3, 5, 6, 7, 8].map((n) => ({ n, v: Math.imul(s ^ (n * 7919), 2654435761) >>> 0 })).sort((a, b) => a.v - b.v).map((x) => x.n).concat(4);
  const quando = [-14, 18, INICIO[1]! + 2, INICIO[1]! + 24, INICIO[2]! + 2, INICIO[2]! + 24, INICIO[3]! + 2, INICIO[3]! + 24, INICIO[4]!];
  const parte = parteDo(f);
  const k = cenaDe(f);
  const pronto = spring({ frame: f - INICIO[4]! - 6, fps, config: { damping: 12, stiffness: 150 } });
  const brilho = interpolate(f, [INICIO[4]! + 8, INICIO[4]! + 26], [-60, 160], travar);
  const chip = spring({ frame: f - INICIO[parte]! - 3, fps, config: { damping: 11, stiffness: 210 } });
  const postas = quando.filter((q) => f >= q + 8).length;
  return (
    <AbsoluteFill style={{ background: MARCA.fundo, overflow: 'hidden' }}>
      <FundoInfinito semente={s} cor={p.cor} destaque={d} intensidade={0.8} />
      <Topo />
      <div style={{ position: 'absolute', top: 150, width: '100%', textAlign: 'center', fontFamily: FONTE, fontWeight: 900, color: '#fff', textShadow: '0 8px 26px rgba(0,0,0,.7)' }}>
        {parte >= 4 ? <div style={{ fontSize: caber(p.nome.join(' '), 66, 980) }}>{p.nome.join(' ')}</div> : <div style={{ fontSize: 68 }}>JÁ ADIVINHOU O QUE É?</div>}
        <div style={{ fontSize: 36, color: d, marginTop: 6 }}>{parte >= 4 ? 'ERA ISSO!' : `${postas} DE 9 PEÇAS`}</div>
      </div>
      <div style={{ position: 'absolute', left: 90, top: 330, width: 900, height: 900, transform: `scale(${1 + 0.03 * pronto})` }}>
        {Array.from({ length: 9 }, (_, n) => <div key={n} style={{ position: 'absolute', left: (n % 3) * L + 6, top: Math.floor(n / 3) * L + 6, width: L - 12, height: L - 12, borderRadius: 26, border: '4px dashed #ffffff55', background: 'rgba(0,0,0,.35)', boxSizing: 'border-box', display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: FONTE, fontSize: 110, color: '#ffffff33' }}>?</div>)}
        {ordem.map((n, i) => {
          const v = spring({ frame: f - quando[i]!, fps, config: { damping: 14, stiffness: 130 } });
          if (f < quando[i]!) return null;
          const lado = (Math.imul(s, i + 3) >>> 5) % 4;
          const longe = [[-1100, -200], [1100, 200], [200, -1300], [-200, 1300]][lado]!;
          const cola = Math.min(1, pronto);
          const folga = 6 * (1 - cola);
          return (
            <div key={n} style={{ position: 'absolute', left: (n % 3) * L + folga, top: Math.floor(n / 3) * L + folga, width: L - folga * 2 + cola, height: L - folga * 2 + cola, borderRadius: 26 * (1 - cola), overflow: 'hidden', background: '#fff', boxShadow: v < 0.98 ? '0 40px 80px rgba(0,0,0,.6)' : 'none', transform: `translate(${(1 - v) * longe[0]!}px, ${(1 - v) * longe[1]!}px) rotate(${(1 - v) * (lado % 2 ? 200 : -200)}deg) scale(${1 + (1 - Math.min(1, v)) * 0.5})`, zIndex: v < 0.98 ? 3 : 1 }}>
              <Img src={foto(p.imagem)} style={{ position: 'absolute', left: -(n % 3) * L - folga, top: -Math.floor(n / 3) * L - folga, width: 900, height: 900, objectFit: 'contain' }} />
            </div>
          );
        })}
        {f >= INICIO[4]! + 12 ? <Img src={foto(p.imagem)} style={{ position: 'absolute', inset: 0, width: 900, height: 900, objectFit: 'contain', background: '#fff', zIndex: 3 }} /> : null}
        <div style={{ position: 'absolute', inset: 0, zIndex: 4, overflow: 'hidden', boxShadow: pronto > 0 ? `0 0 0 ${10 * pronto}px ${d}, 0 0 ${90 * pronto}px ${d}` : 'none' }}><div style={{ position: 'absolute', top: -100, bottom: -100, left: `${brilho}%`, width: 170, transform: 'rotate(18deg)', background: 'linear-gradient(90deg, transparent, rgba(255,255,255,.85), transparent)' }} /></div>
      </div>
      {parte >= 1 && parte <= 3 ? <div style={{ position: 'absolute', top: 1265, width: '100%', display: 'flex', justifyContent: 'center', opacity: chip, transform: `scale(${0.7 + chip * 0.3})` }}><div style={{ padding: '14px 40px', borderRadius: 50, background: d, color: MARCA.fundo, fontFamily: FONTE, fontSize: caber(provaDe(p, k), 54, 880), whiteSpace: 'nowrap', boxShadow: '0 14px 34px rgba(0,0,0,.5)' }}>{provaDe(p, k)}</div></div> : null}
    </AbsoluteFill>
  );
};

/* ----------------------------------------------------------------- VITRINE ---------------------------------------------------------------- */

export const Vitrine: C = ({ p }) => {
  const f = useCurrentFrame();
  const { fps } = useVideoConfig();
  const d = destaqueDe(p);
  const fotos = fotosDe(p);
  const parte = parteDo(f);
  const k = cenaDe(f);
  const L = 640;
  const giro = (de: number) => spring({ frame: f - de, fps, config: { damping: 15, stiffness: 75, mass: 1.1 } });
  // Uma face por cena; no fim, uma volta inteira para fechar na foto principal.
  const angulo = -90 * (giro(INICIO[1]!) + giro(INICIO[2]!) + giro(INICIO[3]!)) - 90 * giro(INICIO[4]!) + Math.sin(f / 24 + 0.9) * 24;
  const nasce = spring({ frame: f + 10, fps, config: { damping: 14, stiffness: 90 } });
  const flutua = Math.sin(f / 18) * 14;
  const face = (i: number, espelho = false) => (
    <div key={`${i}${espelho}`} style={{ position: 'absolute', inset: 0, transform: `rotateY(${i * 90}deg) translateZ(${L / 2}px)`, backfaceVisibility: 'hidden', background: '#fff', borderRadius: 26, overflow: 'hidden', border: `8px solid ${i % 2 ? d : '#fff'}`, boxSizing: 'border-box' }}>
      <Img src={foto(fotos[i % fotos.length]!)} style={{ width: '100%', height: '100%', objectFit: 'contain' }} />
      {/* A luz da vitrine passa pela face conforme ela gira */}
      <div style={{ position: 'absolute', inset: 0, background: `linear-gradient(${115 + angulo / 3}deg, rgba(255,255,255,.5) 0%, rgba(255,255,255,0) 32%, rgba(0,0,0,.22) 100%)` }} />
    </div>
  );
  const cubo = (espelho: boolean) => <div style={{ position: 'absolute', left: (1080 - L) / 2, top: 430, width: L, height: L, transformStyle: 'preserve-3d', transform: `translateY(${flutua}px) rotateX(-9deg) rotateY(${angulo + (1 - nasce) * 120}deg) scale3d(${0.6 + nasce * 0.4},${0.6 + nasce * 0.4},${0.6 + nasce * 0.4})` }}>{[0, 1, 2, 3].map((i) => face(i, espelho))}</div>;
  const t = spring({ frame: f - INICIO[parte]! - 4, fps, config: { damping: 14, stiffness: 160 } });
  return (
    <AbsoluteFill style={{ background: '#0A0A10', overflow: 'hidden' }}>
      <FundoInfinito semente={sementeDoFundo(p)} desenho="nenhum" particula="bokeh" cor={p.cor} destaque={d} />
      <AbsoluteFill style={{ background: `radial-gradient(ellipse 70% 38% at 50% 38%, ${d}44, transparent 70%)` }} />
      {/* O chão espelhado */}
      <div style={{ position: 'absolute', left: 0, right: 0, top: 1130, bottom: 0, background: 'linear-gradient(180deg, rgba(0,0,0,.35), rgba(0,0,0,.92) 45%)', borderTop: `3px solid ${d}66` }} />
      <div style={{ position: 'absolute', left: 0, right: 0, top: 1130, height: 300, overflow: 'hidden', opacity: 0.28, WebkitMaskImage: 'linear-gradient(180deg, #000, transparent 85%)', maskImage: 'linear-gradient(180deg, #000, transparent 85%)' }}><div style={{ position: 'absolute', left: 0, top: -1060, width: 1080, height: 1500, perspective: 1900, perspectiveOrigin: '50% 40%', transform: 'scaleY(-1)', transformOrigin: '50% 1080px', filter: 'blur(5px)' }}>{cubo(true)}</div></div>
      <div style={{ position: 'absolute', left: 260, top: 1090, width: 560, height: 70, borderRadius: '50%', background: 'radial-gradient(ellipse, rgba(0,0,0,.75), transparent 70%)' }} />
      <div style={{ position: 'absolute', inset: 0, perspective: 1900, perspectiveOrigin: '50% 40%' }}>{cubo(false)}</div>
      <Topo />
      {parte === 0 ? <Sequence from={-16}><Frase linhas={frase(p)} y={165} estilo={p.variacao?.abertura} destaque={d} /></Sequence> : (
        <div key={parte} style={{ position: 'absolute', top: 175, left: 0, right: 0, display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
          {parte <= 3 ? <div style={{ fontFamily: FONTE, fontSize: caber(provaDe(p, k), 76, 940), color: '#fff', whiteSpace: 'nowrap', opacity: t, transform: `translateY(${(1 - t) * 50}px)`, textShadow: '0 8px 30px rgba(0,0,0,.8)' }}>{provaDe(p, k)}</div> : p.nome.slice(0, 2).map((l, i) => <Mascara key={i} texto={l} de={INICIO[4]! + i * 3} tamanho={caber(l, 70, 940)} cor={i ? d : '#fff'} />)}
          {parte <= 3 ? <div style={{ width: 260 * t, height: 10, borderRadius: 5, background: d, marginTop: 18 }} /> : null}
        </div>
      )}
      <div style={{ position: 'absolute', top: 1290, width: '100%', display: 'flex', justifyContent: 'center', gap: 16 }}>{[0, 1, 2, 3].map((i) => <div key={i} style={{ width: i === Math.min(3, parte) ? 60 : 18, height: 18, borderRadius: 9, background: i === Math.min(3, parte) ? d : '#ffffff55' }} />)}</div>
    </AbsoluteFill>
  );
};

/* ----------------------------------------------------------------- REVISTA ---------------------------------------------------------------- */

const PAPEIS: string[][] = [['#F6EFE4', '#F3D9C9', '#DDE6D5', '#F2E3B3'], ['#EEF1F6', '#CFE0F2', '#F4D6DC', '#E3DCF3'], ['#F7F3EC', '#E8D3B9', '#D3DED9', '#F1CFC0'], ['#F4F4EF', '#D9E8C9', '#FBE2A8', '#CFE3E6']];

export const Revista: C = ({ p }) => {
  const f = useCurrentFrame();
  const s = sementeDoFundo(p);
  const papel = PAPEIS[s % PAPEIS.length]!;
  const fotos = fotosDe(p);
  const parte = Math.min(4, parteDo(f));
  const TINTA = '#17161A';
  const nome = p.nome.slice(0, 2);
  const pagina = (n: number) => {
    const de = INICIO[n]!;
    const k = n - 1;
    const t = Math.max(0, f - de);
    const esquerda = n % 2 === 1;
    const src = fotos[(n === 4 ? 0 : Math.max(0, k)) % fotos.length]!;
    const lento = 1 + t * 0.0016;
    return (
      <AbsoluteFill style={{ background: papel[n % 4], overflow: 'hidden' }}>
        {/* O bloco de cor atrás do produto */}
        <div style={{ position: 'absolute', left: esquerda ? 0 : 'auto', right: esquerda ? 'auto' : 0, top: 330, width: n === 0 || n === 4 ? 1080 : 880, height: 880, background: '#fff', boxShadow: `${esquerda ? 26 : -26}px 26px 0 ${papel[(n + 1) % 4]}`, transform: `scaleX(${n === 0 ? 1 : interpolate(t, [2, 18], [0, 1], chega)})`, transformOrigin: esquerda ? 'left' : 'right' }} />
        <div style={{ position: 'absolute', left: n === 0 || n === 4 ? 115 : esquerda ? 15 : 215, top: 345, width: 850, height: 850, transform: `scale(${lento}) translateY(${interpolate(t, [0, 20], [70, 0], chega)}px)`, opacity: n === 0 ? 1 : interpolate(t, [0, 9], [0, 1], travar), mixBlendMode: 'multiply' }}><Img src={foto(src)} style={{ width: '100%', height: '100%', objectFit: 'contain' }} /></div>
        {n >= 1 && n <= 3 ? (
          <>
            <div style={{ position: 'absolute', top: 130, [esquerda ? 'right' : 'left']: 60, fontFamily: 'Georgia, "Times New Roman", serif', fontStyle: 'italic', fontSize: 180, lineHeight: 1, color: TINTA, opacity: interpolate(t, [4, 16], [0, 0.9], travar), transform: `translateY(${interpolate(t, [4, 20], [40, 0], chega)}px)` }}>{n}<span style={{ fontSize: 60 }}>/3</span></div>
            <div style={{ position: 'absolute', top: 1235, left: 60, right: 60, display: 'flex', justifyContent: esquerda ? 'flex-start' : 'flex-end' }}><Mascara texto={provaDe(p, k)} de={de + 7} tamanho={caber(provaDe(p, k), 84, 940)} cor={TINTA} /></div>
            <div style={{ position: 'absolute', top: 1222, left: 60, right: 60, height: 5, background: TINTA, transform: `scaleX(${interpolate(t, [5, 24], [0, 1], chega)})`, transformOrigin: esquerda ? 'left' : 'right' }} />
          </>
        ) : null}
        {n === 0 ? <div style={{ position: 'absolute', top: 150, left: 50, right: 50, display: 'flex', flexDirection: 'column', alignItems: 'center' }}>{frase(p).slice(0, 2).map((l, i) => <Mascara key={i} texto={l} de={-20 + i * 2} tamanho={caber(l, 80, 960)} cor={i ? MARCA.vermelho : TINTA} />)}</div> : null}
        {n === 4 ? <div style={{ position: 'absolute', top: 150, left: 50, right: 50, display: 'flex', flexDirection: 'column', alignItems: 'center' }}>{nome.map((l, i) => <Mascara key={i} texto={l} de={de + 4 + i * 4} tamanho={caber(l, 80, 960)} cor={i ? MARCA.vermelho : TINTA} />)}</div> : null}
      </AbsoluteFill>
    );
  };
  // A página nova desliza por cima da anterior, que recua um pouco (como virar a folha).
  const vira = interpolate(f, [INICIO[parte]!, INICIO[parte]! + 13], [100, 0], suave);
  const horizontal = parte % 2 === 1;
  return (
    <AbsoluteFill style={{ background: papel[0], overflow: 'hidden' }}>
      {parte > 0 && vira > 0 ? <AbsoluteFill style={{ transform: horizontal ? `translateX(${(100 - vira) * -0.25}%)` : `translateY(${(100 - vira) * -0.18}%)` }}>{pagina(parte - 1)}</AbsoluteFill> : null}
      <AbsoluteFill style={parte > 0 ? { transform: horizontal ? `translateX(${vira}%)` : `translateY(${vira}%)`, boxShadow: '0 0 80px rgba(0,0,0,.35)' } : undefined}>{pagina(parte)}</AbsoluteFill>
      <div style={{ position: 'absolute', top: 56, width: '100%', display: 'flex', justifyContent: 'center' }}><div style={{ padding: '6px 24px', borderRadius: 40, background: TINTA }}><Logo altura={46} /></div></div>
    </AbsoluteFill>
  );
};

/* ----------------------------------------------------------------- TRAILER ---------------------------------------------------------------- */

const ENTRADAS = [['VOCÊ ACHAVA', 'QUE JÁ TINHA VISTO TUDO'], ['ELE CHEGOU', 'PRA ROUBAR A CENA'], ['PREPARE', 'O CARRINHO'], ['UM ACHADO', 'VAI MUDAR O SEU DIA']];

export const Trailer: C = ({ p }) => {
  const f = useCurrentFrame();
  const { fps } = useVideoConfig();
  const d = destaqueDe(p);
  const s = sementeDoFundo(p);
  const fotos = fotosDe(p);
  const parte = Math.min(4, parteDo(f));
  const k = cenaDe(f);
  const t = f - INICIO[parte]!;
  const entrada = ENTRADAS[s % ENTRADAS.length]!;
  const meio = 29;
  // Cada corte abre do preto, com um tranco de câmera.
  const escuro = parte === 0 ? 0 : interpolate(t, [0, 6], [1, 0], travar);
  const tranco = t < 8 && parte > 0 ? Math.sin(t * 2.4) * (8 - t) * 2.2 : 0;
  const zoom = parte >= 1 && parte <= 3 ? interpolate(t, [0, 50], k % 2 ? [1.3, 1.02] : [1, 1.28]) : 1.05 + t * 0.002;
  const espaco = (de: number) => interpolate(f, [de, de + 28], [0.02, 0.14], chega);
  const some = (de: number, ate: number) => interpolate(f, [de, de + 7, ate - 6, ate], [0, 1, 1, 0], travar);
  const titulo = spring({ frame: f - INICIO[4]! - 2, fps, config: { damping: 18, stiffness: 90 } });
  const OURO = 'linear-gradient(180deg, #FFF6D6 0%, #FFD65A 48%, #E0A21F 62%, #FFE9A3 100%)';
  const linhaDeCinema = (texto: string, de: number, ate: number, y: number, tam: number, cor = '#fff') => <div style={{ position: 'absolute', top: y, width: '100%', textAlign: 'center', fontFamily: FONTE, fontSize: caber(texto, tam, 800), letterSpacing: `${espaco(de)}em`, color: cor, opacity: de < 0 ? interpolate(f, [ate - 6, ate], [1, 0], travar) : some(de, ate), whiteSpace: 'nowrap', textShadow: '0 0 40px rgba(255,255,255,.35)' }}>{texto}</div>;
  return (
    <AbsoluteFill style={{ background: '#000', overflow: 'hidden' }}>
      <AbsoluteFill style={{ transform: `translate(${tranco}px, ${-tranco * 0.6}px)` }}>
        <Img src={foto(fotos[(parte >= 1 && parte <= 3 ? k : 0) % fotos.length]!)} style={{ position: 'absolute', left: -200, top: 100, width: 1480, height: 1480, objectFit: 'cover', filter: `blur(46px) saturate(1.5) brightness(${parte === 0 ? 0.2 : 0.3})` }} />
        <AbsoluteFill style={{ background: `linear-gradient(200deg, ${p.cor}66, transparent 45%, #001a33aa)` }} />
        {parte >= 1 ? (
          <div style={{ position: 'absolute', left: 110, top: 330, width: 860, height: 860, overflow: 'hidden', borderRadius: 12, background: '#fff', boxShadow: `0 0 120px ${d}55, 0 40px 90px #000`, transform: `scale(${parte === 4 ? 0.86 : 1})` }}>
            <Img src={foto(fotos[(parte <= 3 ? k : 0) % fotos.length]!)} style={{ width: '100%', height: '100%', objectFit: 'contain', transform: `scale(${zoom})`, transformOrigin: `50% ${p.variacao?.focos?.[k] ?? ['30%', '50%', '70%'][k]}` }} />
            <div style={{ position: 'absolute', inset: 0, boxShadow: 'inset 0 0 160px rgba(0,0,0,.45)' }} />
          </div>
        ) : (
          // No gancho o produto já aparece, em contraluz: a capa nunca é uma tela vazia.
          <div style={{ position: 'absolute', left: 190, top: 640, width: 700, height: 700, borderRadius: 16, overflow: 'hidden', background: '#fff', filter: `brightness(${interpolate(f, [0, 57], [0.42, 0.8], travar)}) contrast(1.15)`, transform: `scale(${1 + f * 0.003})`, boxShadow: `0 0 140px ${d}66` }}><Img src={foto(p.imagem)} style={{ width: '100%', height: '100%', objectFit: 'contain' }} /></div>
        )}
      </AbsoluteFill>
      {/* Reflexo de lente cruzando a tela */}
      <div style={{ position: 'absolute', top: parte === 4 ? 1195 : 420 + k * 180, left: interpolate(t, [0, 50], [-900, 700]), width: 1300, height: 8, background: `linear-gradient(90deg, transparent, ${d}, #fff, ${d}, transparent)`, filter: 'blur(3px)', opacity: 0.85 }} />
      {/* Poeira de projetor */}
      {Array.from({ length: 26 }, (_, i) => <div key={i} style={{ position: 'absolute', left: ((i * 397 + s) % 1080) + Math.sin((f + i * 20) / 30) * 26, top: ((i * 613 + s + f * (1 + (i % 3))) % 1500), width: 4 + (i % 3) * 3, height: 4 + (i % 3) * 3, borderRadius: 9, background: '#fff', opacity: 0.18 + (i % 4) * 0.08 }} />)}
      <AbsoluteFill style={{ background: '#000', opacity: escuro }} />
      {/* As tarjas do cinema */}
      <div style={{ position: 'absolute', top: 0, left: 0, right: 0, height: 150, background: '#000' }} />
      <div style={{ position: 'absolute', top: 1390, left: 0, right: 0, bottom: 0, background: '#000' }} />
      <Topo y={56} />
      {parte === 0 ? <>{linhaDeCinema(entrada[0]!, -1, meio, 330, 96)}{linhaDeCinema(entrada[1]!, -1, meio, 450, 64, d)}{linhaDeCinema(frase(p)[0]!, meio, INICIO[1]!, 330, 96)}{frase(p)[1] ? linhaDeCinema(frase(p)[1]!, meio + 3, INICIO[1]!, 450, 84, d) : null}</> : null}
      {parte >= 1 && parte <= 3 ? <div key={parte} style={{ position: 'absolute', top: 1225, width: '100%', textAlign: 'center', fontFamily: FONTE, fontSize: caber(provaDe(p, k), 78, 860), letterSpacing: `${interpolate(t, [2, 40], [0, 0.05], chega)}em`, color: '#fff', whiteSpace: 'nowrap', opacity: interpolate(t, [3, 10], [0, 1], travar), textShadow: '0 6px 30px #000' }}>{provaDe(p, k)}</div> : null}
      {parte === 4 ? (
        <div style={{ position: 'absolute', top: 175, width: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center', transform: `scale(${1.25 - titulo * 0.25})`, opacity: titulo }}>
          {p.nome.slice(0, 2).map((l, i) => <div key={i} style={{ fontFamily: FONTE, fontSize: caber(l, 88, 940), lineHeight: 1.12, whiteSpace: 'nowrap', backgroundImage: OURO, WebkitBackgroundClip: 'text', backgroundClip: 'text', color: 'transparent', filter: 'drop-shadow(0 4px 18px rgba(245,197,66,.55))' }}>{l}</div>)}
        </div>
      ) : null}
      {parte === 4 ? <div style={{ position: 'absolute', top: 1235, width: '100%', textAlign: 'center', fontFamily: FONTE, fontSize: 52, letterSpacing: '.18em', color: '#fff', opacity: titulo }}>EM CARTAZ{p.ficha?.loja ? ` NA ${p.ficha.loja.toUpperCase()}` : ''}</div> : null}
    </AbsoluteFill>
  );
};
