import assert from 'node:assert/strict';
import { test } from 'node:test';
import { lerConfig } from '../src/config.ts';
import { ehVagaDeDados } from '../src/reel.ts';

test('REEL_DE_DADOS_POR_DIA espalha as vagas de dados no dia', () => {
  const vagas = Array.from({ length: 12 }, (_, i) => i).filter((i) => ehVagaDeDados(i, 4, 12));
  assert.deepEqual(vagas, [2, 5, 8, 11], '4 de 12: 3º, 6º, 9º e 12º Reels');
  assert.equal(Array.from({ length: 12 }, (_, i) => i).filter((i) => ehVagaDeDados(i, 0, 12)).length, 12, '0 = todos de dados');
  assert.equal(Array.from({ length: 4 }, (_, i) => i).filter((i) => ehVagaDeDados(i, 6, 4)).length, 4, 'mais que o total = todos');
});

test('REEL_DE_DADOS_POR_DIA é lido do ajustes', () => {
  assert.equal(lerConfig({ REEL_DE_DADOS: '1', REEL_DE_DADOS_POR_DIA: '4' } as NodeJS.ProcessEnv).reelFinal?.dadosPorDia, 4);
  assert.equal(lerConfig({ REEL_DE_DADOS: '1' } as NodeJS.ProcessEnv).reelFinal?.dadosPorDia, 0);
});
