import React from 'react';
import { AbsoluteFill, Audio, Easing, Img, interpolate, Sequence, spring, staticFile, useCurrentFrame, useVideoConfig } from 'remotion';
import { FichaDaOferta, QUADROS_DA_FICHA, type Ficha } from './FichaDaOferta';
import { FONTE, Logo, MARCA } from './marca';
import { SeloDoNumero } from './SeloDoNumero';
import { caber, foto, travar } from './ComumDosFormatos';

/**
 * Reels de dados (src/dados.ts): o que só o Mata Preço sabe, o histórico de preços que o robô registra todo dia.
 * historico = o gráfico do preço se desenhando e o veredito; desconto = o "de" da loja ao lado do que a gente registrou; duelo = dois
 * anúncios do mesmo produto, rodada por rodada. Todo número na tela vem do registro, com o período escrito.
 */
export const QUADROS_DOS_DADOS = { gancho: 66, prova: 120, conta: 96, veredito: 90 };
const Q = QUADROS_DOS_DADOS;
const P1 = Q.gancho;
const P2 = P1 + Q.prova;
const P3 = P2 + Q.conta;
export const CORPO_DOS_DADOS = P3 + Q.veredito;
export const duracaoDosDados = () => CORPO_DOS_DADOS + QUADROS_DA_FICHA;

type Lado = { nome: string; imagem: string; preco: number; nota?: number; vendas?: number };
export type PropsDosDados = {
  tipo: 'historico' | 'desconto' | 'duelo';
  pergunta: string[];
  nome: string[];
  imagem: string;
  serie: Array<{ dia: string; preco: number }>;
  analise?: { dias: number; desde: string; atual: number; menor: number; maior: number; normal: number; variacao: number };
  de?: number;
  anunciado?: number;
  lados?: [Lado, Lado];
  rodadas?: Array<{ nome: string; ganhou: 0 | 1 | -1 }>;
  veredito: { tom: 'bom' | 'neutro' | 'ruim'; texto: string; motivo: string };
  codigo?: number;
  direct?: boolean;
  ficha: Ficha;
  cor: string;
  audio?: string;
  musica?: string;
};

const TOM = { bom: '#22C55E', neutro: '#FFD60A', ruim: '#FF4D3D' };
const FUNDO = '#0B1020';
const TEXTO = 'Arial, Helvetica, sans-serif';
const reais = (n: number) => `R$ ${n.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const data = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;
const mil = (n: number) => (n >= 1000 ? `${(n / 1000).toLocaleString('pt-BR', { maximumFractionDigits: n >= 10000 ? 0 : 1 })} mil` : String(n));
const sai = { ...travar, easing: Easing.out(Easing.cubic) };
const vai = { ...travar, easing: Easing.inOut(Easing.cubic) };
const usaMola = () => {
  const f = useCurrentFrame();
  const { fps } = useVideoConfig();
  return (de: number, damping = 13, stiffness = 170) => spring({ frame: f - de, fps, config: { damping, stiffness } });
};

/** Papel milimetrado escuro, andando devagar. */
const Papel: React.FC<{ cor: string }> = ({ cor }) => {
  const f = useCurrentFrame();
  return (
    <AbsoluteFill style={{ background: FUNDO }}>
      <AbsoluteFill style={{ background: `radial-gradient(ellipse 90% 45% at ${50 + Math.sin(f / 60) * 12}% 25%, ${cor}40, transparent 70%)` }} />
      <AbsoluteFill style={{ backgroundImage: 'linear-gradient(#ffffff0d 2px, transparent 2px), linear-gradient(90deg, #ffffff0d 2px, transparent 2px)', backgroundSize: '90px 90px', backgroundPosition: `0 ${f * 0.5}px` }} />
      <AbsoluteFill style={{ background: 'linear-gradient(180deg, transparent 60%, rgba(0,0,0,.6))' }} />
    </AbsoluteFill>
  );
};

/** O produto: grande no gancho e depois vira a miniatura do topo, com o nome ao lado. */
const Produto: React.FC<{ p: PropsDosDados }> = ({ p }) => {
  const f = useCurrentFrame();
  const m = interpolate(f, [P1 - 6, P1 + 12], [0, 1], vai);
  const v = (a: number, b: number) => a + (b - a) * m;
  return (
    <>
      <div style={{ position: 'absolute', left: v(190, 60), top: v(500, 150), width: v(700, 210), height: v(700, 210), borderRadius: v(46, 28), overflow: 'hidden', background: '#fff', border: `${v(10, 6)}px solid #fff`, boxSizing: 'border-box', boxShadow: '0 30px 80px rgba(0,0,0,.55)', transform: `rotate(${(1 - m) * Math.sin(f / 22) * 1.5}deg)` }}>
        <Img src={foto(p.imagem)} style={{ width: '100%', height: '100%', objectFit: 'contain', transform: `scale(${1 + Math.min(f, 80) * 0.0014})` }} />
      </div>
      <div style={{ position: 'absolute', left: 300, right: 50, top: 150, height: 210, display: 'flex', flexDirection: 'column', justifyContent: 'center', opacity: interpolate(f, [P1 + 4, P1 + 14], [0, 1], travar), fontFamily: FONTE, color: '#fff', lineHeight: 1.15 }}>
        {p.nome.slice(0, 2).map((l, i) => <div key={i} style={{ fontSize: caber(l, 50, 720), whiteSpace: 'nowrap' }}>{l}</div>)}
      </div>
    </>
  );
};

const Pergunta: React.FC<{ linhas: string[]; destaque: string }> = ({ linhas, destaque }) => {
  const f = useCurrentFrame();
  const some = interpolate(f, [P1 - 8, P1], [1, 0], travar);
  return (
    <div style={{ position: 'absolute', top: 170, left: 40, right: 40, textAlign: 'center', fontFamily: FONTE, lineHeight: 1.08, opacity: some, transform: `scale(${1 + Math.sin(f / 8) * 0.012})` }}>
      {linhas.map((l, i) => <div key={i} style={{ fontSize: caber(l, 112, 980), whiteSpace: 'nowrap', color: i === linhas.length - 1 ? destaque : '#fff', textShadow: '0 8px 30px rgba(0,0,0,.7)' }}>{l}</div>)}
    </div>
  );
};

const Fonte: React.FC<{ p: PropsDosDados }> = ({ p }) => (p.analise && p.tipo !== 'duelo' ? <div style={{ position: 'absolute', top: 1355, width: '100%', textAlign: 'center', fontFamily: TEXTO, fontWeight: 700, fontSize: 28, color: 'rgba(255,255,255,.75)' }}>Registro do Mata Preço: {p.analise.dias} dias, desde {data(p.analise.desde)}</div> : null);

/** O carimbo do fim: a resposta da pergunta do começo. */
const Carimbo: React.FC<{ p: PropsDosDados; topo: number }> = ({ p, topo }) => {
  const f = useCurrentFrame();
  const mola = usaMola();
  if (f < P3) return null;
  const c = TOM[p.veredito.tom];
  const bate = mola(P3, 11, 230);
  return (
    <>
      <AbsoluteFill style={{ background: c, opacity: interpolate(f, [P3, P3 + 14], [0.5, 0], travar) }} />
      <div style={{ position: 'absolute', left: 60, right: 60, top: topo, borderRadius: 40, background: c, color: '#08110A', padding: '34px 24px 32px', textAlign: 'center', transform: `scale(${2 - bate}) rotate(${-2 * bate}deg)`, opacity: Math.min(1, bate * 2), boxShadow: `0 0 90px ${c}88, 0 26px 60px rgba(0,0,0,.6)`, border: '8px solid #fff' }}>
        <div style={{ fontFamily: FONTE, fontSize: caber(p.veredito.texto, 100, 880), lineHeight: 1.1, whiteSpace: 'nowrap' }}>{p.veredito.texto}</div>
        <div style={{ fontFamily: TEXTO, fontWeight: 700, fontSize: 36, lineHeight: 1.25, marginTop: 10, padding: '0 20px' }}>{p.veredito.motivo}</div>
      </div>
    </>
  );
};

/* ---------------------------------------------------------------- HISTÓRICO ---------------------------------------------------------------- */

const Historico: React.FC<{ p: PropsDosDados }> = ({ p }) => {
  const f = useCurrentFrame();
  const mola = usaMola();
  const a = p.analise!;
  const c = TOM[p.veredito.tom];
  const X0 = 80;
  const X1 = 1000;
  const Y0 = 500;
  const Y1 = 960;
  const tempo = (d: string) => new Date(`${d}T12:00:00Z`).getTime();
  const [t0, t1] = [tempo(p.serie[0]!.dia), tempo(p.serie[p.serie.length - 1]!.dia)];
  const folga = Math.max((a.maior - a.menor) * 0.18, a.maior * 0.01);
  const x = (d: string) => X0 + ((tempo(d) - t0) / Math.max(1, t1 - t0)) * (X1 - X0);
  const y = (v: number) => Y1 - ((v - (a.menor - folga)) / (a.maior - a.menor + 2 * folga)) * (Y1 - Y0);
  // Em degraus: o preço vale o dia inteiro, não desce em rampa.
  const pontos: Array<[number, number]> = [];
  p.serie.forEach((s, i) => {
    if (i) pontos.push([x(s.dia), y(p.serie[i - 1]!.preco)]);
    pontos.push([x(s.dia), y(i === p.serie.length - 1 ? a.atual : s.preco)]);
  });
  const anda = interpolate(f, [P1 + 10, P2 - 14], [0, 1], vai);
  const comprimentos = pontos.slice(1).map((q, i) => Math.hypot(q[0] - pontos[i]![0], q[1] - pontos[i]![1]));
  const total = comprimentos.reduce((s, n) => s + n, 0);
  let resto = anda * total;
  let ponta = pontos[0]!;
  const visiveis = [ponta];
  for (let i = 0; i < comprimentos.length && resto > 0; i++) {
    const k = Math.min(1, comprimentos[i]! ? resto / comprimentos[i]! : 1);
    ponta = [pontos[i]![0] + (pontos[i + 1]![0] - pontos[i]![0]) * k, pontos[i]![1] + (pontos[i + 1]![1] - pontos[i]![1]) * k];
    visiveis.push(ponta);
    resto -= comprimentos[i]!;
  }
  const linha = visiveis.map((q) => q.join(',')).join(' ');
  const valorNaPonta = a.menor - folga + ((Y1 - ponta[1]) / (Y1 - Y0)) * (a.maior - a.menor + 2 * folga);
  const entra = interpolate(f, [P1, P1 + 12], [0, 1], travar);
  const chegou = f >= P2 - 14;
  const cartoes = [
    { r: 'PREÇO NORMAL', v: a.normal, cor: '#fff' },
    { r: 'MENOR', v: a.menor, cor: TOM.bom },
    { r: 'HOJE', v: a.atual, cor: c },
  ];
  const etiquetaX = Math.min(X1 - 130, Math.max(X0 + 130, ponta[0]));
  return (
    <>
      <div style={{ opacity: entra }}>
        <div style={{ position: 'absolute', left: 80, top: 395, fontFamily: FONTE, fontSize: 40, color: '#fff' }}>O PREÇO DIA A DIA</div>
        <svg width={1080} height={1100} style={{ position: 'absolute', left: 0, top: 0 }}>
          <defs><linearGradient id="area" x1="0" y1={Y0} x2="0" y2={Y1} gradientUnits="userSpaceOnUse"><stop offset="0" stopColor={chegou ? c : MARCA.amarelo} stopOpacity="0.45" /><stop offset="1" stopColor={chegou ? c : MARCA.amarelo} stopOpacity="0" /></linearGradient></defs>
          <line x1={X0} x2={X1} y1={y(a.normal)} y2={y(a.normal)} stroke="#ffffff88" strokeWidth={4} strokeDasharray="14 12" />
          <polygon points={`${X0},${Y1} ${linha} ${ponta[0]},${Y1}`} fill="url(#area)" />
          <polyline points={linha} fill="none" stroke={chegou ? c : MARCA.amarelo} strokeWidth={11} strokeLinejoin="round" strokeLinecap="round" />
          <circle cx={ponta[0]} cy={ponta[1]} r={20 + Math.sin(f / 4) * 4} fill="#fff" stroke={chegou ? c : MARCA.amarelo} strokeWidth={9} />
        </svg>
        <div style={{ position: 'absolute', left: X0, top: y(a.normal) + 8, fontFamily: TEXTO, fontWeight: 700, fontSize: 27, color: '#ffffffcc' }}>preço normal</div>
        <div style={{ position: 'absolute', left: etiquetaX - 130, top: ponta[1] - 104, width: 260, textAlign: 'center' }}><span style={{ display: 'inline-block', padding: '6px 20px', borderRadius: 18, background: '#fff', color: FUNDO, fontFamily: FONTE, fontSize: 40, whiteSpace: 'nowrap', boxShadow: '0 10px 26px rgba(0,0,0,.5)' }}>{reais(chegou ? a.atual : valorNaPonta)}</span></div>
        <div style={{ position: 'absolute', left: X0, right: 80, top: Y1 + 14, display: 'flex', justifyContent: 'space-between', fontFamily: TEXTO, fontWeight: 700, fontSize: 30, color: '#ffffffb0' }}><span>{data(a.desde)}</span><span>hoje</span></div>
      </div>
      {f >= P2 && f < P3 + 4 ? (
        <div style={{ position: 'absolute', left: 60, right: 60, top: 1070, display: 'flex', gap: 20 }}>
          {cartoes.map((k, i) => {
            const e = mola(P2 + i * 16);
            return <div key={k.r} style={{ flex: 1, borderRadius: 28, background: 'rgba(255,255,255,.1)', border: `5px solid ${k.cor}`, padding: '24px 6px', textAlign: 'center', fontFamily: FONTE, transform: `translateY(${(1 - e) * 120}px)`, opacity: e }}><div style={{ fontSize: 27, color: '#ffffffcc' }}>{k.r}</div><div style={{ fontSize: caber(reais(k.v), 54, 290), color: k.cor, marginTop: 10, whiteSpace: 'nowrap' }}>{reais(k.v)}</div></div>;
          })}
        </div>
      ) : null}
      <Carimbo p={p} topo={1045} />
    </>
  );
};

/* ----------------------------------------------------------------- DESCONTO ---------------------------------------------------------------- */

const Desconto: React.FC<{ p: PropsDosDados }> = ({ p }) => {
  const f = useCurrentFrame();
  const mola = usaMola();
  const a = p.analise!;
  const de = p.de!;
  const c = TOM[p.veredito.tom];
  const etiqueta = mola(P1 + 6);
  const barras = [
    { r: 'O "DE" QUE A LOJA INFORMA', v: de, cor: '#8B93A7', em: P1 + 46 },
    { r: 'O MAIS CARO QUE A GENTE VIU', v: a.maior, cor: MARCA.amarelo, em: P2 },
    { r: 'PREÇO NORMAL', v: a.normal, cor: '#4CC9F0', em: P2 + 22 },
    { r: 'HOJE', v: a.atual, cor: c, em: P2 + 44 },
  ];
  return (
    <>
      <div style={{ position: 'absolute', left: 60, right: 60, top: 400, height: 170, borderRadius: 34, background: MARCA.vermelho, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 34, fontFamily: FONTE, color: '#fff', transform: `scale(${0.5 + etiqueta * 0.5}) rotate(${(1 - etiqueta) * -8}deg)`, opacity: Math.min(1, etiqueta * 2) * interpolate(f, [P1, P1 + 6], [0, 1], travar) }}>
        <div style={{ fontSize: 118 }}>-{Math.round((p.anunciado ?? 0) * 100)}%</div>
        <div style={{ fontSize: 36, lineHeight: 1.2, textAlign: 'left' }}>É O QUE APARECE<br />NO ANÚNCIO</div>
      </div>
      {barras.map((b, i) => {
        if (f < b.em) return null;
        const cresce = interpolate(f, [b.em, b.em + 20], [0, 1], sai);
        const largura = Math.max(0.12, b.v / Math.max(de, a.maior)) * 960;
        return (
          <div key={b.r} style={{ position: 'absolute', left: 60, top: 592 + i * 120, width: 960, opacity: interpolate(f, [b.em, b.em + 6], [0, 1], travar) }}>
            <div style={{ fontFamily: FONTE, fontSize: 30, color: '#fff' }}>{b.r}</div>
            <div style={{ display: 'flex', alignItems: 'center', height: 68, marginTop: 6 }}>
              <div style={{ width: largura * cresce, height: 68, borderRadius: 16, background: b.cor }} />
              <div style={{ position: 'absolute', left: largura > 560 ? largura * cresce - 24 : largura * cresce + 20, transform: largura > 560 ? 'translateX(-100%)' : undefined, fontFamily: FONTE, fontSize: 48, color: largura > 560 ? FUNDO : '#fff', whiteSpace: 'nowrap' }}>{reais(b.v * cresce)}</div>
            </div>
          </div>
        );
      })}
      <Carimbo p={p} topo={1085} />
    </>
  );
};

/* ------------------------------------------------------------------- DUELO ----------------------------------------------------------------- */

const Duelo: React.FC<{ p: PropsDosDados }> = ({ p }) => {
  const f = useCurrentFrame();
  const mola = usaMola();
  const lados = p.lados!;
  const m = interpolate(f, [P1 - 6, P1 + 12], [0, 1], vai);
  const venceu = f >= P3;
  const passo = Math.floor((P3 - P1 - 14) / 3);
  const valor = (l: Lado, n: string) => (n === 'PREÇO' ? reais(l.preco) : n === 'NOTA' ? `★ ${(l.nota ?? 0).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}` : mil(l.vendas ?? 0));
  const placar = [0, 1].map((k) => (p.rodadas ?? []).filter((r, i) => r.ganhou === k && f >= P1 + 14 + i * passo + 34).length);
  const vs = mola(4, 9, 200);
  return (
    <>
      {[0, 1].map((k) => {
        const entra = mola(-14 + k * 5, 14, 130);
        const tam = 480 - 90 * m;
        const vence = venceu && k === 0;
        return (
          <div key={k} style={{ position: 'absolute', left: (k ? 555 : 45) + (480 - tam) / 2, top: 560 - 400 * m, width: tam, height: tam, transform: `translateX(${(1 - entra) * (k ? 700 : -700)}px) rotate(${(1 - m) * (k ? 3 : -3)}deg) scale(${vence ? 1.06 : 1})`, opacity: venceu && k ? 0.35 : 1 }}>
            <div style={{ width: '100%', height: '100%', borderRadius: 40, overflow: 'hidden', background: '#fff', border: `10px solid ${vence ? TOM.bom : k ? '#4CC9F0' : MARCA.amarelo}`, boxSizing: 'border-box', boxShadow: vence ? `0 0 80px ${TOM.bom}` : '0 24px 60px rgba(0,0,0,.5)' }}><Img src={foto(lados[k]!.imagem)} style={{ width: '100%', height: '100%', objectFit: 'contain' }} /></div>
            <div style={{ position: 'absolute', left: 18, top: 18, width: 84, height: 84, borderRadius: 42, background: k ? '#4CC9F0' : MARCA.amarelo, color: FUNDO, fontFamily: FONTE, fontSize: 52, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>{'AB'[k]}</div>
            {m > 0.9 ? <div style={{ position: 'absolute', right: 14, bottom: 14, minWidth: 78, padding: '4px 14px', borderRadius: 20, background: FUNDO, color: '#fff', textAlign: 'center', fontFamily: FONTE, fontSize: 56 }}>{placar[k]}</div> : null}
          </div>
        );
      })}
      <div style={{ position: 'absolute', left: 460, top: 720 - 440 * m, width: 160, height: 160, borderRadius: 80, background: MARCA.vermelho, border: '8px solid #fff', boxSizing: 'border-box', display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: FONTE, fontSize: 66, color: '#fff', transform: `scale(${vs * (1 - m * 0.3)}) rotate(${Math.sin(f / 6) * 5}deg)`, zIndex: 3 }}>VS</div>
      {(p.rodadas ?? []).map((r, i) => {
        const de = P1 + 14 + i * passo;
        if (f < de) return null;
        const e = mola(de);
        const abriu = f >= de + 34;
        return (
          <div key={r.nome} style={{ position: 'absolute', left: 50, right: 50, top: 620 + i * 160, height: 136, borderRadius: 34, background: 'rgba(255,255,255,.09)', display: 'flex', alignItems: 'center', transform: `translateY(${(1 - e) * 120}px)`, opacity: e }}>
            {[0, 1].map((k) => {
              const ganhou = abriu && r.ganhou === k;
              const texto = valor(lados[k]!, r.nome);
              return <div key={k} style={{ position: 'absolute', [k ? 'right' : 'left']: 14, width: 350, height: 108, borderRadius: 26, background: ganhou ? TOM.bom : 'transparent', color: ganhou ? '#08110A' : '#fff', opacity: abriu && !ganhou && r.ganhou !== -1 ? 0.45 : 1, display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: FONTE, fontSize: caber(texto, 58, 320), whiteSpace: 'nowrap', transform: `scale(${ganhou ? 1 + 0.06 * mola(de + 34, 7, 220) : 1})` }}>{texto}</div>;
            })}
            <div style={{ width: '100%', textAlign: 'center', fontFamily: FONTE, fontSize: 32, color: MARCA.amarelo }}>{r.nome}</div>
          </div>
        );
      })}
      {f >= P1 + 14 && f < P3 ? <div style={{ position: 'absolute', top: 1130, width: '100%', textAlign: 'center', fontFamily: FONTE, fontSize: 40, color: '#ffffffcc' }}>{f < P2 + 30 ? 'QUEM TÁ GANHANDO?' : 'E O VENCEDOR É...'}</div> : null}
      <Carimbo p={p} topo={1115} />
    </>
  );
};

/* ------------------------------------------------------------------- O REEL ---------------------------------------------------------------- */

const musicaComFade = (frame: number, total: number) => 0.55 * Math.min(1, frame / 15, Math.max(0, (total - frame) / 30));

export const Dados: React.FC<PropsDosDados> = (p) => {
  const total = duracaoDosDados();
  const Corpo = { historico: Historico, desconto: Desconto, duelo: Duelo }[p.tipo];
  const cor = p.tipo === 'duelo' ? MARCA.vermelho : TOM[p.veredito.tom];
  return (
    <AbsoluteFill style={{ background: FUNDO, overflow: 'hidden' }}>
      <Sequence durationInFrames={CORPO_DOS_DADOS}>
        <Papel cor={p.cor} />
        <div style={{ position: 'absolute', top: 56, width: '100%', display: 'flex', justifyContent: 'center' }}><Logo altura={56} /></div>
        <Pergunta linhas={p.pergunta} destaque={MARCA.amarelo} />
        {p.tipo === 'duelo' ? null : <Produto p={p} />}
        <Corpo p={p} />
        <Fonte p={p} />
        {p.codigo ? <SeloDoNumero codigo={p.codigo} topo={1420} escala={0.72} /> : null}
        <div style={{ position: 'absolute', left: 0, right: 0, top: 1640, display: 'flex', justifyContent: 'center' }}><div style={{ padding: '8px 24px', borderRadius: 26, background: 'rgba(0,0,0,.62)', fontFamily: TEXTO, fontWeight: 700, fontSize: 26, color: 'rgba(255,255,255,.92)', whiteSpace: 'nowrap' }}>Publi · link de afiliado · preço conferido hoje, pode mudar</div></div>
        <div style={{ position: 'absolute', left: 0, top: 0, height: 10, width: `${interpolate(useCurrentFrame(), [0, CORPO_DOS_DADOS], [0, 100], travar)}%`, background: cor }} />
      </Sequence>
      <Sequence from={CORPO_DOS_DADOS}><FichaDaOferta ficha={p.ficha} nome={p.nome} imagem={p.imagem} cor={p.cor} codigo={p.codigo} direct={p.direct} /></Sequence>
      {p.audio ? <Audio src={staticFile(p.audio)} /> : null}
      {p.musica ? <Audio src={staticFile(p.musica)} volume={(fr) => musicaComFade(fr, total)} /> : null}
    </AbsoluteFill>
  );
};
