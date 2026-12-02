import React from 'react';
import { AbsoluteFill, Audio, Img, interpolate, Sequence, spring, staticFile, useCurrentFrame, useVideoConfig } from 'remotion';
import { carregarFonte } from './fonte';
import { FONTE, Logo, MARCA } from './marca';
import { duracaoDoDestaque, MAXIMO_DE_FOTOS, QUADROS_DA_GALERIA, QUADROS_DO_DESTAQUE, type PropsDoDestaque } from './Destaque';
import { FimNaBio, QUADROS_DO_FIM_NA_BIO } from './FimNaBio';
import { Frase } from './Frase';
import { SeloDoNumero } from './SeloDoNumero';

carregarFonte();

/**
 * Reel "oferta": o PRODUTO grande, bem editado e com pouca coisa em volta. Mesmos tempos e props do "Destaque" (os efeitos sonoros do robô
 * continuam nos cortes): gancho, depois detalhes (a câmera aproxima o topo, o meio e a base) ou, com 3 fotos ou mais, uma foto por batida,
 * e por fim o pedido. O número da oferta fica na tela do primeiro quadro ao último; no fim vem o corte "link na bio". Nunca preço em
 * reais (só com REEL_PRECO=1). Fundo com a própria foto desfocada, cartão com brilho passando, carimbo do fato, selos das provas.
 */

/** O Reel inteiro: as telas do destaque e, quando a oferta tem número, o corte "link na bio" no fim. */
export const duracaoDaOferta = (p: Parameters<typeof duracaoDoDestaque>[0] & { codigo?: number } = {}) => duracaoDoDestaque(p) + (p.codigo ? QUADROS_DO_FIM_NA_BIO : 0);

const travar = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;
const VERDE = '#25D366';
const SOMBRA = '0 3px 14px rgba(0,0,0,.7)';
const caber = (s: string, base: number, largura: number) => Math.min(base, Math.floor(largura / (Math.max(1, s.length) * 0.78)));
const foto = (src: string) => (/^(https?:|data:)/.test(src) ? src : staticFile(src));
const musicaComFade = (frame: number, total: number) => 0.8 * Math.min(1, frame / 15, Math.max(0, (total - frame) / 30));

type Props = PropsDoDestaque & { preco?: string; de?: string; codigo?: number; direct?: boolean };

/** Um momento do Reel: de qual quadro a qual, qual foto, para onde a câmera olha e o que aparece no cartão. */
interface Estagio {
  de: number;
  ate: number;
  foto: string;
  tipo: 'gancho' | 'detalhe' | 'galeria' | 'fim';
  /** Ponto da foto que a câmera aproxima (só no detalhe). */
  foco?: string;
  chip?: string;
}

function estagios(p: Props): Estagio[] {
  const fotos = (p.fotos && p.fotos.length ? p.fotos : [p.imagem]).slice(0, MAXIMO_DE_FOTOS);
  const lista: Estagio[] = [];
  if (fotos.length >= 3) {
    const g = QUADROS_DA_GALERIA;
    let t = 0;
    lista.push({ de: t, ate: (t += g.gancho), foto: fotos[0]!, tipo: 'gancho' });
    fotos.forEach((f, i) => lista.push({ de: t, ate: (t += g.foto), foto: f, tipo: 'galeria', chip: p.provas.length ? p.provas[i % p.provas.length] : undefined }));
    lista.push({ de: t, ate: (t += g.fim), foto: fotos[0]!, tipo: 'fim' });
    return lista;
  }
  const q = QUADROS_DO_DESTAQUE;
  let t = 0;
  lista.push({ de: t, ate: (t += q.gancho), foto: fotos[0]!, tipo: 'gancho' });
  (['30%', '50%', '72%'] as const).forEach((foco, k) => lista.push({ de: t, ate: (t += q.detalhe), foto: fotos[k === 1 ? fotos.length - 1 : 0]!, tipo: 'detalhe', foco, chip: p.provas[k] }));
  lista.push({ de: t, ate: (t += q.fim), foto: fotos[0]!, tipo: 'fim' });
  return lista;
}

/** Fundo: a própria foto bem desfocada, o brilho da cor do nicho andando devagar e um escurecido embaixo, onde ficam os textos. */
const Fundo: React.FC<{ imagem: string; cor: string }> = ({ imagem, cor }) => {
  const f = useCurrentFrame();
  return (
    <AbsoluteFill style={{ background: MARCA.fundo, overflow: 'hidden' }}>
      <Img src={foto(imagem)} style={{ position: 'absolute', inset: -240, width: 'calc(100% + 480px)', height: 'calc(100% + 480px)', objectFit: 'cover', filter: 'blur(70px) saturate(1.6) brightness(0.5)', transform: `scale(${1.25 + Math.sin(f / 90) * 0.04})` }} />
      <AbsoluteFill style={{ background: `radial-gradient(ellipse 70% 40% at ${50 + Math.sin(f / 40) * 18}% ${30 + Math.cos(f / 55) * 8}%, ${cor}8a 0%, transparent 70%), radial-gradient(ellipse 60% 30% at ${70 - Math.sin(f / 50) * 20}% 62%, ${MARCA.amarelo}22 0%, transparent 70%), linear-gradient(180deg, rgba(14,14,16,.15) 0%, rgba(14,14,16,.05) 38%, rgba(14,14,16,.88) 74%, ${MARCA.fundo} 100%)` }} />
    </AbsoluteFill>
  );
};

/** O cartão da foto: entra com um "soco", a câmera trabalha dentro dele e o brilho passa por cima. */
const Cartao: React.FC<{ e: Estagio; primeiro: boolean }> = ({ e, primeiro }) => {
  const f = useCurrentFrame();
  const { fps } = useVideoConfig();
  const duracao = e.ate - e.de;
  const entra = spring({ frame: f, fps, config: { damping: primeiro ? 12 : 16, stiffness: primeiro ? 160 : 260, mass: 0.7 } });
  // Câmera: o detalhe aproxima um ponto da foto; a galeria dá um soco curto; o gancho e o fim respiram devagar.
  const zoom = e.tipo === 'detalhe' ? interpolate(f, [0, duracao], [1.12, 1.32], travar) : e.tipo === 'galeria' ? interpolate(f, [0, 6, duracao], [1.1, 1, 1.03], travar) : 1 + f * 0.0014;
  const desliza = primeiro ? 0 : interpolate(f, [0, 6], [e.tipo === 'galeria' ? 70 : 40, 0], travar);
  return (
    <div style={{ position: 'absolute', left: 50, top: 190, width: 980, height: 940, borderRadius: 44, background: '#fff', overflow: 'hidden', boxShadow: '0 34px 70px rgba(0,0,0,.55), 0 0 0 5px rgba(255,255,255,.9)', transform: primeiro ? `scale(${0.82 + entra * 0.18}) rotate(${(1 - entra) * -3}deg)` : undefined, opacity: primeiro ? Math.min(1, entra * 2) : 1 }}>
      <Img src={foto(e.foto)} style={{ width: '100%', height: '100%', objectFit: 'contain', transform: `translateX(${desliza}px) scale(${zoom})`, transformOrigin: `50% ${e.foco ?? '50%'}`, filter: `blur(${primeiro ? 0 : interpolate(f, [0, 4], [6, 0], travar)}px)` }} />
    </div>
  );
};

/** Brilho que atravessa o cartão de tempos em tempos. */
const Brilho: React.FC = () => {
  const f = useCurrentFrame();
  const x = interpolate(f % 84, [0, 40], [-40, 140], travar);
  return (
    <div style={{ position: 'absolute', left: 50, top: 190, width: 980, height: 940, borderRadius: 44, overflow: 'hidden', pointerEvents: 'none' }}>
      <div style={{ position: 'absolute', top: -100, bottom: -100, width: 160, left: `${x}%`, transform: 'rotate(18deg)', background: 'linear-gradient(90deg, rgba(255,255,255,0), rgba(255,255,255,.55), rgba(255,255,255,0))' }} />
    </div>
  );
};

/** O carimbo do fato (no gancho) ou a prova do momento (nos detalhes), na base do cartão. */
const Selo: React.FC<{ e: Estagio; fato: string }> = ({ e, fato }) => {
  const f = useCurrentFrame();
  const { fps } = useVideoConfig();
  const texto = e.tipo === 'gancho' ? fato : e.chip;
  const pop = spring({ frame: f - (e.tipo === 'gancho' ? 8 : 3), fps, config: { damping: 8, stiffness: 250 } });
  if (!texto || e.tipo === 'fim') return null;
  const carimbo = e.tipo === 'gancho';
  return (
    <div style={{ position: 'absolute', left: 0, right: 0, top: 1032, display: 'flex', justifyContent: 'center', transform: `scale(${carimbo ? 1.7 - pop * 0.7 : 0.5 + pop * 0.5}) rotate(${carimbo ? -3 : 0}deg)`, opacity: Math.min(1, pop * 2) }}>
      <div style={{ padding: carimbo ? '14px 40px 16px' : '10px 32px 12px', borderRadius: 50, background: carimbo ? MARCA.amarelo : 'rgba(14,14,16,.9)', border: carimbo ? `5px solid ${MARCA.fundo}` : `3px solid ${MARCA.amarelo}`, color: carimbo ? MARCA.fundo : '#fff', fontFamily: FONTE, fontWeight: 900, fontStyle: carimbo ? 'italic' : 'normal', fontSize: caber(texto, carimbo ? 62 : 46, 860), whiteSpace: 'nowrap', boxShadow: '0 12px 30px rgba(0,0,0,.5)' }}>{texto}</div>
    </div>
  );
};

/** Bolinhas da galeria: quantas fotos faltam (a pessoa fica até o fim). */
const Bolinhas: React.FC<{ total: number; atual: number }> = ({ total, atual }) => (
  <div style={{ position: 'absolute', top: 150, width: '100%', display: 'flex', justifyContent: 'center', gap: 10 }}>
    {Array.from({ length: total }, (_, k) => <div key={k} style={{ width: k === atual ? 44 : 14, height: 14, borderRadius: 7, background: k <= atual ? MARCA.amarelo : 'rgba(255,255,255,.4)' }} />)}
  </div>
);

/** Flash curtinho no corte. */
const Corte: React.FC = () => {
  const f = useCurrentFrame();
  return <AbsoluteFill style={{ background: '#fff', opacity: interpolate(f, [0, 3], [0.55, 0], travar), pointerEvents: 'none' }} />;
};

export const Oferta: React.FC<Props & { vozes?: unknown }> = (p) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const total = duracaoDaOferta(p);
  const lista = estagios(p);
  const nome = p.nome.slice(0, 2).join(' ');
  const galeria = lista.filter((e) => e.tipo === 'galeria').length;
  const entradaDoNome = spring({ frame: frame - 10, fps, config: { damping: 14, stiffness: 170 } });
  const pulsa = 1 + Math.sin(frame / 7) * 0.012;
  return (
    <AbsoluteFill style={{ background: MARCA.fundo }}>
      <Fundo imagem={p.imagem} cor={p.cor} />
      <div style={{ position: 'absolute', top: 60, width: '100%', display: 'flex', justifyContent: 'center' }}><Logo altura={60} /></div>

      {lista.map((e, i) => (
        <Sequence key={i} from={e.de} durationInFrames={e.ate - e.de}>
          <Cartao e={e} primeiro={i === 0} />
          {i > 0 ? <Corte /> : null}
        </Sequence>
      ))}
      <Brilho />
      {lista.map((e, i) => (
        <Sequence key={`s${i}`} from={e.de} durationInFrames={e.ate - e.de}>
          <Selo e={e} fato={p.fato} />
          {e.tipo === 'galeria' ? <Bolinhas total={galeria} atual={i - 1} /> : null}
        </Sequence>
      ))}
      {/* O gancho de texto dos primeiros instantes, por cima do cartão */}
      {p.frase?.length ? <Sequence durationInFrames={Math.min(48, lista[0]!.ate)}><Frase linhas={p.frase} y={215} /></Sequence> : null}

      <div style={{ position: 'absolute', top: 1182, left: 70, right: 70, textAlign: 'center', fontFamily: FONTE, fontWeight: 900, fontSize: caber(nome, 54, 940), lineHeight: 1.1, color: '#fff', textShadow: SOMBRA, whiteSpace: 'nowrap', opacity: entradaDoNome, transform: `translateY(${(1 - entradaDoNome) * 24}px)` }}>{nome}</div>
      {p.preco ? (
        <div style={{ position: 'absolute', top: 1235, width: '100%', display: 'flex', alignItems: 'baseline', justifyContent: 'center', gap: 22 }}>
          {p.de ? <div style={{ fontFamily: FONTE, fontWeight: 900, fontSize: 36, color: 'rgba(255,255,255,.7)', textDecoration: 'line-through', textDecorationColor: MARCA.vermelho, textDecorationThickness: 4 }}>{p.de}</div> : null}
          <div style={{ fontFamily: FONTE, fontWeight: 900, fontSize: caber(p.preco, 90, 600), color: MARCA.amarelo, textShadow: SOMBRA }}>{p.preco}</div>
        </div>
      ) : null}

      {/* O número da oferta: na tela do primeiro quadro ao último */}
      {p.codigo ? (
        <div style={{ transform: `scale(${pulsa})`, transformOrigin: '50% 1390px' }}><SeloDoNumero codigo={p.codigo} topo={p.preco ? 1330 : 1285} escala={0.92} /></div>
      ) : (
        <div style={{ position: 'absolute', top: 1330, width: '100%', display: 'flex', justifyContent: 'center', transform: `scale(${pulsa})` }}>
          <div style={{ padding: '20px 54px', borderRadius: 80, background: VERDE, color: '#06210F', fontFamily: FONTE, fontWeight: 900, fontSize: 52, whiteSpace: 'nowrap' }}>{p.comentaQuero ? 'DIGITA EU QUERO' : 'LINK NA BIO ▲'}</div>
        </div>
      )}
      <div style={{ position: 'absolute', left: 0, right: 0, top: 1640, display: 'flex', justifyContent: 'center' }}>
        <div style={{ padding: '8px 24px', borderRadius: 26, background: 'rgba(0,0,0,.62)', fontFamily: 'Arial, sans-serif', fontWeight: 700, fontSize: 26, color: 'rgba(255,255,255,.92)', whiteSpace: 'nowrap' }}>Publi · link de afiliado · oferta pode ser alterada ou encerrada</div>
      </div>
      {p.codigo ? <Sequence from={duracaoDoDestaque(p)}><FimNaBio codigo={p.codigo} imagem={p.imagem} direct={p.direct} /></Sequence> : null}
      {p.audio ? <Audio src={staticFile(p.audio)} /> : null}
      {p.musica ? <Audio src={staticFile(p.musica)} volume={(f) => musicaComFade(f, total) * 0.7} /> : null}
    </AbsoluteFill>
  );
};
