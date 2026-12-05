import React from 'react';
import { AbsoluteFill, Audio, Img, interpolate, Sequence, spring, staticFile, useCurrentFrame, useVideoConfig } from 'remotion';
import { carregarFonte } from './fonte';
import { FONTE, Logo, MARCA } from './marca';
import { duracaoDoDestaque, MAXIMO_DE_FOTOS, QUADROS_DA_GALERIA, QUADROS_DO_DESTAQUE, type PropsDoDestaque } from './Destaque';
import { FichaDaOferta, QUADROS_DA_FICHA, type Ficha } from './FichaDaOferta';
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

/** Com a ficha final, o "pedido" das fotos encurta para isto (a ficha faz o pedido). Igual em src/remotion.ts (FIM_COM_FICHA). */
const FIM_COM_FICHA = 30;
const fimDasFotos = (p: { fotos?: string[]; ficha?: Ficha }) => (p.ficha ? FIM_COM_FICHA : p.fotos && p.fotos.length >= 3 ? QUADROS_DA_GALERIA.fim : QUADROS_DO_DESTAQUE.fim);

/** O Reel inteiro: as telas do destaque e, no fim, a ficha da oferta ou (sem ficha, quando a oferta tem número) o corte "link na bio". */
export const duracaoDaOferta = (p: Parameters<typeof duracaoDoDestaque>[0] & { codigo?: number; ficha?: Ficha } = {}) => {
  const fotos = duracaoDoDestaque(p) - (p.fotos && p.fotos.length >= 3 ? QUADROS_DA_GALERIA.fim : QUADROS_DO_DESTAQUE.fim) + fimDasFotos(p);
  return fotos + (p.ficha ? QUADROS_DA_FICHA : p.codigo ? QUADROS_DO_FIM_NA_BIO : 0);
};
const inicioDoFim = (p: NonNullable<Parameters<typeof duracaoDaOferta>[0]>) => duracaoDaOferta(p) - (p.ficha ? QUADROS_DA_FICHA : p.codigo ? QUADROS_DO_FIM_NA_BIO : 0);

const travar = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;
const VERDE = '#25D366';
const SOMBRA = '0 3px 14px rgba(0,0,0,.7)';
const caber = (s: string, base: number, largura: number) => Math.min(base, Math.floor(largura / (Math.max(1, s.length) * 0.78)));
const foto = (src: string) => (/^(https?:|data:)/.test(src) ? src : staticFile(src));
const musicaComFade = (frame: number, total: number) => 0.8 * Math.min(1, frame / 15, Math.max(0, (total - frame) / 30));

/** A edição sorteada pelo robô para este Reel (REEL_VARIADO). Sem ela, sai a edição de sempre. */
export type Variacao = {
  enquadramento: 'cartao' | 'cheia' | 'polaroid';
  cameras: Array<'aproxima' | 'afasta' | 'esquerda' | 'direita' | 'sobe' | 'desce'>;
  corte: 'flash' | 'deslize' | 'zoom' | 'cortina';
  destaque: string;
};

type Props = PropsDoDestaque & { preco?: string; de?: string; codigo?: number; direct?: boolean; variacao?: Variacao; ficha?: Ficha };

/** Onde fica a foto em cada enquadramento, e a altura do selo, do nome e do número embaixo dela. */
const MOLDURA = {
  cartao: { left: 50, top: 190, width: 980, height: 940, raio: 44, selo: 1032, nome: 1182 },
  cheia: { left: 0, top: 130, width: 1080, height: 1150, raio: 0, selo: 1170, nome: 1330 },
  polaroid: { left: 110, top: 200, width: 860, height: 900, raio: 10, selo: 1040, nome: 1182 },
} as const;
const moldura = (p: Props) => MOLDURA[p.variacao?.enquadramento ?? 'cartao'];

/** Um momento do Reel: de qual quadro a qual, qual foto, para onde a câmera olha e o que aparece no cartão. */
interface Estagio {
  de: number;
  ate: number;
  foto: string;
  tipo: 'gancho' | 'detalhe' | 'galeria' | 'fim';
  /** Ponto da foto que a câmera aproxima (só no detalhe). */
  foco?: string;
  chip?: string;
  /** Movimento de câmera da cena (REEL_VARIADO). */
  camera?: Variacao['cameras'][number];
}

const cameraDa = (p: Props, i: number) => (p.variacao?.cameras.length ? p.variacao.cameras[i % p.variacao.cameras.length] : undefined);

/** O movimento de câmera de uma cena, de 0 (começo) a 1 (fim): zoom e deslocamento em % da foto. Suave na galeria (cenas curtas). */
function movimento(camera: NonNullable<Estagio['camera']>, t: number, galeria: boolean) {
  const k = galeria ? 0.5 : 1;
  const ida = (a: number, b: number) => a + (b - a) * t;
  switch (camera) {
    case 'aproxima': return { zoom: ida(1.04, 1.04 + 0.3 * k), x: 0, y: 0 };
    case 'afasta': return { zoom: ida(1.04 + 0.32 * k, 1.04), x: 0, y: 0 };
    case 'esquerda': return { zoom: 1.2, x: ida(6, -6) * k, y: 0 };
    case 'direita': return { zoom: 1.2, x: ida(-6, 6) * k, y: 0 };
    case 'sobe': return { zoom: 1.2, x: 0, y: ida(6, -6) * k };
    case 'desce': return { zoom: 1.2, x: 0, y: ida(-6, 6) * k };
  }
}

function estagios(p: Props): Estagio[] {
  const fotos = (p.fotos && p.fotos.length ? p.fotos : [p.imagem]).slice(0, MAXIMO_DE_FOTOS);
  const lista: Estagio[] = [];
  if (fotos.length >= 3) {
    const g = QUADROS_DA_GALERIA;
    let t = 0;
    lista.push({ de: t, ate: (t += g.gancho), foto: fotos[0]!, tipo: 'gancho' });
    fotos.forEach((f, i) => lista.push({ de: t, ate: (t += g.foto), foto: f, tipo: 'galeria', chip: p.provas.length ? p.provas[i % p.provas.length] : undefined, camera: cameraDa(p, i) }));
    lista.push({ de: t, ate: (t += fimDasFotos(p)), foto: fotos[0]!, tipo: 'fim' });
    return lista;
  }
  const q = QUADROS_DO_DESTAQUE;
  let t = 0;
  lista.push({ de: t, ate: (t += q.gancho), foto: fotos[0]!, tipo: 'gancho' });
  (['30%', '50%', '72%'] as const).forEach((foco, k) => lista.push({ de: t, ate: (t += q.detalhe), foto: fotos[k === 1 ? fotos.length - 1 : 0]!, tipo: 'detalhe', foco, chip: p.provas[k], camera: cameraDa(p, k) }));
  lista.push({ de: t, ate: (t += fimDasFotos(p)), foto: fotos[0]!, tipo: 'fim' });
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

/** O cartão da foto: entra com um "soco", a câmera trabalha dentro dele e o brilho passa por cima. Com variação, o enquadramento,
 *  o movimento da câmera e a passagem de uma cena para a outra mudam de Reel para Reel. */
const Cartao: React.FC<{ e: Estagio; primeiro: boolean; p: Props }> = ({ e, primeiro, p }) => {
  const f = useCurrentFrame();
  const { fps } = useVideoConfig();
  const duracao = e.ate - e.de;
  const v = p.variacao;
  const m = moldura(p);
  const entra = spring({ frame: f, fps, config: { damping: primeiro ? 12 : 16, stiffness: primeiro ? 160 : 260, mass: 0.7 } });
  // Câmera: o detalhe aproxima um ponto da foto; a galeria dá um soco curto; o gancho e o fim respiram devagar.
  let zoom = e.tipo === 'detalhe' ? interpolate(f, [0, duracao], [1.12, 1.32], travar) : e.tipo === 'galeria' ? interpolate(f, [0, 6, duracao], [1.1, 1, 1.03], travar) : 1 + f * 0.0014;
  let x = 0;
  let y = 0;
  if (v && e.camera) ({ zoom, x, y } = movimento(e.camera, Math.min(1, f / Math.max(1, duracao)), e.tipo === 'galeria'));
  // A passagem de cena: deslize (a foto nova empurra de lado), zoom (chega de perto, desfocada) ou o de sempre.
  const corte = primeiro || !v ? undefined : v.corte;
  const t = interpolate(f, [0, 7], [0, 1], travar);
  const desliza = primeiro ? 0 : corte === 'deslize' ? (1 - t) * 100 : !corte ? interpolate(f, [0, 6], [e.tipo === 'galeria' ? 70 : 40, 0], travar) : 0;
  const zoomDoCorte = corte === 'zoom' ? 1 + (1 - t) * 0.5 : 1;
  const desfoque = primeiro ? 0 : corte === 'zoom' ? (1 - t) * 12 : corte === 'deslize' || corte === 'cortina' ? 0 : interpolate(f, [0, 4], [6, 0], travar);
  const polaroid = v?.enquadramento === 'polaroid';
  const balanco = polaroid ? Math.sin((e.de + f) / 22) * 1.6 - 2 : 0;
  const flutua = polaroid ? Math.sin((e.de + f) / 18) * 10 : 0;
  return (
    <div style={{ position: 'absolute', left: m.left, top: m.top + flutua, width: m.width, height: m.height, borderRadius: m.raio, background: '#fff', overflow: 'hidden', padding: polaroid ? '26px 26px 26px' : 0, boxSizing: 'border-box', boxShadow: v?.enquadramento === 'cheia' ? 'none' : '0 34px 70px rgba(0,0,0,.55), 0 0 0 5px rgba(255,255,255,.9)', transform: primeiro ? `scale(${0.82 + entra * 0.18}) rotate(${(1 - entra) * -3 + balanco}deg)` : `rotate(${balanco}deg)`, opacity: primeiro ? Math.min(1, entra * 2) : 1 }}>
      <div style={{ width: '100%', height: '100%', overflow: 'hidden', borderRadius: polaroid ? 4 : 0 }}>
        <Img src={foto(e.foto)} style={{ width: '100%', height: '100%', objectFit: 'contain', transform: `translate(${(corte === 'deslize' ? desliza : 0) + x}%, ${y}%) translateX(${corte ? 0 : desliza}px) scale(${zoom * zoomDoCorte})`, transformOrigin: `50% ${e.foco ?? '50%'}`, filter: `blur(${desfoque}px)` }} />
      </div>
      {/* Cortina: uma faixa da cor de destaque atravessa a foto na troca de cena */}
      {corte === 'cortina' ? <div style={{ position: 'absolute', top: 0, bottom: 0, width: '120%', left: `${interpolate(f, [0, 9], [-10, 110], travar)}%`, background: v!.destaque, transform: 'skewX(-12deg)' }} /> : null}
      {v?.enquadramento === 'cheia' ? <div style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: 260, background: `linear-gradient(180deg, rgba(14,14,16,0) 0%, ${MARCA.fundo} 100%)` }} /> : null}
    </div>
  );
};

/** Brilho que atravessa o cartão de tempos em tempos. */
const Brilho: React.FC<{ p: Props }> = ({ p }) => {
  const f = useCurrentFrame();
  const x = interpolate(f % 84, [0, 40], [-40, 140], travar);
  const m = moldura(p);
  if (p.variacao && p.variacao.enquadramento !== 'cartao') return null;
  return (
    <div style={{ position: 'absolute', left: m.left, top: m.top, width: m.width, height: m.height, borderRadius: m.raio, overflow: 'hidden', pointerEvents: 'none' }}>
      <div style={{ position: 'absolute', top: -100, bottom: -100, width: 160, left: `${x}%`, transform: 'rotate(18deg)', background: 'linear-gradient(90deg, rgba(255,255,255,0), rgba(255,255,255,.55), rgba(255,255,255,0))' }} />
    </div>
  );
};

/** O carimbo do fato (no gancho) ou a prova do momento (nos detalhes), na base do cartão. */
const Selo: React.FC<{ e: Estagio; fato: string; topo?: number; destaque?: string }> = ({ e, fato, topo = 1032, destaque = MARCA.amarelo }) => {
  const f = useCurrentFrame();
  const { fps } = useVideoConfig();
  const texto = e.tipo === 'gancho' ? fato : e.chip;
  const pop = spring({ frame: f - (e.tipo === 'gancho' ? 8 : 3), fps, config: { damping: 8, stiffness: 250 } });
  if (!texto || e.tipo === 'fim') return null;
  const carimbo = e.tipo === 'gancho';
  return (
    <div style={{ position: 'absolute', left: 0, right: 0, top: topo, display: 'flex', justifyContent: 'center', transform: `scale(${carimbo ? 1.7 - pop * 0.7 : 0.5 + pop * 0.5}) rotate(${carimbo ? -3 : 0}deg)`, opacity: Math.min(1, pop * 2) }}>
      <div style={{ padding: carimbo ? '14px 40px 16px' : '10px 32px 12px', borderRadius: 50, background: carimbo ? destaque : 'rgba(14,14,16,.9)', border: carimbo ? `5px solid ${MARCA.fundo}` : `3px solid ${destaque}`, color: carimbo ? MARCA.fundo : '#fff', fontFamily: FONTE, fontWeight: 900, fontStyle: carimbo ? 'italic' : 'normal', fontSize: caber(texto, carimbo ? 62 : 46, 860), whiteSpace: 'nowrap', boxShadow: '0 12px 30px rgba(0,0,0,.5)' }}>{texto}</div>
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
  const m = moldura(p);
  // Com variação, o foco é o produto: o número fica menor embaixo (continua na tela desde o 1º quadro, para a capa).
  const desce = m.nome - 1182;
  const escalaDoNumero = p.variacao ? (p.variacao.enquadramento === 'cheia' ? 0.72 : 0.8) : 0.92;
  return (
    <AbsoluteFill style={{ background: MARCA.fundo }}>
      <Fundo imagem={p.imagem} cor={p.cor} />
      <div style={{ position: 'absolute', top: 60, width: '100%', display: 'flex', justifyContent: 'center' }}><Logo altura={60} /></div>

      {lista.map((e, i) => (
        <Sequence key={i} from={e.de} durationInFrames={e.ate - e.de}>
          <Cartao e={e} primeiro={i === 0} p={p} />
          {i > 0 && (!p.variacao || p.variacao.corte === 'flash') ? <Corte /> : null}
        </Sequence>
      ))}
      <Brilho p={p} />
      {lista.map((e, i) => (
        <Sequence key={`s${i}`} from={e.de} durationInFrames={e.ate - e.de}>
          <Selo e={e} fato={p.fato} topo={m.selo} destaque={p.variacao?.destaque} />
          {e.tipo === 'galeria' ? <Bolinhas total={galeria} atual={i - 1} /> : null}
        </Sequence>
      ))}
      {/* O gancho de texto dos primeiros instantes, por cima do cartão */}
      {p.frase?.length ? <Sequence durationInFrames={Math.min(48, lista[0]!.ate)}><Frase linhas={p.frase} y={215} /></Sequence> : null}

      <div style={{ position: 'absolute', top: m.nome, left: 70, right: 70, textAlign: 'center', fontFamily: FONTE, fontWeight: 900, fontSize: caber(nome, 54, 940), lineHeight: 1.1, color: '#fff', textShadow: SOMBRA, whiteSpace: 'nowrap', opacity: entradaDoNome, transform: `translateY(${(1 - entradaDoNome) * 24}px)` }}>{nome}</div>
      {p.preco ? (
        <div style={{ position: 'absolute', top: 1235 + desce, width: '100%', display: 'flex', alignItems: 'baseline', justifyContent: 'center', gap: 22 }}>
          {p.de ? <div style={{ fontFamily: FONTE, fontWeight: 900, fontSize: 36, color: 'rgba(255,255,255,.7)', textDecoration: 'line-through', textDecorationColor: MARCA.vermelho, textDecorationThickness: 4 }}>{p.de}</div> : null}
          <div style={{ fontFamily: FONTE, fontWeight: 900, fontSize: caber(p.preco, 90, 600), color: MARCA.amarelo, textShadow: SOMBRA }}>{p.preco}</div>
        </div>
      ) : null}

      {/* O número da oferta: na tela do primeiro quadro ao último */}
      {p.codigo ? (
        <div style={{ transform: `scale(${pulsa})`, transformOrigin: `50% ${1390 + desce}px` }}><SeloDoNumero codigo={p.codigo} topo={(p.preco ? 1330 : 1285) + desce} escala={escalaDoNumero} /></div>
      ) : (
        <div style={{ position: 'absolute', top: 1330 + desce, width: '100%', display: 'flex', justifyContent: 'center', transform: `scale(${pulsa})` }}>
          <div style={{ padding: '20px 54px', borderRadius: 80, background: VERDE, color: '#06210F', fontFamily: FONTE, fontWeight: 900, fontSize: 52, whiteSpace: 'nowrap' }}>{p.comentaQuero ? 'DIGITA EU QUERO' : 'LINK NA BIO ▲'}</div>
        </div>
      )}
      <div style={{ position: 'absolute', left: 0, right: 0, top: 1640, display: 'flex', justifyContent: 'center' }}>
        <div style={{ padding: '8px 24px', borderRadius: 26, background: 'rgba(0,0,0,.62)', fontFamily: 'Arial, sans-serif', fontWeight: 700, fontSize: 26, color: 'rgba(255,255,255,.92)', whiteSpace: 'nowrap' }}>Publi · link de afiliado · oferta pode ser alterada ou encerrada</div>
      </div>
      {p.ficha ? (
        <Sequence from={inicioDoFim(p)}><FichaDaOferta ficha={p.ficha} nome={p.nome} imagem={p.imagem} cor={p.cor} destaque={p.variacao?.destaque} codigo={p.codigo} direct={p.direct} /></Sequence>
      ) : p.codigo ? (
        <Sequence from={inicioDoFim(p)}><FimNaBio codigo={p.codigo} imagem={p.imagem} direct={p.direct} /></Sequence>
      ) : null}
      {p.audio ? <Audio src={staticFile(p.audio)} /> : null}
      {p.musica ? <Audio src={staticFile(p.musica)} volume={(f) => musicaComFade(f, total) * 0.7} /> : null}
    </AbsoluteFill>
  );
};
