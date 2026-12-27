import assert from 'node:assert/strict';
import { test } from 'node:test';
import { normalizar } from '../src/categoria.ts';
import { lerConfig } from '../src/config.ts';
import { ehAparelhoDeGame } from '../src/eletronicos.ts';
import { destinosDaOferta, nichoDoCanal } from '../src/rotas.ts';

const CANAL = 'https://whatsapp.com/channel/TECHTECH1234';
const SEM_JOGO = ['Jogo Elden Ring Standard Edition - PlayStation 5 (Físico)', 'Shadow Labyrinth Ps5 Midia Fisica', 'Cadeira Gamer Ergonômica Reclinável', 'Mouse Pad Gamer Grande', 'Powera Capa Fina Para Nintendo Switch 2 Preto', 'Suporte Porta Controle Videogame Gamer Para Ps4', 'Tampa Botão Analógico Controle PS5'];
const APARELHOS = ['Console PlayStation 5 Slim 1TB', 'Nintendo Switch 2 256GB', 'Controle Sem Fio para PS4', 'Headset Gamer TGT Diver V2', 'Teclado Mecânico Gamer RGB', 'Monitor Gamer Samsung 24"'];

test('games: videogame, controle e periférico são aparelho; jogo, cadeira, capa, suporte e pecinha não', () => {
  for (const t of APARELHOS) assert.equal(ehAparelhoDeGame(normalizar(t)), true, t);
  for (const t of SEM_JOGO) assert.equal(ehAparelhoDeGame(normalizar(t)), false, t);
});

test('games: o aparelho vai para o canal de Eletrônicos só enquanto Games não tem canal próprio', () => {
  const c = lerConfig({ WHATSAPP_ATIVO: '1', WHATSAPP_ROTAS: `tech=${CANAL}` });
  const nicho = (titulo: string, categoria = 'games', config = c) => nichoDoCanal({ titulo, categoria }, config, 'whatsapp');
  assert.equal(nicho('Controle Sem Fio para PS4'), 'tech');
  assert.equal(nicho('Jogo Elden Ring PS5'), 'games');
  assert.equal(nicho('Controle Sem Fio para PS4', 'casa'), 'casa');
  assert.equal(nicho('Controle Sem Fio para PS4', 'games', lerConfig({ WHATSAPP_ATIVO: '1' })), 'games', 'sem canal de Eletrônicos, nada muda');
  assert.equal(nicho('Controle Sem Fio para PS4', 'games', lerConfig({ WHATSAPP_ATIVO: '1', WHATSAPP_ROTAS: `tech=${CANAL},games=https://whatsapp.com/channel/GAMEGAME1234` })), 'games');
  // Canal de Games só no Telegram: lá vai para ele, e no WhatsApp continua no de Eletrônicos.
  const soTelegram = lerConfig({ WHATSAPP_ATIVO: '1', WHATSAPP_ROTAS: `tech=${CANAL}`, ROTAS_TELEGRAM: 'games=@gamesteste' });
  const controle = { titulo: 'Controle Sem Fio para PS4', categoria: 'games' };
  assert.equal(nichoDoCanal(controle, soTelegram, 'whatsapp'), 'tech');
  assert.equal(nichoDoCanal(controle, soTelegram, 'telegram'), 'games');
  assert.ok(destinosDaOferta('games', soTelegram).includes('@gamesteste'));
});
