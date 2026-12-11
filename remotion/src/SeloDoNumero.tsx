import React from 'react';
import { FONTE, MARCA } from './marca';

/**
 * O número da oferta, grande, na tela desde o primeiro quadro (também é o que aparece na capa): quem vê o vídeo não precisa chegar ao fim
 * nem abrir a legenda. Sem animação de entrada, de propósito.
 */
export const SeloDoNumero: React.FC<{ codigo: number; topo: number; escala?: number; alinhar?: 'centro' | 'esquerda' }> = ({ codigo, topo, escala = 1, alinhar = 'centro' }) => (
  <div style={{ position: 'absolute', top: topo, left: alinhar === 'esquerda' ? 44 : 0, right: 0, display: 'flex', justifyContent: alinhar === 'esquerda' ? 'flex-start' : 'center' }}>
    <div style={{ padding: `${16 * escala}px ${46 * escala}px ${18 * escala}px`, borderRadius: 34 * escala, background: MARCA.amarelo, color: MARCA.fundo, border: `${5 * escala}px solid #fff`, boxShadow: '0 16px 40px rgba(0,0,0,.5)', textAlign: 'center', fontFamily: FONTE, fontWeight: 900, whiteSpace: 'nowrap' }}>
      <div style={{ fontSize: 92 * escala, lineHeight: 1.05 }}>OFERTA Nº {codigo}</div>
      <div style={{ fontSize: 33 * escala, lineHeight: 1.2, marginTop: 6 * escala }}>DIGITE ESSE NÚMERO NO LINK DA BIO</div>
    </div>
  </div>
);
