import React from 'react';
import { interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion';
import { FONTE, MARCA } from './marca';

/**
 * A frase de gancho dos primeiros 1,5 segundo: até 2 linhas grandes no alto da tela (abaixo da faixa do nome do perfil), a primeira em
 * branco e a segunda em amarelo, cada uma entrando com um "soco" de escala.
 */
export const Frase: React.FC<{ linhas?: string[]; y?: number; estilo?: 'tarja' | 'gigante' | 'etiqueta' | 'maquina'; destaque?: string }> = ({ linhas, y = 250, estilo = 'tarja', destaque = MARCA.amarelo }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  if (!linhas?.length) return null;
  const travar = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;
  return (
    <div style={{ position: 'absolute', left: 0, right: 0, top: y, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: estilo === 'gigante' ? 0 : 8 }}>
      {linhas.slice(0, 2).map((l, k) => {
        const entra = spring({ frame: frame - k * 5, fps, config: { damping: 9, stiffness: 260 } });
        const tamanho = Math.min(estilo === 'gigante' ? 128 : 104, Math.floor((estilo === 'gigante' ? 960 : 780) / (Math.max(1, l.length) * 0.66)));
        // Máquina de escrever: as letras aparecem uma a uma (a 2ª linha começa quando a 1ª termina).
        const inicio = k === 0 ? 0 : (linhas[0]?.length ?? 0) * 0.9;
        const texto = estilo === 'maquina' ? l.slice(0, Math.max(0, Math.floor((frame - inicio) / 0.9))) : l;
        const base: React.CSSProperties = { fontFamily: FONTE, fontWeight: 900, fontStyle: 'italic', fontSize: tamanho, lineHeight: 1.1, whiteSpace: 'nowrap' };
        const visual: React.CSSProperties =
          estilo === 'gigante'
            ? { color: k === 0 ? '#fff' : destaque, fontStyle: 'normal', WebkitTextStroke: `4px ${MARCA.fundo}`, paintOrder: 'stroke fill', textShadow: '0 10px 30px rgba(0,0,0,.6)', transform: `scale(${0.4 + entra * 0.6})` }
            : estilo === 'etiqueta'
              ? { padding: '8px 30px', borderRadius: 6, background: k === 0 ? '#fff' : destaque, color: MARCA.fundo, transform: `translateX(${(1 - entra) * (k === 0 ? -600 : 600)}px) rotate(${k === 0 ? -3 : 3}deg)`, boxShadow: '10px 10px 0 rgba(0,0,0,.55)' }
              : estilo === 'maquina'
                ? { padding: '6px 24px', background: 'rgba(14,14,16,.88)', color: k === 0 ? '#fff' : destaque, fontStyle: 'normal', borderLeft: `10px solid ${destaque}`, minHeight: tamanho * 1.1, opacity: frame >= inicio ? 1 : 0 }
                : { padding: '6px 28px', borderRadius: 18, background: k === 0 ? 'rgba(14,14,16,.82)' : destaque, color: k === 0 ? '#fff' : MARCA.fundo, transform: `scale(${0.4 + entra * 0.6}) rotate(${k === 0 ? -2 : 2}deg)`, opacity: interpolate(frame - k * 5, [0, 4], [0, 1], travar), boxShadow: '0 10px 30px rgba(0,0,0,.45)' };
        return (
          <div key={k} style={{ ...base, ...visual }}>
            {texto}
            {estilo === 'maquina' && texto.length < l.length && frame >= inicio ? <span style={{ opacity: Math.floor(frame / 4) % 2 ? 1 : 0.2 }}>▌</span> : null}
          </div>
        );
      })}
    </div>
  );
};
