import assert from 'node:assert/strict';
import { test } from 'node:test';
import { categoriaAtual, categorizar, nomeDoNicho, pontuarCategorias } from '../src/categoria.ts';
import { lerConfig, lerRotas } from '../src/config.ts';
import { Banco } from '../src/db.ts';
import { semRepetidos } from '../src/parecidos.ts';
import { montarNichos } from '../src/exportar.ts';
import { postarProxima } from '../src/pipeline.ts';
import { destinosDaOferta } from '../src/rotas.ts';
import { ErroTelegram, type Publicador } from '../src/telegram.ts';
import type { OfertaAvaliada } from '../src/types.ts';

const AGORA = new Date('2026-10-03T18:00:00Z');
const base = { TELEGRAM_BOT_TOKEN: '1:a', TELEGRAM_CHAT_ID: '@geral_canal', HORA_INICIO: '0', HORA_FIM: '24' };

function oferta(titulo: string, id = 'P1'): OfertaAvaliada {
  return { loja: 'shopee', idProduto: id, titulo, preco: 100, link: 'https://s/x', categoria: categorizar(titulo), pontos: 5 };
}

test('categorias: o que tem mais palavras do nicho vence, e título desconhecido fica em "geral"', () => {
  assert.equal(categorizar('Smartphone Xiaomi Redmi 13 128GB'), 'tech');
  assert.equal(categorizar('Relógio Smartwatch Bluetooth Ligações'), 'tech', 'duas palavras de tech contra uma de moda');
  assert.equal(categorizar('Relógio Masculino Aço Inox'), 'moda');
  assert.equal(categorizar('Tênis Corrida Masculino Amortecimento'), 'esporte', 'corrida (esporte) vale o mesmo que tênis (moda) e esporte vem antes');
  assert.equal(categorizar('Air Fryer 4L Antiaderente'), 'casa');
  assert.equal(categorizar('Whey Protein 900g Chocolate'), 'esporte');
  assert.equal(categorizar('Produto Qualquer Sem Palavra Conhecida'), 'geral');
  assert.equal(categorizar(''), 'geral');
  // Palavra dentro de outra não conta.
  assert.equal(categorizar('Sobremesa Gelada'), 'geral');
  assert.ok(pontuarCategorias('Fone Bluetooth').every((c) => c.pontos > 0));
  assert.equal(nomeDoNicho('tech'), 'Eletrônicos');
  assert.equal(nomeDoNicho('inventada'), 'inventada');
});

test('rotas: lê categoria=canal, ignora o que é inválido e avisa', () => {
  const r = lerRotas('tech=@canal_tech, moda=-1001234567, x=@canal_x, casa=abc, semigual', false);
  assert.deepEqual(r.porCategoria, { tech: '@canal_tech', moda: '-1001234567' });
  assert.equal(r.avisos.length, 3);
  assert.match(r.avisos.join('\n'), /categoria "x" não existe/);
  assert.match(r.avisos.join('\n'), /canal "abc" de "casa"/);
  assert.deepEqual(lerRotas('', false), { porCategoria: {}, tambemNoGeral: false, geralNichos: [], geralSem: [], limitePorDia: 0, limites: {}, geralLimites: {}, minimos: {}, minimoPadrao: 0, avisos: [] });
});

test('rotas: nicho com canal vai só para ele; sem rota vai ao geral; "também no geral" manda aos dois', () => {
  const c = lerConfig({ ...base, ROTAS_TELEGRAM: 'tech=@canal_tech' });
  assert.deepEqual(destinosDaOferta('tech', c), ['@canal_tech']);
  assert.deepEqual(destinosDaOferta('moda', c), ['@geral_canal']);
  assert.deepEqual(destinosDaOferta('tech', lerConfig({ ...base, ROTAS_TELEGRAM: 'tech=@canal_tech', ROTAS_TAMBEM_NO_GERAL: '1' })), ['@canal_tech', '@geral_canal']);
  assert.deepEqual(destinosDaOferta('tech', lerConfig({ ...base, ROTAS_TELEGRAM: 'tech=@geral_canal' })), ['@geral_canal'], 'rota igual ao geral não duplica');
});

test('canal geral: GERAL_NICHOS escolhe o que entra, GERAL_SEM_NICHOS tira; nicho com canal próprio não é afetado', () => {
  const so = lerConfig({ ...base, GERAL_NICHOS: 'tech, casa', ROTAS_TELEGRAM: 'moda=@canal_moda' });
  assert.deepEqual(destinosDaOferta('tech', so), ['@geral_canal']);
  assert.deepEqual(destinosDaOferta('pet', so), [], 'pet não tem canal e o geral não aceita');
  assert.deepEqual(destinosDaOferta('moda', so), ['@canal_moda']);
  const sem = lerConfig({ ...base, GERAL_SEM_NICHOS: 'bebe,pet', ROTAS_TELEGRAM: 'pet=@canal_pet', ROTAS_TAMBEM_NO_GERAL: '1' });
  assert.deepEqual(destinosDaOferta('bebe', sem), []);
  assert.deepEqual(destinosDaOferta('pet', sem), ['@canal_pet'], 'também-no-geral respeita o filtro do geral');
  assert.deepEqual(destinosDaOferta('casa', sem), ['@geral_canal']);
  assert.match(lerConfig({ ...base, GERAL_NICHOS: 'eletronicos' }).rotas.avisos[0], /GERAL_NICHOS: nicho "eletronicos" não existe/);
});

class Falso implements Publicador {
  enviados: Array<{ id: string; destino?: string }> = [];
  recusa = new Map<string, Error>();
  async publicar(o: OfertaAvaliada, destino?: string) {
    const erro = destino ? this.recusa.get(destino) : undefined;
    if (erro) throw erro;
    this.enviados.push({ id: o.idProduto, destino });
  }
}

test('envio: a oferta sai no canal do nicho e o histórico guarda a categoria e o canal', async () => {
  const banco = new Banco(':memory:');
  const c = lerConfig({ ...base, ROTAS_TELEGRAM: 'tech=@canal_tech' });
  const pub = new Falso();
  banco.enfileirar(oferta('Smartphone Xiaomi Redmi 13', 'A'), AGORA);
  const r = await postarProxima(pub, banco, c, AGORA);
  assert.ok(r.postou);
  assert.deepEqual(pub.enviados, [{ id: 'A', destino: '@canal_tech' }]);
  assert.deepEqual(banco.postsPorCategoria(1, AGORA), [{ categoria: 'tech', posts: 1 }]);
  banco.enfileirar(oferta('Camiseta Básica', 'B'), AGORA);
  await postarProxima(pub, banco, c, AGORA);
  assert.deepEqual(pub.enviados[1], { id: 'B', destino: '@geral_canal' });
});

test('envio: canal do nicho que recusa não perde a oferta, ela vai ao geral com aviso; erro de rede espera', async () => {
  const banco = new Banco(':memory:');
  const c = lerConfig({ ...base, ROTAS_TELEGRAM: 'tech=@canal_tech' });
  const pub = new Falso();
  pub.recusa.set('@canal_tech', new ErroTelegram('bot não é admin', true));
  banco.enfileirar(oferta('Smartphone Xiaomi Redmi 13', 'A'), AGORA);
  const r = await postarProxima(pub, banco, c, AGORA);
  assert.ok(r.postou);
  assert.deepEqual(pub.enviados, [{ id: 'A', destino: '@geral_canal' }]);
  assert.match((r as any).avisos[0], /recusou/);

  // Com o geral também na lista, a recusa não pode fazer a oferta sair duas vezes nele.
  const dois = new Falso();
  dois.recusa.set('@canal_tech', new ErroTelegram('bot não é admin', true));
  const banco2 = new Banco(':memory:');
  banco2.enfileirar(oferta('Smartphone Xiaomi Redmi 13', 'A'), AGORA);
  const rDois = await postarProxima(dois, banco2, lerConfig({ ...base, ROTAS_TELEGRAM: 'tech=@canal_tech', ROTAS_TAMBEM_NO_GERAL: '1' }), AGORA);
  assert.deepEqual(dois.enviados, [{ id: 'A', destino: '@geral_canal' }]);
  assert.match((rDois as any).avisos[0], /^canal @canal_tech recusou/, 'é este começo que vira o aviso para o dono');

  const rede = new Falso();
  rede.recusa.set('@canal_tech', new ErroTelegram('sem conexão', false));
  banco.enfileirar(oferta('Fone Bluetooth', 'C'), AGORA);
  const r2 = await postarProxima(rede, banco, c, AGORA);
  assert.equal(r2.postou, false);
  assert.equal(banco.tamanhoDaFila(), 1, 'fica na fila para a próxima rodada');
});

test('envio: oferta que não vai para canal nenhum sai da fila e a próxima é postada', async () => {
  const banco = new Banco(':memory:');
  const c = lerConfig({ ...base, GERAL_SEM_NICHOS: 'pet' });
  const pub = new Falso();
  banco.enfileirar({ ...oferta('Ração para Cães 15kg', 'PET'), pontos: 99 }, AGORA);
  banco.enfileirar(oferta('Air Fryer 4L', 'CASA'), AGORA);
  const r = await postarProxima(pub, banco, c, AGORA);
  assert.ok(r.postou);
  assert.deepEqual(pub.enviados, [{ id: 'CASA', destino: '@geral_canal' }]);
  assert.equal(banco.tamanhoDaFila(), 0, 'a de pet foi descartada');
  assert.deepEqual(await postarProxima(pub, banco, c, AGORA), { postou: false, motivo: 'fila vazia' });
});

test('painel: números por nicho juntam posts, fila e rotas', () => {
  const banco = new Banco(':memory:');
  const c = lerConfig({ ...base, ROTAS_TELEGRAM: 'tech=@canal_tech,beleza=-1001234567' });
  const a = oferta('Smartphone Xiaomi Redmi 13', 'A');
  banco.registrarPost(a, AGORA, '@canal_tech');
  banco.registrarPost(oferta('Fone Bluetooth', 'B'), new Date(AGORA.getTime() - 3 * 86_400_000), '@canal_tech');
  banco.guardarProduto(a, AGORA);
  banco.enfileirar(oferta('Camiseta Básica', 'C'), AGORA);
  const n = montarNichos(banco, c, AGORA);
  const tech = n.find((x) => x.chave === 'tech')!;
  assert.deepEqual({ h: tech.postsHoje, s: tech.posts7dias, r: tech.temRota, canal: tech.canal }, { h: 1, s: 2, r: true, canal: '@canal_tech' });
  assert.equal(n.find((x) => x.chave === 'moda')!.naFila, 1);
  const beleza = n.find((x) => x.chave === 'beleza')!;
  assert.equal(beleza.temRota, true);
  assert.equal(beleza.canal, undefined, 'ID numérico não vai para o arquivo público');
  assert.equal(n[0].chave, 'tech', 'ordenado pelo volume da semana');
  assert.ok(!n.some((x) => x.chave === 'pet'), 'nicho sem nada não aparece');
});

test('banco antigo sem a coluna "canal" é atualizado sem perder os posts', async () => {
  const { DatabaseSync } = await import('node:sqlite');
  const { mkdtempSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const arquivo = join(mkdtempSync(join(tmpdir(), 'bd-')), 'dados.db');
  const velho = new DatabaseSync(arquivo);
  velho.exec(`CREATE TABLE postados (id INTEGER PRIMARY KEY AUTOINCREMENT, loja TEXT NOT NULL, id_produto TEXT NOT NULL, titulo TEXT NOT NULL, categoria TEXT NOT NULL, preco REAL NOT NULL, dia TEXT NOT NULL, postado_em INTEGER NOT NULL)`);
  velho.prepare(`INSERT INTO postados (loja, id_produto, titulo, categoria, preco, dia, postado_em) VALUES ('shopee','Z','x','casa',10,'2026-10-03',?)`).run(AGORA.getTime());
  velho.close();
  const banco = new Banco(arquivo);
  assert.deepEqual(banco.postsPorCategoria(1, AGORA), [{ categoria: 'casa', posts: 1 }]);
  banco.registrarPost(oferta('Air Fryer', 'N'), AGORA, '@c');
  assert.equal(banco.postsNoDia(AGORA), 2);
  banco.fechar();
});

test('palavras dos nichos: NICHO_PALAVRAS_<NICHO> acrescenta palavras e "-palavra" tira', () => {
  assert.equal(categorizar('Quimono Feminino Estampado'), 'geral');
  assert.equal(categorizar('Relógio Masculino Aço'), 'moda');
  lerConfig({ NICHO_PALAVRAS_MODA: 'quimono, -relogio', NICHO_PALAVRAS_TECH: 'Relógio' });
  try {
    assert.equal(categorizar('Quimono Feminino Estampado'), 'moda');
    assert.equal(categorizar('Relógio Masculino Aço'), 'tech', 'relógio saiu de moda e entrou em tech, com acento ou sem');
  } finally {
    lerConfig({});
  }
  assert.equal(categorizar('Quimono Feminino Estampado'), 'geral', 'sem o ajuste volta ao padrão');
});

test('limite por nicho: nicho no teto do dia fica na fila e a próxima de outro nicho sai', async () => {
  const banco = new Banco(':memory:');
  const c = lerConfig({ ...base, NICHO_MAX_POR_DIA: '5', NICHO_LIMITES: 'tech=1, moda=x, inventado=2' });
  assert.equal(c.rotas.avisos.length, 2);
  const pub = new Falso();
  banco.enfileirar({ ...oferta('Smartphone Xiaomi', 'T1'), pontos: 90 }, AGORA);
  banco.enfileirar({ ...oferta('Fone Bluetooth', 'T2'), pontos: 80 }, AGORA);
  banco.enfileirar({ ...oferta('Air Fryer 4L', 'C1'), pontos: 10 }, AGORA);
  await postarProxima(pub, banco, c, AGORA);
  await postarProxima(pub, banco, c, AGORA);
  assert.deepEqual(pub.enviados.map((e) => e.id), ['T1', 'C1'], 'tech só 1 por dia');
  assert.deepEqual(await postarProxima(pub, banco, c, AGORA), { postou: false, motivo: 'nichos no limite' });
  assert.equal(banco.tamanhoDaFila(), 1, 'T2 continua na fila');
  const amanha = new Date(AGORA.getTime() + 86_400_000);
  banco.enfileirar(oferta('Smartphone Samsung', 'T3'), amanha);
  assert.ok((await postarProxima(pub, banco, c, amanha)).postou, 'no dia seguinte sai');
});

test('whatsapp por nicho: rotas viram destinos com nichos, o filtro do geral vai junto e a mensagem leva a categoria', async () => {
  const { montarWhatsapp } = await import('../src/exportar.ts');
  const c = lerConfig({ ...base, GERAL_SEM_NICHOS: 'pet', WHATSAPP_DESTINOS: 'https://chat.whatsapp.com/GERAL12345', WHATSAPP_ROTAS: 'moda=https://chat.whatsapp.com/MODA123456?s=x, bebe=https://chat.whatsapp.com/MODA123456, tech=http://ruim, xx=https://chat.whatsapp.com/ABCDEFGHIJ' });
  assert.equal(c.whatsapp.avisos.length, 2);
  const w = montarWhatsapp(c, [], AGORA);
  assert.deepEqual(w.geral, { nichos: [], sem: ['pet'] });
  assert.deepEqual(w.destinos, [
    { tipo: 'grupo', link: 'https://chat.whatsapp.com/GERAL12345' },
    { tipo: 'grupo', link: 'https://chat.whatsapp.com/MODA123456', nichos: ['moda', 'bebe'] },
  ]);

  // Pet sem canal no Telegram (o geral recusa), mas com grupo de WhatsApp: vai só para o WhatsApp.
  const banco = new Banco(':memory:');
  const soZap = lerConfig({ ...base, GERAL_SEM_NICHOS: 'pet', WHATSAPP_ROTAS: 'pet=https://chat.whatsapp.com/PETPET1234' });
  const pub = new Falso();
  banco.enfileirar(oferta('Ração para Cães 15kg', 'PET'), AGORA);
  const r = await postarProxima(pub, banco, soZap, AGORA);
  assert.ok(r.postou);
  assert.deepEqual(pub.enviados, [], 'nada no Telegram');
  const msgs = banco.mensagensDoWhatsapp(12, AGORA);
  assert.equal(msgs.length, 1);
  assert.equal(msgs[0].categoria, 'pet');
});

test('configurar: a página sai com a lista de nichos embutida e o painel tem o link para ela', async () => {
  const { paginaDeConfigurar, PAGINA_DO_PAINEL } = await import('../src/exportar.ts');
  const html = paginaDeConfigurar();
  assert.ok(!html.includes('/*NICHOS*/'));
  assert.match(html, /const NICHOS = \[\{"chave":"tech","nome":"Eletrônicos"/);
  assert.match(PAGINA_DO_PAINEL, /configurar\.html/);
});

// ───────────── cada nicho com a sua configuração ─────────────

const GRUPO_DE_PETS = 'https://chat.whatsapp.com/KJi6FhpMfda0s0phA5W3Y3';

test('nichos: cada nicho tem o seu corte de qualidade, e o nicho pequeno tem corte menor por padrão', async () => {
  const { lerConfig } = await import('../src/config.ts');
  const { pontosMinimosDoNicho } = await import('../src/rotas.ts');
  const c = lerConfig({ PONTOS_MINIMOS: '58' });
  assert.equal(pontosMinimosDoNicho('tech', c), 58, 'nicho grande usa o corte de todos');
  assert.equal(pontosMinimosDoNicho('pet', c), 48);
  assert.equal(pontosMinimosDoNicho('bebe', c), 48);
  assert.equal(pontosMinimosDoNicho('games', c), 52);
  // O dono troca tudo: só o que ele escrever vale (vazio = todos com o corte geral).
  const dono = lerConfig({ PONTOS_MINIMOS: '58', NICHO_PONTOS_MINIMOS: 'pet=40,moda=65' });
  assert.equal(pontosMinimosDoNicho('pet', dono), 40);
  assert.equal(pontosMinimosDoNicho('moda', dono), 65);
  assert.equal(pontosMinimosDoNicho('bebe', dono), 58);
  assert.equal(pontosMinimosDoNicho('pet', lerConfig({ PONTOS_MINIMOS: '58', NICHO_PONTOS_MINIMOS: '' })), 58);
  // Erro de digitação vira aviso, e não derruba nada.
  const ruim = lerConfig({ NICHO_PONTOS_MINIMOS: 'xyz=3,pet=abc,moda=60' });
  assert.equal(ruim.rotas.avisos.filter((a) => a.startsWith('NICHO_PONTOS_MINIMOS')).length, 2);
  assert.equal(ruim.filtro.pontosPorNicho.moda, 60);
});

test('nichos: nicho com canal ou grupo próprio ganha mínimo diário, e o mínimo é distribuído ao longo do dia', async () => {
  const { lerConfig, nichosComDestino } = await import('../src/config.ts');
  const { minimoDoNicho, nichosAbaixoDaMeta, nichoTemDestinoProprio } = await import('../src/rotas.ts');
  const c = lerConfig({ WHATSAPP_ROTAS: `pet=${GRUPO_DE_PETS}`, ROTAS_TELEGRAM: 'tech=@canaltech', HORA_INICIO: '8', HORA_FIM: '22' });
  assert.deepEqual(nichosComDestino(c).sort(), ['pet', 'tech']);
  assert.equal(nichoTemDestinoProprio('pet', c), true);
  assert.equal(nichoTemDestinoProprio('moda', c), false);
  assert.equal(minimoDoNicho('pet', c), 6, 'o padrão vale para quem tem destino próprio');
  assert.equal(minimoDoNicho('moda', c), 0, 'sem destino próprio, sem mínimo');
  const comMinimos = lerConfig({ WHATSAPP_ROTAS: `pet=${GRUPO_DE_PETS}`, NICHO_MINIMOS: 'pet=10,moda=14', HORA_INICIO: '8', HORA_FIM: '22' });
  assert.equal(minimoDoNicho('pet', comMinimos), 10);
  assert.equal(minimoDoNicho('moda', comMinimos), 14);
  // Às 15h já passaram 8 das 14 horas: meta do pet = 6 (10 x 8/14, arredondado para cima), meta da moda = 8.
  assert.deepEqual(nichosAbaixoDaMeta([{ categoria: 'moda', posts: 2 }], comMinimos, 15), ['moda', 'pet'], 'o mais atrasado vem primeiro');
  assert.deepEqual(nichosAbaixoDaMeta([{ categoria: 'moda', posts: 8 }, { categoria: 'pet', posts: 6 }], comMinimos, 15), [], 'meta cumprida');
  // De manhã a meta é pequena: o nicho não gasta o mínimo todo cedo.
  assert.deepEqual(nichosAbaixoDaMeta([{ categoria: 'pet', posts: 1 }], comMinimos, 8), ['moda'], 'às 8h a meta é 1 post: o pet já cumpriu, a moda não');
  assert.deepEqual(nichosAbaixoDaMeta([], comMinimos, 22), ['moda', 'pet'], 'no fim do dia a meta é o mínimo inteiro');
});

test('buscas: todos os nichos entram no rodízio da Shopee, e os nichos com grupo próprio ganham uma busca extra por rodada', async () => {
  const { BUSCAS_POR_NICHO, BUSCAS_PADRAO, buscasIntercaladas, planoDeBuscas } = await import('../src/fontes/shopee.ts');
  assert.deepEqual(Object.keys(BUSCAS_POR_NICHO).sort(), ['bebe', 'beleza', 'casa', 'esporte', 'ferramentas', 'games', 'impressao3d', 'moda', 'pet', 'tech']);
  assert.deepEqual(buscasIntercaladas(), BUSCAS_PADRAO);
  assert.equal(new Set(BUSCAS_PADRAO).size, BUSCAS_PADRAO.length, 'sem busca repetida');
  // Num ciclo inteiro do rodízio, cada nicho é lido.
  const vistas = new Set<string>();
  for (let turno = 0; turno < Math.ceil(BUSCAS_PADRAO.length / 2); turno++) for (const b of planoDeBuscas([], 2, [], 0, turno)) vistas.add(b);
  for (const [nicho, termos] of Object.entries(BUSCAS_POR_NICHO)) {
    if (nicho === 'impressao3d') assert.ok(!termos.some((t) => vistas.has(t)), 'impressão 3D fica fora do rodízio geral (só com grupo próprio)');
    else assert.ok(termos.some((t) => vistas.has(t)), `o nicho ${nicho} é lido no ciclo`);
  }
  // Com grupo de pets, todo turno traz uma busca de pet, e os termos de pet giram.
  const dePet = new Set(BUSCAS_POR_NICHO.pet);
  const termosDePet = new Set<string>();
  for (let turno = 0; turno < 12; turno++) {
    const plano = planoDeBuscas([], 2, ['pet'], 1, turno);
    const achados = plano.filter((b) => dePet.has(b));
    assert.ok(achados.length >= 1, `turno ${turno}: tem busca de pet`);
    assert.equal(new Set(plano).size, plano.length, 'sem busca repetida no turno');
    achados.forEach((a) => termosDePet.add(a));
  }
  assert.ok(termosDePet.size >= 4, 'os termos de pet giram');
  assert.ok(BUSCAS_POR_NICHO.pet!.length >= 20, 'pet tem buscas variadas (o grupo posta muito por dia)');
  for (const t of BUSCAS_POR_NICHO.pet!) assert.equal(categorizar(t), 'pet', `a busca "${t}" traz produto de pet`);
  // O dono manda: com SHOPEE_PALAVRAS, só as palavras dele.
  assert.deepEqual(planoDeBuscas(['a', 'b', 'c'], 2, ['pet'], 1, 0), ['a', 'b']);
});

test('mercado livre: as categorias padrão cobrem todos os nichos, inclusive pet, bebê, moda e ferramentas', async () => {
  const { lerConfig } = await import('../src/config.ts');
  const ids = lerConfig({}).ml.categorias;
  for (const [id, nicho] of [['MLB1071', 'pet'], ['MLB1384', 'bebê'], ['MLB1430', 'moda'], ['MLB263532', 'ferramentas']] as const) assert.ok(ids.includes(id), `${nicho} (${id})`);
});

// ───────────── Shopee e Mercado Livre por categoria, organizados por nicho ─────────────

test('nichos: cada nicho tem categorias na Shopee e no Mercado Livre, sem repetir categoria', async () => {
  const { CATEGORIAS_SHOPEE, CATEGORIAS_ML, NICHOS_DAS_LOJAS, categoriasShopeeDosNichos, categoriasMlDosNichos } = await import('../src/nichos.ts');
  for (const n of NICHOS_DAS_LOJAS) {
    if (n === 'impressao3d') continue; // só por busca: as lojas não têm categoria própria de impressão 3D
    assert.ok(CATEGORIAS_SHOPEE[n]?.length, `${n}: tem categoria na Shopee`);
    assert.ok(CATEGORIAS_ML[n]?.length, `${n}: tem categoria no Mercado Livre`);
  }
  assert.deepEqual(categoriasShopeeDosNichos(['pet']).map((c) => c.id), [11059991]);
  const todas = categoriasShopeeDosNichos(NICHOS_DAS_LOJAS);
  assert.equal(new Set(todas.map((c) => c.id)).size, todas.length, 'sem categoria repetida');
  assert.equal(todas.find((c) => c.id === 11059983)!.nicho, 'casa', 'Home & Construction fica com o primeiro nicho que a cita');
  assert.deepEqual(categoriasShopeeDosNichos(['ferramentas']).map((c) => c.id), [11059983], 'sozinho, o nicho ferramentas fica com ela');
  assert.deepEqual(categoriasMlDosNichos(['pet', 'bebe']), ['MLB1071', 'MLB1384']);
  assert.equal(categoriasMlDosNichos(NICHOS_DAS_LOJAS).length, 12);
});

test('nichos: NICHOS_ATIVOS escolhe os nichos que o robô puxa, nas duas lojas', async () => {
  const { lerConfig } = await import('../src/config.ts');
  const todos = lerConfig({});
  assert.deepEqual(todos.filtro.nichosAtivos, []);
  assert.equal(todos.shopee.categorias.length, 22, 'sem restrição, todas as categorias dos nichos');
  assert.equal(todos.ml.categorias.length, 12);
  const pet = lerConfig({ NICHOS_ATIVOS: 'pet' });
  assert.deepEqual(pet.filtro.nichosAtivos, ['pet']);
  assert.deepEqual(pet.shopee.categorias.map((c) => c.id), [11059991]);
  assert.deepEqual(pet.ml.categorias, ['MLB1071']);
  const dois = lerConfig({ NICHOS_ATIVOS: 'Pet, bebe' });
  assert.deepEqual(dois.filtro.nichosAtivos, ['pet', 'bebe']);
  assert.deepEqual(dois.ml.categorias, ['MLB1071', 'MLB1384']);
  // A lista própria do dono para o Mercado Livre manda.
  assert.deepEqual(lerConfig({ NICHOS_ATIVOS: 'pet', ML_CATEGORIAS: 'MLB1000' }).ml.categorias, ['MLB1000']);
  // Nicho que não existe vira aviso e não derruba nada.
  const ruim = lerConfig({ NICHOS_ATIVOS: 'pet,carros' });
  assert.deepEqual(ruim.filtro.nichosAtivos, ['pet']);
  assert.ok(ruim.rotas.avisos.some((a) => a.startsWith('NICHOS_ATIVOS') && a.includes('carros')));
});

test('shopee: o rodízio de categorias visita todos os nichos, e os nichos com grupo próprio ganham uma categoria extra', async () => {
  const { planoDeCategorias } = await import('../src/fontes/shopee.ts');
  const { categoriasShopeeDosNichos, NICHOS_DAS_LOJAS } = await import('../src/nichos.ts');
  const todas = categoriasShopeeDosNichos(NICHOS_DAS_LOJAS);
  const vistas = new Set<number>();
  for (let turno = 0; turno < 8; turno++) for (const c of planoDeCategorias(todas, 3, [], 0, turno)) vistas.add(c.id);
  assert.equal(vistas.size, todas.length, 'em um ciclo, todas as categorias foram lidas');
  assert.equal(new Set(planoDeCategorias(todas, 3, [], 0, 0).map((c) => c.nicho)).size, 3, 'o rodízio intercala os nichos (não lê 3 de moda seguidas)');
  for (let turno = 0; turno < 10; turno++) {
    const plano = planoDeCategorias(todas, 3, ['pet'], 1, turno);
    assert.ok(plano.some((c) => c.nicho === 'pet'), `turno ${turno}: a categoria de pets é lida`);
    assert.equal(new Set(plano.map((c) => c.id)).size, plano.length, 'sem categoria repetida no turno');
  }
  assert.deepEqual(planoDeCategorias([], 3, ['pet'], 1, 0), []);
  assert.deepEqual(planoDeCategorias(todas, 0, [], 0, 0), []);
  assert.deepEqual(planoDeCategorias(categoriasShopeeDosNichos(['pet']), 3, ['pet'], 1, 5).map((c) => c.id), [11059991]);
});

const itemDaShopee = (id: number) => ({ itemId: id, productName: `Produto ${id}`, offerLink: `https://s/${id}`, priceMin: '50' });
const respostaDaShopee = (nodes: unknown[]) => new Response(JSON.stringify({ data: { productOfferV2: { nodes, pageInfo: { hasNextPage: false } } } }), { status: 200 });

test('shopee: lê por categoria (productCatId, mais vendidos) e, com NICHOS_ATIVOS, pula o ranking geral', async () => {
  const { FonteShopee } = await import('../src/fontes/shopee.ts');
  const { categoriasShopeeDosNichos } = await import('../src/nichos.ts');
  const consultas: string[] = [];
  const fetchFalso = (async (_url: any, init: any) => {
    const q = JSON.parse(init.body).query as string;
    consultas.push(q);
    return respostaDaShopee(q.includes('productCatId: 11059991') ? [itemDaShopee(1), itemDaShopee(2)] : [itemDaShopee(3)]);
  }) as typeof fetch;

  const so = new FonteShopee({ appId: 'A', secret: 'S', categorias: categoriasShopeeDosNichos(['pet']), categoriasPorRodada: 1, nichosAtivos: ['pet'], buscasPorRodada: 0 }, fetchFalso);
  const ofertas = await so.coletar();
  assert.deepEqual(ofertas.map((o) => o.idProduto).sort(), ['1', '2']);
  assert.ok(consultas.some((q) => q.includes('productCatId: 11059991') && q.includes('sortType: 2')), 'a categoria de pets, pelos mais vendidos');
  assert.ok(!consultas.some((q) => q.includes('listType')), 'sem o ranking geral, que mistura todos os nichos');

  consultas.length = 0;
  const geral = new FonteShopee({ appId: 'A', secret: 'S', categorias: categoriasShopeeDosNichos(['pet']), categoriasPorRodada: 1, buscasPorRodada: 0 }, fetchFalso);
  await geral.coletar();
  assert.ok(consultas.some((q) => q.includes('listType: 2')), 'sem restrição, o ranking geral continua');
  assert.ok(consultas.some((q) => q.includes('productCatId')), 'e as categorias também');
});

test('shopee: categoria vazia ou com erro é substituída por uma busca do mesmo nicho, e a rodada continua', async () => {
  const { FonteShopee, BUSCAS_POR_NICHO } = await import('../src/fontes/shopee.ts');
  const { categoriasShopeeDosNichos } = await import('../src/nichos.ts');
  const opcoes = { appId: 'A', secret: 'S', categorias: categoriasShopeeDosNichos(['pet']), categoriasPorRodada: 1, nichosAtivos: ['pet'], buscasPorRodada: 0 };

  const consultas: string[] = [];
  const vazia = (async (_url: any, init: any) => {
    const q = JSON.parse(init.body).query as string;
    consultas.push(q);
    return respostaDaShopee(q.includes('keyword') ? [itemDaShopee(7)] : []);
  }) as typeof fetch;
  const ofertas = await new FonteShopee(opcoes, vazia).coletar();
  assert.deepEqual(ofertas.map((o) => o.idProduto), ['7']);
  const busca = consultas.find((q) => q.includes('keyword'))!;
  assert.ok(BUSCAS_POR_NICHO.pet!.some((t) => busca.includes(JSON.stringify(t))), 'a busca é de pet');

  // Erro na categoria: segue para a busca. Se nada foi coletado, o erro sobe (para a rodada avisar que a Shopee falhou).
  const comErro = (async (_url: any, init: any) => {
    const q = JSON.parse(init.body).query as string;
    if (q.includes('productCatId')) return new Response(JSON.stringify({ errors: [{ message: 'categoria inválida', extensions: { code: 10000 } }] }), { status: 200 });
    return respostaDaShopee([itemDaShopee(8)]);
  }) as typeof fetch;
  assert.deepEqual((await new FonteShopee(opcoes, comErro).coletar()).map((o) => o.idProduto), ['8']);
  const tudoErro = (async () => new Response(JSON.stringify({ errors: [{ message: 'fora do ar', extensions: { code: 10000 } }] }), { status: 200 })) as typeof fetch;
  await assert.rejects(() => new FonteShopee({ ...opcoes, esperaDaNovaTentativaMs: 0 }, tudoErro).coletar(), /Shopee/);
});

test('shopee: um "System Error" numa busca não para as buscas seguintes (as dos nichos vêm no fim); tenta de novo uma vez', async () => {
  const { FonteShopee } = await import('../src/fontes/shopee.ts');
  const palavras = ['a', 'b', 'c', 'd'];
  const tentativas = new Map<string, number>();
  // "a" falha sempre; "b" falha só na primeira tentativa; "c" e "d" respondem.
  const f = (async (_url: any, init: any) => {
    const q = JSON.parse(init.body).query as string;
    const termo = /keyword: "(\w)"/.exec(q)?.[1];
    if (!termo) return respostaDaShopee([]);
    const n = (tentativas.get(termo) ?? 0) + 1;
    tentativas.set(termo, n);
    if (termo === 'a' || (termo === 'b' && n === 1)) return new Response(JSON.stringify({ errors: [{ message: 'System Error', extensions: { code: 10000 } }] }), { status: 200 });
    return respostaDaShopee([itemDaShopee({ b: 2, c: 3, d: 4 }[termo]!)]);
  }) as typeof fetch;
  const ofertas = await new FonteShopee({ appId: 'A', secret: 'S', palavras, buscasPorRodada: 4, paginas: 1, nichosAtivos: ['x'], esperaDaNovaTentativaMs: 0 }, f).coletar();
  assert.deepEqual(ofertas.map((o) => o.idProduto).sort(), ['2', '3', '4']);
  assert.equal(tentativas.get('a'), 2, 'a busca que falhou foi tentada de novo uma vez');
  // Três buscas seguidas falhando: desiste das restantes.
  const caiu = (async (_url: any, init: any) => {
    const q = JSON.parse(init.body).query as string;
    if (q.includes('"e"')) return respostaDaShopee([itemDaShopee(5)]);
    return new Response(JSON.stringify({ errors: [{ message: 'System Error', extensions: { code: 10000 } }] }), { status: 200 });
  }) as typeof fetch;
  await assert.rejects(() => new FonteShopee({ appId: 'A', secret: 'S', palavras: ['a', 'b', 'c', 'e'], buscasPorRodada: 4, paginas: 1, nichosAtivos: ['x'], esperaDaNovaTentativaMs: 0 }, caiu).coletar(), /Shopee/);
});

test('geral: um nicho com canal próprio manda ao geral só a cota do dia (GERAL_LIMITES); o resto vai só para o dele', async () => {
  const banco = new Banco(':memory:');
  const c = lerConfig({ ...base, ROTAS_TELEGRAM: 'pet=@canal_pet', ROTAS_TAMBEM_NO_GERAL: '1', GERAL_LIMITES: 'pet=2, inventado=3', PARECIDOS_HORAS: '0' });
  assert.equal(c.rotas.geralLimites.pet, 2);
  assert.match(c.rotas.avisos.join('\n'), /GERAL_LIMITES: nicho "inventado" não existe/);
  const pub = new Falso();
  for (const [id, t] of [['A', 'Cama para Cachorro Pet Lavável G'], ['B', 'Ração para Gatos Premium 10kg'], ['C', 'Coleira Antipulgas para Cachorro'], ['D', 'Arranhador para Gato Torre']]) banco.enfileirar(oferta(t!, id!), AGORA);
  for (let i = 0; i < 4; i++) await postarProxima(pub, banco, c, AGORA);
  assert.equal(pub.enviados.filter((e) => e.destino === '@canal_pet').length, 4, 'o canal de pets recebe todos');
  assert.equal(pub.enviados.filter((e) => e.destino === '@geral_canal').length, 2, 'o geral recebe só dois');
  assert.equal(banco.postsNoGeralHoje('pet', AGORA), 2);
  // Sem a cota (0 ou sem a linha) o geral recebe todos.
  assert.deepEqual(destinosDaOferta('pet', lerConfig({ ...base, ROTAS_TELEGRAM: 'pet=@canal_pet', ROTAS_TAMBEM_NO_GERAL: '1' })), ['@canal_pet', '@geral_canal']);
  assert.deepEqual(destinosDaOferta('pet', c, true), ['@canal_pet']);
  // Nicho sem destino próprio não tem cota: não há outro lugar para ele ir.
  const sozinho = lerConfig({ ...base, GERAL_LIMITES: 'tech=1' });
  banco.enfileirar(oferta('Smartphone Xiaomi Redmi 13', 'T1'), AGORA);
  banco.enfileirar(oferta('Fone Bluetooth Sem Fio', 'T2'), AGORA);
  const p2 = new Falso();
  await postarProxima(p2, banco, sozinho, AGORA);
  await postarProxima(p2, banco, sozinho, AGORA);
  assert.equal(p2.enviados.filter((e) => e.destino === '@geral_canal' || e.destino === undefined).length, 2);
});

test('enviador: mensagem "só do nicho" não vai para o destino geral, mas vai para o grupo do nicho', async () => {
  const { destinoAceita } = await import('../enviador/logica.mjs');
  assert.equal(destinoAceita({ jid: 'g' }, 'pet', {}, true), false);
  assert.equal(destinoAceita({ jid: 'g' }, 'pet', {}, false), true);
  assert.equal(destinoAceita({ jid: 'p', nichos: ['pet'] }, 'pet', {}, true), true);
});

test('geral: a cota do nicho no geral cresce ao longo do dia, para os anúncios saírem espalhados', async () => {
  const { cotaDoGeralAgora } = await import('../src/rotas.ts');
  const c = lerConfig({ ...base, HORA_INICIO: '7', HORA_FIM: '23' });
  assert.equal(cotaDoGeralAgora(2, c, 7), 1, 'de manhã, só um');
  assert.equal(cotaDoGeralAgora(2, c, 12), 1);
  assert.equal(cotaDoGeralAgora(2, c, 16), 2, 'à tarde, o segundo');
  assert.equal(cotaDoGeralAgora(2, c, 22), 2, 'nunca passa do limite do dia');
});

test('lojas: o Mercado Livre puxa a maior parte dos posts (LOJA_PROPORCAO) e a Shopee entra com a dela', async () => {
  const { lojaParaEvitar } = await import('../src/rotas.ts');
  const c = lerConfig({ ...base, LOJA_PROPORCAO: 'mercadolivre=65, shopee=35, amazon=9, shopee=x' });
  assert.deepEqual(c.ritmo.proporcaoDasLojas, { mercadolivre: 65, shopee: 35 });
  // Shopee acima da fatia nos últimos posts: evita a Shopee. Mercado Livre acima: evita o Mercado Livre.
  assert.equal(lojaParaEvitar(['shopee', 'shopee', 'mercadolivre', 'shopee'], 'shopee', c), 'shopee');
  assert.equal(lojaParaEvitar(['mercadolivre', 'mercadolivre', 'mercadolivre', 'mercadolivre'], 'mercadolivre', c), 'mercadolivre');
  // Em 20 posts na proporção certa (13 e 7), a Shopee ainda cabe um pouco: não evita a Shopee.
  const certo = [...Array(13).fill('mercadolivre'), ...Array(7).fill('shopee')] as string[];
  assert.notEqual(lojaParaEvitar(certo, 'mercadolivre', c), 'shopee');
  // Sem a proporção, vale a regra antiga: evita a loja da última oferta.
  assert.equal(lojaParaEvitar(['shopee'], 'shopee', lerConfig(base)), 'shopee');
  assert.equal(lojaParaEvitar([], undefined, c), undefined);

  // Na fila: com a Shopee na frente do ranking, o Mercado Livre ainda é escolhido quando ele está abaixo da fatia.
  const banco = new Banco(':memory:');
  const ml = { ...oferta('Smartphone Xiaomi Redmi 13', 'M1'), loja: 'mercadolivre' as const, pontos: 60 };
  const sp = { ...oferta('Camiseta Básica Algodão', 'S1'), loja: 'shopee' as const, pontos: 90 };
  for (const o of [sp, ml]) banco.enfileirar(o, AGORA);
  for (let i = 0; i < 6; i++) banco.registrarPost({ ...sp, idProduto: `x${i}` }, AGORA);
  const pub = new Falso();
  await postarProxima(pub, banco, lerConfig({ ...base, LOJA_PROPORCAO: 'mercadolivre=65,shopee=35' }), AGORA);
  assert.equal(pub.enviados[0]!.id, 'M1');
});

test('filtro: a Shopee exige mais vendas (SHOPEE_VENDAS_MINIMAS), o Mercado Livre segue o mínimo de todos', async () => {
  const { avaliar } = await import('../src/filtro.ts');
  const c = lerConfig({ ...base, VENDAS_MINIMAS: '50', SHOPEE_VENDAS_MINIMAS: '1000' });
  const banco = new Banco(':memory:');
  const o = { loja: 'shopee' as const, idProduto: 'V1', titulo: 'Fone Bluetooth Sem Fio Premium', preco: 80, precoOriginal: 200, link: 'https://s/v', vendas: 400, nota: 4.8 };
  // Nota 4,5 com 400 vendas: abaixo do mínimo da Shopee e sem nota excelente, então é recusada.
  assert.deepEqual(avaliar({ ...o, nota: 4.5 }, banco, c, AGORA), { aprovada: false, motivo: 'poucas vendas' });
  // Nota excelente (4,8+) passa com poucas vendas (produto caro vende pouco), desde que tenha o mínimo de prova (150).
  assert.equal(avaliar(o, banco, c, AGORA).aprovada, true);
  assert.deepEqual(avaliar({ ...o, vendas: 100 }, banco, c, AGORA), { aprovada: false, motivo: 'poucas vendas' });
  assert.equal(avaliar({ ...o, nota: 4.5, vendas: 4000 }, banco, c, AGORA).aprovada, true);
  assert.equal(avaliar({ ...o, loja: 'mercadolivre', vendas: 400 }, banco, c, AGORA).aprovada, true);
});

test('nicho atrás do mínimo não tira as vagas do geral: o post só do grupo sai a mais e o limite do dia não conta', async () => {
  const banco = new Banco(':memory:');
  // pet tem grupo de WhatsApp, cota de 0 no geral hoje (GERAL_LIMITES=pet=1 e já usada) e mínimo alto: sempre passa na frente.
  const c = lerConfig({ ...base, WHATSAPP_ATIVO: '1', WHATSAPP_ROTAS: 'pet=https://chat.whatsapp.com/KJi6FhpMfda0s0phA5W3Y3', GERAL_LIMITES: 'pet=1', NICHO_MINIMOS: 'pet=48', MAX_POSTS_POR_DIA: '2' });
  const pub = new Falso();
  banco.registrarPost({ ...oferta('Cama Macia Pet Tamanho G', 'JA'), categoria: 'pet' }, AGORA, '@geral_canal', true);
  banco.enfileirar({ ...oferta('Ração para Cães 15kg', 'PET1'), pontos: 99 }, AGORA);
  banco.enfileirar({ ...oferta('Coleira para Cães', 'PET2'), pontos: 98 }, AGORA);
  banco.enfileirar(oferta('Air Fryer 4L', 'CASA'), AGORA);
  // Sem restrição, o pet passa na frente e só vai para o grupo (sem Telegram).
  const a = await postarProxima(pub, banco, c, AGORA);
  assert.ok(a.postou && a.canais.length === 0 && a.oferta.categoria === 'pet');
  // Pedindo só o que vale para o geral, o pet fica de fora e a casa sai no canal geral.
  const b = await postarProxima(pub, banco, c, AGORA, undefined, true);
  assert.ok(b.postou);
  assert.deepEqual(pub.enviados, [{ id: 'CASA', destino: '@geral_canal' }]);
  // O limite do dia (2) só conta o que foi para o geral: já tem 2 (a de antes e a casa), então para; o pet só-de-grupo não pesou.
  assert.equal(banco.postsNoGeralNoDia(AGORA), 2);
  assert.deepEqual(await postarProxima(pub, banco, c, AGORA), { postou: false, motivo: 'limite diário' });
  assert.equal(banco.postsNoDia(AGORA), 3);
});

test('categoria: produtos que caíam em "geral" agora vão para o nicho certo, sem confundir pet com casa nem perfume com roupa', async () => {
  const { categorizar } = await import('../src/categoria.ts');
  const casos: Array<[string, string]> = [
    ['Gravata Masculina Premium Tradicional Padrinhos Casamento', 'moda'],
    ['Boné Ny New York Masculino Unissex', 'moda'],
    ['Mala de Bordo Rígida Bege para Viagem', 'moda'],
    ['Prancha Alisadora de Cabelo Bivolt', 'beleza'],
    ['Gloss Labial Hydra Cor 01', 'beleza'],
    ['Bola de Vôlei Oficial Ultra Soft', 'esporte'],
    ['Babador de Silicone Pega Migalhas', 'bebe'],
    ['Nobreak Senoidal 1200VA Bivolt', 'tech'],
    ['Cama Colchonete Almofada para Cachorro ou Gato Pet', 'pet'],
    ['Gaiola Viveiro para Calopsitas e Periquito', 'pet'],
    ['Kit Body Splash Masculino 2x200ml', 'beleza'],
    ['Sanduicheira Grill 2 em 1 Elétrica, Mixto Quente e Outros Petiscos', 'casa'],
    ['Kit 3 Pares Meias Esportivas', 'moda'],
  ];
  for (const [titulo, nicho] of casos) assert.equal(categorizar(titulo), nicho, titulo);
});

test('febre: o produto cujas vendas sobem mais por dia ganha pontos, e a Shopee ganha uma vez e meia', async () => {
  const { avaliar } = await import('../src/filtro.ts');
  const c = lerConfig({ ...base, VENDAS_MINIMAS: '50', SHOPEE_VENDAS_MINIMAS: '50' });
  const dia = (n: number) => new Date(AGORA.getTime() - n * 86_400_000);
  const banco = new Banco(':memory:');
  const so = (loja: 'shopee' | 'mercadolivre', id: string, vendas: number) => ({ loja, idProduto: id, titulo: 'Fone Bluetooth Sem Fio Premium', preco: 80, precoOriginal: 200, link: 'https://s/f', vendas, nota: 4.8 });
  // O mesmo produto tinha 1000 vendas há 4 dias; hoje tem 1400 (100 por dia). Outro está parado em 1000.
  for (const id of ['QUENTE', 'PARADO']) banco.registrarVendas(so('shopee', id, 1000), dia(4));
  banco.registrarVendas(so('mercadolivre', 'QUENTE', 1000), dia(4));
  const quente = avaliar(so('shopee', 'QUENTE', 1400), banco, c, AGORA);
  const parado = avaliar(so('shopee', 'PARADO', 1000), banco, c, AGORA);
  const novo = avaliar(so('shopee', 'NOVO', 1400), banco, c, AGORA);
  assert.ok(quente.aprovada && parado.aprovada && novo.aprovada);
  assert.equal(quente.oferta.vendasPorDia, 100);
  assert.equal(parado.oferta.vendasPorDia, 0);
  assert.equal(novo.oferta.vendasPorDia, undefined, 'produto novo para o robô: sem histórico, sem bônus');
  assert.ok(quente.oferta.pontos > parado.oferta.pontos + 10, 'a febre pesa na pontuação');
  // O Mercado Livre também ganha, mas sem o peso extra da Shopee.
  const ml = avaliar(so('mercadolivre', 'QUENTE', 1400), banco, c, AGORA);
  assert.ok(ml.aprovada && ml.oferta.pontos < quente.oferta.pontos);
});

test('whatsapp: a cota por rodada é dos canais gerais, e as mensagens só do grupo de um nicho não a gastam', () => {
  const banco = new Banco(':memory:');
  const pet = { ...oferta('Cama para Cachorro Pet', 'W1'), link: 'https://s/w1' };
  banco.guardarParaWhatsapp(pet, 'msg pet 1', AGORA, true);
  banco.guardarParaWhatsapp({ ...pet, idProduto: 'W2' }, 'msg pet 2', AGORA, true);
  assert.equal(banco.whatsappNosUltimosMinutos(20, AGORA), 0, 'duas só de pet não ocupam a vaga do geral');
  banco.guardarParaWhatsapp({ ...pet, idProduto: 'W3' }, 'msg geral', AGORA, false);
  assert.equal(banco.whatsappNosUltimosMinutos(20, AGORA), 1);
  assert.equal(banco.mensagensDoWhatsapp(1, AGORA).filter((m) => m.soNicho).length, 2);
});

test('tema do dia: na data marcada os ajustes do tema valem, no dia seguinte tudo volta ao normal, e sem data o tema não liga', async () => {
  const { TEMAS_DO_DIA, temaDeHoje } = await import('../src/temas.ts');
  const hoje = new Date('2026-10-30T15:00:00Z');
  const amanha = new Date('2026-10-31T15:00:00Z');
  const env = { ...base, TEMA_DO_DIA: 'vestidos', TEMA_DO_DIA_DATA: '2026-10-30' };
  const dia = lerConfig(env, hoje);
  assert.equal(dia.temaDoDia, TEMAS_DO_DIA.vestidos!.nome);
  assert.ok(dia.filtro.tema.includes('vestido') && dia.filtro.tema.includes('blusa'), 'o tema vira o TEMA do robô');
  assert.equal(dia.filtro.vendasMinimasShopee, 200, 'o corte de vendas cai só no dia');
  assert.deepEqual(dia.instagram.nichos, ['moda']);
  assert.equal(dia.instagram.soNosReels.length, 0, 'a moda sai também no feed hoje');
  assert.equal(dia.instagram.reelsDeRoupa, 3);
  assert.equal(dia.filtro.pontosPorNicho.moda, 45);
  assert.equal(dia.filtro.pontosPorNicho.pet, 44, 'os outros cortes de sempre continuam');
  // No dia seguinte, tudo volta ao que o ajustes.env diz.
  const normal = lerConfig(env, amanha);
  assert.equal(normal.temaDoDia, undefined);
  assert.deepEqual(normal.filtro.tema, []);
  assert.equal(normal.filtro.vendasMinimasShopee, lerConfig(base, amanha).filtro.vendasMinimasShopee);
  assert.deepEqual(normal.instagram.nichos, ['tech', 'moda', 'games', 'casa']);
  // Sem data, ou com tema que não existe, nada liga.
  assert.equal(temaDeHoje({ TEMA_DO_DIA: 'vestidos' }, hoje), undefined);
  assert.equal(temaDeHoje({ TEMA_DO_DIA: 'inventado', TEMA_DO_DIA_DATA: '2026-10-30' }, hoje), undefined);
  // Mais de uma data.
  assert.ok(temaDeHoje({ TEMA_DO_DIA: 'games', TEMA_DO_DIA_DATA: '2026-10-29, 2026-10-30' }, hoje));
});

test('tema do dia: pode ser um dia da semana (toda sexta), com ou sem acento e "-feira", e vale só naquele dia', async () => {
  const { temaDeHoje } = await import('../src/temas.ts');
  const sexta = new Date('2026-10-30T15:00:00Z');
  const sabado = new Date('2026-10-31T15:00:00Z');
  const sextaQueVem = new Date('2026-11-06T15:00:00Z');
  for (const dia of ['sexta', 'Sexta-feira', 'SEXTA', 'quinta, sexta']) assert.ok(temaDeHoje({ TEMA_DO_DIA: 'vestidos', TEMA_DO_DIA_SEMANA: dia }, sexta), dia);
  assert.equal(temaDeHoje({ TEMA_DO_DIA: 'vestidos', TEMA_DO_DIA_SEMANA: 'sexta' }, sabado), undefined, 'no sábado volta ao normal');
  assert.ok(temaDeHoje({ TEMA_DO_DIA: 'vestidos', TEMA_DO_DIA_SEMANA: 'sexta' }, sextaQueVem), 'e na sexta seguinte liga de novo');
  assert.ok(temaDeHoje({ TEMA_DO_DIA: 'games', TEMA_DO_DIA_SEMANA: 'sabado', TEMA_DO_DIA_DATA: '2026-10-30' }, sexta), 'a data avulsa continua valendo junto');
  assert.equal(temaDeHoje({ TEMA_DO_DIA: 'vestidos', TEMA_DO_DIA_SEMANA: 'sextou' }, sexta), undefined, 'dia que não existe não liga');
  assert.equal(lerConfig({ ...base, TEMA_DO_DIA: 'vestidos', TEMA_DO_DIA_SEMANA: 'sexta' }, sabado).temaDoDia, undefined);
});

test('filtro: produto viral (vendendo rápido agora) passa com poucas vendas no total, mesmo com nota comum', async () => {
  const { avaliar } = await import('../src/filtro.ts');
  const c = lerConfig({ ...base, SHOPEE_VENDAS_MINIMAS: '2000', FEBRE_VENDAS_POR_DIA: '30' });
  const banco = new Banco(':memory:');
  const o = { loja: 'shopee' as const, idProduto: 'VIRAL', titulo: 'Fone Bluetooth Sem Fio Premium', preco: 80, precoOriginal: 200, link: 'https://s/v', vendas: 1000, nota: 4.7 };
  // Sem histórico, não dá para saber a velocidade: nota 4,7 com 1000 vendas é recusada.
  assert.deepEqual(avaliar(o, banco, c, AGORA), { aprovada: false, motivo: 'poucas vendas' });
  // Há 2 dias tinha 800 vendas: 100 por dia, bem acima de 30. Passa.
  const antes = new Date(AGORA.getTime() - 2 * 86_400_000);
  banco.registrarVendas({ ...o, vendas: 800 }, antes);
  assert.equal(avaliar(o, banco, c, AGORA).aprovada, true);
  // Com FEBRE_VENDAS_POR_DIA=0 o recurso fica desligado.
  const c0 = lerConfig({ ...base, SHOPEE_VENDAS_MINIMAS: '2000', FEBRE_VENDAS_POR_DIA: '0' });
  assert.deepEqual(avaliar(o, banco, c0, AGORA), { aprovada: false, motivo: 'poucas vendas' });
});

test('impressão 3D: o classificador separa filamento, impressora 3D e peças, sem pegar freio ABS, capinha TPU ou impressora comum', async () => {
  const casos: Array<[string, string]> = [
    ['Filamento PLA 1kg 1.75mm Branco Voolt', 'impressao3d'],
    ['Impressora 3D Bambu Lab A1 Mini Combo AMS', 'impressao3d'],
    ['Mesa PEI Magnética 235x235 Ender 3', 'impressao3d'],
    ['Bico Hotend MK8 0.4mm Latão Kit 10', 'impressao3d'],
    ['Resina UV 1kg Elegoo Lavável em Água', 'impressao3d'],
    ['Secador de Filamento Sunlu S2', 'impressao3d'],
    ['Filamento PETG 1kg Creality Hyper', 'impressao3d'],
    ['Impressora Multifuncional HP Deskjet', 'tech'],
    ['Capa TPU iPhone 15', 'geral'],
    ['Mesa de jantar 4 lugares', 'casa'],
  ];
  for (const [titulo, nicho] of casos) assert.equal(categorizar(titulo), nicho, titulo);
  assert.notEqual(categorizar('Pastilha de Freio ABS Gol'), 'impressao3d');
  const { BUSCAS_POR_NICHO, planoDeBuscas, buscasIntercaladas } = await import('../src/fontes/shopee.ts');
  for (const t of BUSCAS_POR_NICHO.impressao3d!) assert.equal(categorizar(t), 'impressao3d', `a busca "${t}" traz produto de impressão 3D`);
  // Com o grupo (WHATSAPP_ROTAS=impressao3d=...), todo turno traz busca do nicho; com NICHOS_ATIVOS=impressao3d, só ele.
  const de3d = new Set(BUSCAS_POR_NICHO.impressao3d);
  for (let turno = 0; turno < 6; turno++) assert.ok(planoDeBuscas([], 2, ['impressao3d'], 1, turno).some((b) => de3d.has(b)), `turno ${turno}`);
  assert.ok(buscasIntercaladas(['impressao3d']).every((b) => de3d.has(b)));
  const { lerConfig, nichosComDestino } = await import('../src/config.ts');
  const c = lerConfig({ WHATSAPP_ROTAS: 'pet=https://chat.whatsapp.com/PETPET1234,impressao3d=https://chat.whatsapp.com/IMPRESSAO3D1' });
  assert.deepEqual(nichosComDestino(c).sort(), ['impressao3d', 'pet']);
  assert.ok(c.shopee.nichosPrioritarios.includes('impressao3d'));
});

test('whatsapp: WHATSAPP_SEM_FOTO marca os grupos do nicho para receberem só texto com prévia (sem foto na galeria)', async () => {
  const { montarWhatsapp } = await import('../src/exportar.ts');
  const c = lerConfig({ ...base, WHATSAPP_DESTINOS: 'https://chat.whatsapp.com/GERAL12345', WHATSAPP_ROTAS: 'pet=https://chat.whatsapp.com/PETPET1234,impressao3d=https://chat.whatsapp.com/IMPRESSAO3D1', WHATSAPP_SEM_FOTO: 'impressao3d' });
  const { destinos } = montarWhatsapp(c, [], new Date());
  assert.equal(destinos.find((d) => d.nichos?.includes('impressao3d'))?.semFoto, true);
  assert.equal(destinos.find((d) => d.nichos?.includes('pet'))?.semFoto, undefined);
  assert.equal(destinos.find((d) => !d.nichos)?.semFoto, undefined);
  const todos = montarWhatsapp(lerConfig({ ...base, WHATSAPP_DESTINOS: 'https://chat.whatsapp.com/GERAL12345', WHATSAPP_SEM_FOTO: 'geral' }), [], new Date());
  assert.equal(todos.destinos[0]!.semFoto, true);
});

test('celular e eletrônicos: só o aparelho é tech (capinha, película e suporte não), e as buscas a mais só rodam com o grupo', async () => {
  const casos: Array<[string, string]> = [
    ['Celular Xiaomi Redmi Note 14 256GB 8GB RAM', 'tech'],
    ['Smartphone Motorola Moto G85 5G 256GB', 'tech'],
    ['Placa-mãe Gigabyte B550m H Argb Am4 Ddr4 3200mhz', 'tech'],
    ['Placa Mãe Asus B650m Ayw Wi-fi Am5 Ddr5', 'tech'],
    ['Watercooler Redragon LE360 ARGB 360mm', 'tech'],
    ['Multiprocessador Mondial 127v', 'casa'],
    ['Brinquedo de Cachorro Grande Pelúcia Mordedor Pet', 'pet'],
    ['Mini Jesus Sentado 4cm Decorativo em Impressão 3D', 'geral'],
    ['Capinha Anti Impacto Para iPhone 15 Pro Max', 'geral'],
    ['iPhone 15 Pro Max Capinha Transparente', 'geral'],
    ['Kit 5 Película 3D de Vidro Galaxy A55', 'geral'],
    ['Suporte Celular Carro Veicular Trava Automática', 'geral'],
    ['Cabo Carregador Tipo C 2 Metros Turbo', 'geral'],
    ['Mochila Notebook Masculina Impermeável', 'moda'],
    ['Pulseira de Silicone para Mi Band 8', 'moda'],
    ['Tablet 10 Polegadas 128GB com Capa e Película', 'tech'],
    ['Ring Light 26cm + Tripé + Suporte para Celular', 'tech'],
    ['Adaptador Wi-Fi USB para Notebook', 'tech'],
    ['Adaptador Tomada Universal Viagem USB', 'geral'],
    ['Power Bank 20000mAh para iPhone e Samsung', 'tech'],
    ['Carregador Turbo 33W Cabo Tipo C', 'tech'],
    ['Fone JBL Tune 520BT', 'tech'],
    ['Repetidor Wifi 300Mbps', 'tech'],
    ['Geladeira Samsung Frost Free 460L', 'casa'],
    ['Bomba Submersa para Poço Artesiano', 'ferramentas'],
  ];
  for (const [titulo, nicho] of casos) assert.equal(categorizar(titulo), nicho, titulo);
  assert.notEqual(categorizar('Gato de pelúcia interativo realista, gatinho a pilha'), 'pet');
  const { BUSCAS_DO_GRUPO, BUSCAS_PADRAO, planoDeBuscas } = await import('../src/fontes/shopee.ts');
  for (const t of BUSCAS_DO_GRUPO.tech!) assert.equal(categorizar(t), 'tech', `a busca "${t}" traz produto de eletrônicos`);
  // O rodízio geral não muda: as buscas do grupo só entram nas buscas de nicho, quando tech tem grupo ou canal próprio.
  const doGrupo = new Set(BUSCAS_DO_GRUPO.tech);
  assert.ok(BUSCAS_PADRAO.every((b) => !doGrupo.has(b)));
  const vistas = new Set<string>();
  for (let turno = 0; turno < 120; turno++) for (const b of planoDeBuscas([], 2, ['tech'], 2, turno)) vistas.add(b);
  assert.ok([...doGrupo].every((b) => vistas.has(b)), 'com o grupo, todas as buscas do grupo rodam');
  const semGrupo = new Set<string>();
  for (let turno = 0; turno < 120; turno++) for (const b of planoDeBuscas([], 2, [], 2, turno)) semGrupo.add(b);
  assert.ok([...doGrupo].every((b) => !semGrupo.has(b)), 'sem o grupo, nenhuma');
});

// ───────────── grupos cheios e pausados (página Configurar) ─────────────

const G1 = 'https://chat.whatsapp.com/GRUPOUM1234';
const G2 = 'https://chat.whatsapp.com/GRUPODOIS12';
const P1 = 'https://chat.whatsapp.com/PETUM123456';
const P2 = 'https://chat.whatsapp.com/PETDOIS1234';

test('grupo cheio: continua recebendo as ofertas, mas os convites passam para o próximo', async () => {
  const { destinosAbertos, lerConfig } = await import('../src/config.ts');
  const { linhasDosNichos, linkDoGrupo } = await import('../src/convite.ts');
  const { montarWhatsapp } = await import('../src/exportar.ts');
  const c = lerConfig({ WHATSAPP_DESTINOS: `${G1},${G2}`, WHATSAPP_ROTAS: `pet=${P1},pet=${P2}`, WHATSAPP_CHEIOS: `${G1},${P1}` });
  assert.deepEqual(destinosAbertos(c), [G2]);
  assert.equal(linkDoGrupo(c), G2);
  const convite = linhasDosNichos(c, 0).join('\n');
  assert.ok(convite.includes(P2) && !convite.includes(P1));
  const { destinos } = montarWhatsapp(c, [], new Date());
  assert.deepEqual(destinos.map((d) => [d.link, d.cheio === true]), [[G1, true], [G2, false], [P1, true], [P2, false]]);
});

test('grupo pausado: não recebe nada, e os outros do nicho seguem', async () => {
  const { lerConfig } = await import('../src/config.ts');
  const { montarWhatsapp } = await import('../src/exportar.ts');
  const c = lerConfig({ WHATSAPP_DESTINOS: `${G1},${G2}`, WHATSAPP_ROTAS: `pet=${P1},pet=${P2}`, WHATSAPP_PAUSADOS: `${G1},${P1}` });
  assert.deepEqual(montarWhatsapp(c, [], new Date()).destinos.map((d) => d.link), [G2, P2]);
});

test('enviador: avisa quando o grupo está enchendo, e para de avisar depois de marcado', async () => {
  const { avisoDeGrupoEnchendo } = await import('../enviador/logica.mjs');
  assert.equal(avisoDeGrupoEnchendo('Pet', 500), undefined);
  assert.equal(avisoDeGrupoEnchendo('Pet', undefined), undefined);
  assert.match(avisoDeGrupoEnchendo('Pet', 980)!, /quase cheio \(980 de 1024\)/);
  assert.match(avisoDeGrupoEnchendo('Pet', 1024)!, /encheu/);
  assert.equal(avisoDeGrupoEnchendo('Pet', 1024, true), undefined);
});

test('nicho criado pelo dono: tem grupo próprio, meta, busca pelas palavras e some quando sai do ajuste', async () => {
  const { lerConfig } = await import('../src/config.ts');
  const { CATEGORIAS, categorizar, nomeDoNicho } = await import('../src/categoria.ts');
  const { NICHOS_DAS_LOJAS } = await import('../src/nichos.ts');
  const { buscasDoNichoComGrupo, planoDeBuscas } = await import('../src/fontes/shopee.ts');
  const { montarWhatsapp } = await import('../src/exportar.ts');
  const antes = [...CATEGORIAS];
  try {
    const c = lerConfig({ NICHOS_NOVOS: 'perfumes:Perfumes Importados:🌸:perfume importado;body splash', WHATSAPP_ROTAS: `perfumes=${P1}`, NICHO_MINIMOS: 'perfumes=10' });
    assert.deepEqual([c.rotas.avisos, c.whatsapp.avisos], [[], []]);
    assert.equal(categorizar('Perfume Importado Feminino 100ml'), 'perfumes');
    assert.equal(categorizar('Batom matte vermelho'), 'beleza');
    assert.equal(nomeDoNicho('perfumes'), 'Perfumes Importados');
    assert.equal(CATEGORIAS.at(-1), 'geral');
    assert.ok(NICHOS_DAS_LOJAS.includes('perfumes'));
    assert.deepEqual(buscasDoNichoComGrupo('perfumes'), ['perfume importado', 'body splash']);
    assert.ok(planoDeBuscas([], 0, c.shopee.nichosPrioritarios, 2, 0).includes('perfume importado'));
    assert.equal(c.rotas.minimos.perfumes, 10);
    assert.deepEqual(montarWhatsapp(c, [], new Date()).destinos[0]!.nichos, ['perfumes']);
  } finally {
    lerConfig({});
  }
  assert.deepEqual(CATEGORIAS, antes);
  assert.equal(categorizar('Perfume Importado Feminino 100ml'), 'beleza');
});

test('nicho criado pelo dono: chave repetida, sem palavras ou mal escrita vira aviso', async () => {
  const { lerNichosNovos } = await import('../src/categoria.ts');
  const avisos: string[] = [];
  assert.deepEqual(lerNichosNovos('pet:Pet 2:🐶:racao,vinhos:Vinhos:🍷:,x,cafe:Café:☕:cafe em graos', avisos).map((n) => n.chave), ['cafe']);
  assert.equal(avisos.length, 3);
});

test('nichos: o nome do produto manda mais que as palavras soltas do título', () => {
  const casos: Array<[string, string]> = [
    ['Suporte De Parede Para Secador E Chapinha Organizador', 'casa'],
    ['Garrafa Térmica Inox Squeeze Academia 600ml', 'casa'],
    ['Alicate De Cutícula Professional 722 Mundial', 'beleza'],
    ['100% Whey Protein Pote - 900g - Max Titanium', 'esporte'],
    ['Tênis Asics Gel-Pulse 17 SE Masculino', 'moda'],
    ['Suporte De Celular Para Moto Bike Prova Dágua', 'geral'],
    ['Jogo de Lençol Berço Solteiro Casal Queen 400 fios', 'casa'],
    ['Mochila Infantil Urso e Coelho para Menino', 'bebe'],
    ['Cama Pet Impermeável Colchonete Cachorro', 'pet'],
    ['Cadeira Gamer Ergonômica Reclinável', 'games'],
    ['Mascara Teia Hidratação Ouro Marroquino 500g', 'beleza'],
  ];
  for (const [titulo, nicho] of casos) assert.equal(categorizar(titulo), nicho, titulo);
  assert.equal(categoriaAtual('Suporte Celular Carro Veicular', 'tech'), 'geral', 'a decisão antiga é refeita');
  assert.equal(categoriaAtual('Produto Qualquer', 'tech'), 'tech', 'título que não diz nada fica como estava');
});

test('repetidos: mesmo produto, link, foto ou tipo vira um só, o de melhor nota', () => {
  const o = (idProduto: string, titulo: string, mais = {}) => ({ ...oferta(titulo, idProduto), link: `https://s/${idProduto}`, ...mais });
  const lista = [
    o('1', 'Clorexidina Dugs Shampoo World Veterinária para Cães 500ml', { nota: 4.6 }),
    o('2', 'Ração Golden Gatos Castrados 3kg'),
    o('3', 'Clorexidina Dugs Shampoo World Veterinária Cães e Gatos', { nota: 4.9 }),
    o('4', 'Outro nome', { link: 'https://s/2' }),
  ];
  assert.deepEqual(semRepetidos(lista).map((x) => x.idProduto), ['3', '2']);
  assert.deepEqual(semRepetidos(lista, true).map((x) => x.idProduto), ['1', '2', '3'], 'na página Hoje só saem os iguais');
});

test('nichos: produtos do Mercado Livre que caíam em "geral" vão para o nicho certo', () => {
  for (const [titulo, nicho] of [
    ['Barra Fixa De Porta Para Exercícios Ajustável', 'esporte'], ['Colágeno Hidrolisado 150g Growth Supplements', 'esporte'],
    ['Eau de Toilette Natura Humor Masculino 75 mL', 'beleza'], ['Braé Hair Protein Leave-in 80g Proteína Capilar', 'beleza'], ['Rabanne 1 Million Lucky EDT 100ml para masculino', 'beleza'],
    ['Caixa Térmica 26 Litros Azul Com Alça Mor', 'casa'], ['Papa Bolinhas Eletrico Tira Pelos De Roupas', 'casa'], ['Lava-louça Electrolux 10 Serviços Inox', 'casa'],
    ['Bracelete Prata De Lei Corrente De Links', 'moda'], ['The Legend Of Zelda: Ocarina Of Time - Edição Padrão', 'games'],
    ['Kit 2 Refletores LED 600W Branco Frio IP67', 'ferramentas'], ['GameMax GX-Series fonte de alimentação 80 plus gold 700w', 'tech'],
  ] as const) assert.equal(categorizar(titulo), nicho, titulo);
});
