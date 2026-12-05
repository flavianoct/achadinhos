import React from 'react';
import { AbsoluteFill, Img, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig } from 'remotion';
import { FONTE, Logo, MARCA } from './marca';

/**
 * A tela final do Reel de um produto (REEL_FICHA_FINAL): a "ficha" da oferta, para quem chegou até o fim ter tudo num quadro só e poder
 * pausar: número da oferta, foto, nome, preço de agora (com o "de" riscado e o % quando são confiáveis), nota, vendas, frete, loja e
 * onde está o link (bio com o número, legenda/descrição, direct). Serve igual no Instagram, no Facebook e no YouTube Shorts.
 */
export const QUADROS_DA_FICHA = 135;

export type Ficha = { preco?: string; de?: string; desconto?: number; nota?: string; vendas?: string; frete?: boolean; loja?: string };

const foto = (src: string) => (/^(https?:|data:)/.test(src) ? src : staticFile(src));
const travar = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;
const caber = (s: string, base: number, largura: number) => Math.min(base, Math.floor(largura / (Math.max(1, s.length) * 0.78)));
const TEXTO = 'Arial, Helvetica, sans-serif';

export const FichaDaOferta: React.FC<{ ficha: Ficha; nome: string[]; imagem: string; cor: string; destaque?: string; codigo?: number; direct?: boolean }> = ({ ficha, nome, imagem, cor, destaque = MARCA.amarelo, codigo, direct }) => {
  const f = useCurrentFrame();
  const { fps } = useVideoConfig();
  const pop = (atraso: number, rigidez = 200) => spring({ frame: f - atraso, fps, config: { damping: 12, stiffness: rigidez } });
  const foto1 = pop(0, 170);
  const numero = pop(6);
  const preco = pop(14, 240);
  const provas = pop(22);
  const cta = pop(30);
  const pulsa = 1 + Math.sin(f / 6) * 0.02;
  const chips = [ficha.nota ? `★ ${ficha.nota}` : '', ficha.vendas ?? '', ficha.frete ? 'Frete grátis' : '', ficha.loja ?? ''].filter(Boolean);
  const linhaDoNome = nome.slice(0, 2).join(' ');
  return (
    <AbsoluteFill style={{ background: MARCA.fundo, overflow: 'hidden' }}>
      <AbsoluteFill style={{ background: `radial-gradient(ellipse 80% 45% at 50% 30%, ${cor}66 0%, transparent 70%), radial-gradient(ellipse 70% 35% at 50% 78%, ${destaque}22 0%, transparent 70%)` }} />
      <div style={{ position: 'absolute', top: 70, width: '100%', display: 'flex', justifyContent: 'center' }}><Logo altura={56} /></div>

      {/* O número da oferta, no topo: é o que a pessoa digita na página da bio */}
      {codigo ? (
        <div style={{ position: 'absolute', top: 170, width: '100%', display: 'flex', justifyContent: 'center', transform: `scale(${numero})` }}>
          <div style={{ padding: '12px 40px 14px', borderRadius: 26, background: destaque, color: MARCA.fundo, fontFamily: FONTE, fontWeight: 900, fontSize: 72, whiteSpace: 'nowrap', border: '5px solid #fff', boxShadow: '0 14px 34px rgba(0,0,0,.5)' }}>OFERTA Nº {codigo}</div>
        </div>
      ) : null}

      {/* A foto do produto */}
      <div style={{ position: 'absolute', top: codigo ? 320 : 230, left: 250, width: 580, height: 580, borderRadius: 40, background: '#fff', overflow: 'hidden', boxShadow: '0 30px 70px rgba(0,0,0,.6)', transform: `scale(${0.7 + foto1 * 0.3}) rotate(${(1 - foto1) * 6}deg)`, opacity: Math.min(1, foto1 * 2) }}>
        <Img src={foto(imagem)} style={{ width: '100%', height: '100%', objectFit: 'contain', transform: `scale(${1 + f * 0.0012})` }} />
        {ficha.desconto ? (
          <div style={{ position: 'absolute', top: 22, right: 22, padding: '8px 20px', borderRadius: 40, background: MARCA.vermelho, color: '#fff', fontFamily: FONTE, fontWeight: 900, fontSize: 48, transform: `rotate(6deg) scale(${preco})` }}>-{ficha.desconto}%</div>
        ) : null}
      </div>

      <div style={{ position: 'absolute', top: codigo ? 935 : 850, left: 60, right: 60, textAlign: 'center', fontFamily: FONTE, fontWeight: 900, fontSize: caber(linhaDoNome, 50, 960), color: '#fff', whiteSpace: 'nowrap', opacity: foto1 }}>{linhaDoNome}</div>

      {/* O preço de agora, grande, com o "de" riscado em cima */}
      {ficha.preco ? (
        <div style={{ position: 'absolute', top: codigo ? 1010 : 925, width: '100%', textAlign: 'center', transform: `scale(${preco})` }}>
          {ficha.de ? <div style={{ fontFamily: FONTE, fontWeight: 900, fontSize: 40, color: 'rgba(255,255,255,.65)', textDecoration: 'line-through', textDecorationColor: MARCA.vermelho, textDecorationThickness: 5 }}>de {ficha.de}</div> : null}
          <div style={{ fontFamily: FONTE, fontWeight: 900, fontSize: caber(`por ${ficha.preco}`, 120, 1000), lineHeight: 1.05, color: destaque, textShadow: '0 6px 22px rgba(0,0,0,.6)', whiteSpace: 'nowrap' }}>
            <span style={{ fontSize: '0.45em', color: '#fff' }}>por </span>{ficha.preco}
          </div>
        </div>
      ) : null}

      {/* Provas e loja */}
      {chips.length ? (
        <div style={{ position: 'absolute', top: codigo ? 1215 : 1130, left: 40, right: 40, display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: 12, opacity: provas, transform: `translateY(${(1 - provas) * 30}px)` }}>
          {chips.map((c, i) => (
            <div key={i} style={{ padding: '8px 22px', borderRadius: 30, background: 'rgba(255,255,255,.1)', border: `3px solid ${i === chips.length - 1 && ficha.loja ? '#fff' : destaque}`, color: '#fff', fontFamily: FONTE, fontWeight: 900, fontSize: chips.length > 3 ? 29 : 34, whiteSpace: 'nowrap' }}>{c}</div>
          ))}
        </div>
      ) : null}

      {/* Onde está o link */}
      <div style={{ position: 'absolute', top: codigo ? 1390 : 1310, left: 70, right: 70, borderRadius: 34, background: '#25D366', padding: '22px 20px 24px', textAlign: 'center', transform: `scale(${cta * pulsa})`, boxShadow: '0 16px 40px rgba(0,0,0,.5)' }}>
        <div style={{ fontFamily: FONTE, fontWeight: 900, fontSize: codigo ? 54 : 60, color: '#06210F', whiteSpace: 'nowrap' }}>{codigo ? `LINK NA BIO · DIGITE ${codigo}` : 'LINK NA BIO'}</div>
        <div style={{ fontFamily: TEXTO, fontWeight: 700, fontSize: 34, color: '#06210F', marginTop: 6 }}>ou no link da legenda / descrição</div>
      </div>
      {direct ? <div style={{ position: 'absolute', top: codigo ? 1590 : 1510, width: '100%', textAlign: 'center', fontFamily: FONTE, fontWeight: 900, fontSize: 40, color: destaque, opacity: cta }}>ou manda EU QUERO no direct</div> : null}
      <div style={{ position: 'absolute', left: 0, right: 0, top: 1680, display: 'flex', justifyContent: 'center', opacity: interpolate(f, [20, 35], [0, 1], travar) }}>
        <div style={{ padding: '8px 24px', borderRadius: 26, background: 'rgba(255,255,255,.08)', fontFamily: TEXTO, fontWeight: 700, fontSize: 26, color: 'rgba(255,255,255,.92)', whiteSpace: 'nowrap' }}>Publi · link de afiliado · preço conferido na hora do post, pode mudar</div>
      </div>
    </AbsoluteFill>
  );
};
