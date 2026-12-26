import { DatabaseSync } from 'node:sqlite';
import { DIAS_DE_HISTORICO_DOS_AVISOS, HORAS_PARA_RESOLVER } from './alertas.ts';
import type { Loja, Oferta, OfertaAvaliada } from './types.ts';

const FUSO = 'America/Sao_Paulo';
const fmtDia = new Intl.DateTimeFormat('en-CA', { timeZone: FUSO, year: 'numeric', month: '2-digit', day: '2-digit' });
const fmtHora = new Intl.DateTimeFormat('en-GB', { timeZone: FUSO, hour: '2-digit', hourCycle: 'h23' });

/** Dia no formato AAAA-MM-DD, no horário de Brasília. */
export function diaDe(data: Date): string {
  return fmtDia.format(data);
}

/** Quantas horas já se passaram do dia de hoje em Brasília: "só de hoje" é ver o que chegou nessas horas. */
export function horasDeHoje(agora: Date): number {
  return (agora.getTime() - new Date(`${diaDe(agora)}T00:00:00-03:00`).getTime()) / 3_600_000;
}

/** Hora (0 a 23) no horário de Brasília. */
export function horaDe(data: Date): number {
  return Number(fmtHora.format(data));
}

function diasAtras(data: Date, dias: number): string {
  return diaDe(new Date(data.getTime() - dias * 86_400_000));
}

/** Um post do blog como fica guardado. `dados` é JSON com os produtos e os textos do post. */
export interface PostSalvo {
  arquivo: string;
  dia: string;
  tema: string;
  titulo: string;
  dados: string;
  atualizadoEm: number;
}

export class Banco {
  private db: DatabaseSync;

  constructor(caminho = 'dados.db') {
    this.db = new DatabaseSync(caminho);
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS precos (
        loja TEXT NOT NULL,
        id_produto TEXT NOT NULL,
        dia TEXT NOT NULL,
        preco REAL NOT NULL,
        PRIMARY KEY (loja, id_produto, dia)
      );
      CREATE TABLE IF NOT EXISTS postados (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        loja TEXT NOT NULL,
        id_produto TEXT NOT NULL,
        titulo TEXT NOT NULL,
        categoria TEXT NOT NULL,
        preco REAL NOT NULL,
        dia TEXT NOT NULL,
        postado_em INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS postados_produto ON postados (loja, id_produto, postado_em);
      CREATE INDEX IF NOT EXISTS postados_dia ON postados (dia);
      CREATE TABLE IF NOT EXISTS instagram_midias (
        media_id TEXT PRIMARY KEY,
        tipo TEXT NOT NULL,
        titulo TEXT NOT NULL,
        link TEXT NOT NULL,
        publicado_em INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS instagram_metricas (
        media_id TEXT PRIMARY KEY,
        formato TEXT NOT NULL,
        legenda TEXT NOT NULL,
        gancho TEXT NOT NULL DEFAULT '',
        publicado_em INTEGER NOT NULL,
        metricas TEXT NOT NULL DEFAULT '{}',
        atualizado_em INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS cupons_candidatos (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        chave TEXT NOT NULL UNIQUE,
        dados TEXT NOT NULL,
        estado TEXT NOT NULL DEFAULT 'pendente',
        criado_em INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS ajustes_por_comando (
        chave TEXT PRIMARY KEY,
        valor TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS ofertas_numeradas (
        numero INTEGER PRIMARY KEY,
        link TEXT NOT NULL UNIQUE,
        titulo TEXT NOT NULL,
        imagem TEXT,
        loja TEXT,
        visto_em INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS instagram_respostas (
        comment_id TEXT PRIMARY KEY,
        respondido_em INTEGER NOT NULL,
        ok INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS vendas_por_dia (
        loja TEXT NOT NULL,
        id_produto TEXT NOT NULL,
        dia TEXT NOT NULL,
        vendas INTEGER NOT NULL,
        PRIMARY KEY (loja, id_produto, dia)
      );
      CREATE TABLE IF NOT EXISTS fila (
        loja TEXT NOT NULL,
        id_produto TEXT NOT NULL,
        dados TEXT NOT NULL,
        pontos REAL NOT NULL,
        criado_em INTEGER NOT NULL,
        PRIMARY KEY (loja, id_produto)
      );
      CREATE TABLE IF NOT EXISTS produtos (
        loja TEXT NOT NULL,
        id_produto TEXT NOT NULL,
        dados TEXT NOT NULL,
        pontos REAL NOT NULL,
        categoria TEXT NOT NULL,
        visto_em INTEGER NOT NULL,
        PRIMARY KEY (loja, id_produto)
      );
      CREATE INDEX IF NOT EXISTS produtos_visto ON produtos (visto_em, pontos);
      CREATE TABLE IF NOT EXISTS posts (
        arquivo TEXT PRIMARY KEY,
        dia TEXT NOT NULL,
        tema TEXT NOT NULL,
        titulo TEXT NOT NULL,
        dados TEXT NOT NULL,
        atualizado_em INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS posts_dia ON posts (dia);
      CREATE TABLE IF NOT EXISTS guia_produtos (
        tipo TEXT NOT NULL,
        loja TEXT NOT NULL,
        id_produto TEXT NOT NULL,
        dados TEXT NOT NULL,
        visto_em INTEGER NOT NULL,
        PRIMARY KEY (tipo, loja, id_produto)
      );
      CREATE INDEX IF NOT EXISTS guia_produtos_visto ON guia_produtos (tipo, visto_em);
      CREATE TABLE IF NOT EXISTS guias (
        arquivo TEXT PRIMARY KEY,
        tipo TEXT NOT NULL,
        titulo TEXT NOT NULL,
        dados TEXT NOT NULL,
        atualizado_em INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS paginas_preco (
        arquivo TEXT PRIMARY KEY,
        tipo TEXT NOT NULL,
        loja TEXT NOT NULL,
        id_produto TEXT NOT NULL,
        dados TEXT NOT NULL,
        atualizado_em INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS whatsapp_saida (
        chave TEXT PRIMARY KEY,
        loja TEXT NOT NULL,
        texto TEXT NOT NULL,
        imagem TEXT,
        link TEXT NOT NULL,
        criado_em INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS social_saida (
        chave TEXT PRIMARY KEY,
        dados TEXT NOT NULL,
        svg TEXT,
        imagem TEXT,
        ig_feed_em INTEGER,
        ig_story_em INTEGER,
        criado_em INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS textos (
        chave TEXT PRIMARY KEY,
        texto TEXT NOT NULL,
        criado_em INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS instagram_carrosseis (
        chave TEXT PRIMARY KEY,
        dia TEXT NOT NULL,
        titulo TEXT NOT NULL,
        dados TEXT NOT NULL,
        criado_em INTEGER NOT NULL,
        publicado_em INTEGER,
        tentativas INTEGER NOT NULL DEFAULT 0
      );
      CREATE TABLE IF NOT EXISTS vendas (
        chave TEXT PRIMARY KEY,
        loja TEXT NOT NULL,
        item_id TEXT NOT NULL,
        nome TEXT NOT NULL,
        categoria TEXT NOT NULL,
        valor REAL NOT NULL,
        comissao REAL NOT NULL,
        status TEXT,
        dia TEXT NOT NULL,
        comprado_em INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS campanhas_postadas (
        id TEXT NOT NULL,
        dia TEXT NOT NULL,
        postado_em INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS cupons_postados (
        chave TEXT NOT NULL,
        dia TEXT NOT NULL,
        postado_em INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS instagram_reels (
        chave TEXT PRIMARY KEY,
        dia TEXT NOT NULL,
        titulo TEXT NOT NULL,
        dados TEXT NOT NULL,
        criado_em INTEGER NOT NULL,
        publicado_em INTEGER,
        tentativas INTEGER NOT NULL DEFAULT 0
      );
      CREATE TABLE IF NOT EXISTS pinterest_pins (
        chave TEXT PRIMARY KEY,
        dia TEXT NOT NULL,
        estrategia TEXT NOT NULL,
        titulo TEXT NOT NULL,
        dados TEXT NOT NULL,
        criado_em INTEGER NOT NULL,
        publicado_em INTEGER,
        tentativas INTEGER NOT NULL DEFAULT 0
      );
      CREATE TABLE IF NOT EXISTS convites_postados (
        canal TEXT NOT NULL,
        dia TEXT NOT NULL,
        postado_em INTEGER NOT NULL,
        PRIMARY KEY (canal, dia)
      );
      CREATE TABLE IF NOT EXISTS avisos_do_robo (
        chave TEXT PRIMARY KEY,
        texto TEXT NOT NULL,
        nivel TEXT NOT NULL,
        desde INTEGER NOT NULL,
        visto_em INTEGER NOT NULL,
        vezes INTEGER NOT NULL DEFAULT 1
      );
      CREATE TABLE IF NOT EXISTS saude_fontes (
        fonte TEXT PRIMARY KEY,
        falhas INTEGER NOT NULL,
        ultimo_erro TEXT,
        ultimo_ok_em INTEGER
      );
    `);
    // Bancos antigos (guardados no ramo "dados") não têm a coluna do canal: acrescenta sem perder nada.
    const colunas = this.db.prepare(`PRAGMA table_info(postados)`).all() as Array<{ name: string }>;
    if (!colunas.some((c) => c.name === 'canal')) this.db.exec(`ALTER TABLE postados ADD COLUMN canal TEXT`);
    const colunasZap = this.db.prepare(`PRAGMA table_info(whatsapp_saida)`).all() as Array<{ name: string }>;
    if (!colunasZap.some((c) => c.name === 'categoria')) this.db.exec(`ALTER TABLE whatsapp_saida ADD COLUMN categoria TEXT`);
    if (!colunasZap.some((c) => c.name === 'so_nicho')) this.db.exec(`ALTER TABLE whatsapp_saida ADD COLUMN so_nicho INTEGER`);
    const colunasPostados = this.db.prepare(`PRAGMA table_info(postados)`).all() as Array<{ name: string }>;
    if (!colunasPostados.some((c) => c.name === 'no_geral')) this.db.exec(`ALTER TABLE postados ADD COLUMN no_geral INTEGER`);
    // Bancos criados antes do Instagram não têm estas colunas.
    for (const coluna of ['imagem TEXT', 'ig_feed_em INTEGER', 'ig_story_em INTEGER']) {
      try {
        this.db.exec(`ALTER TABLE social_saida ADD COLUMN ${coluna}`);
      } catch {
        // já existe
      }
    }
  }

  /** Guarda o menor preço visto no dia. É isso que forma o histórico. */
  registrarPreco(o: Oferta, agora: Date): void {
    this.db
      .prepare(
        `INSERT INTO precos (loja, id_produto, dia, preco) VALUES (?, ?, ?, ?)
         ON CONFLICT (loja, id_produto, dia) DO UPDATE SET preco = MIN(preco, excluded.preco)`,
      )
      .run(o.loja, o.idProduto, diaDe(agora), o.preco);
  }

  /** Guarda o total de vendas que a loja informa para o produto no dia: da diferença entre os dias sai a velocidade de vendas ("febre"). */
  registrarVendas(o: Oferta, agora: Date): void {
    if (!o.vendas || o.vendas <= 0) return;
    this.db
      .prepare(
        `INSERT INTO vendas_por_dia (loja, id_produto, dia, vendas) VALUES (?, ?, ?, ?)
         ON CONFLICT (loja, id_produto, dia) DO UPDATE SET vendas = MAX(vendas, excluded.vendas)`,
      )
      .run(o.loja, o.idProduto, diaDe(agora), Math.round(o.vendas));
  }

  /** Vendas por dia desde o registro mais antigo dos últimos `dias` (sem contar hoje), ou undefined se o produto é novo para o robô. */
  vendasPorDia(loja: Loja, idProduto: string, vendasHoje: number, dias: number, agora: Date): number | undefined {
    const antigo = this.db
      .prepare(`SELECT vendas, dia FROM vendas_por_dia WHERE loja = ? AND id_produto = ? AND dia >= ? AND dia < ? ORDER BY dia ASC LIMIT 1`)
      .get(loja, idProduto, diasAtras(agora, dias), diaDe(agora)) as { vendas: number; dia: string } | undefined;
    if (!antigo) return undefined;
    const passados = Math.max(1, Math.round((new Date(`${diaDe(agora)}T12:00:00-03:00`).getTime() - new Date(`${antigo.dia}T12:00:00-03:00`).getTime()) / 86_400_000));
    return Math.max(0, (vendasHoje - antigo.vendas) / passados);
  }

  /**
   * Menor preço do histórico nos últimos `dias`, sem contar hoje.
   * `diasComDado` diz quantos dias diferentes temos registrados na janela.
   */
  historico(loja: Loja, idProduto: string, dias: number, agora: Date): { menor?: number; maior?: number; diasComDado: number; desde?: string } {
    const linha = this.db
      .prepare(
        `SELECT MIN(preco) AS menor, MAX(preco) AS maior, COUNT(*) AS n, MIN(dia) AS desde FROM precos
         WHERE loja = ? AND id_produto = ? AND dia >= ? AND dia < ?`,
      )
      .get(loja, idProduto, diasAtras(agora, dias), diaDe(agora)) as { menor: number | null; maior: number | null; n: number; desde: string | null };
    return { menor: linha.menor ?? undefined, maior: linha.maior ?? undefined, diasComDado: linha.n, desde: linha.desde ?? undefined };
  }

  ultimoPost(loja: Loja, idProduto: string): { preco: number; postadoEm: number } | undefined {
    const linha = this.db
      .prepare(`SELECT preco, postado_em FROM postados WHERE loja = ? AND id_produto = ? ORDER BY postado_em DESC LIMIT 1`)
      .get(loja, idProduto) as { preco: number; postado_em: number } | undefined;
    return linha ? { preco: linha.preco, postadoEm: linha.postado_em } : undefined;
  }

  /** `canal` é o destino principal do post no Telegram (o canal do nicho ou o geral). */
  registrarPost(o: OfertaAvaliada, agora: Date, canal?: string, noGeral = true): void {
    this.db
      .prepare(`INSERT INTO postados (loja, id_produto, titulo, categoria, preco, dia, postado_em, canal, no_geral) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .run(o.loja, o.idProduto, o.titulo, o.categoria, o.preco, diaDe(agora), agora.getTime(), canal ?? null, noGeral ? 1 : 0);
  }

  /** Quantos anúncios deste nicho já saíram hoje no canal geral (os de antes do limite existir contam como geral). */
  postsNoGeralHoje(categoria: string, agora: Date): number {
    return Number((this.db.prepare(`SELECT COUNT(*) AS n FROM postados WHERE dia = ? AND categoria = ? AND COALESCE(no_geral, 1) = 1`).get(diaDe(agora), categoria) as { n: number }).n);
  }

  /** Títulos postados nas últimas `horas` horas, para não repetir o mesmo tipo de produto. */
  titulosPostados(horas: number, agora: Date, categoria?: string): string[] {
    const desde = agora.getTime() - horas * 3_600_000;
    const linhas = categoria
      ? this.db.prepare(`SELECT titulo FROM postados WHERE postado_em >= ? AND categoria = ? ORDER BY postado_em DESC`).all(desde, categoria)
      : this.db.prepare(`SELECT titulo FROM postados WHERE postado_em >= ? ORDER BY postado_em DESC`).all(desde);
    return linhas.map((l) => String(l.titulo));
  }

  /** Posts por categoria nos últimos `dias` dias (1 = só hoje), do maior para o menor. */
  postsPorCategoria(dias: number, agora: Date): Array<{ categoria: string; posts: number }> {
    return this.db
      .prepare(`SELECT categoria, COUNT(*) AS posts FROM postados WHERE dia >= ? GROUP BY categoria ORDER BY posts DESC, categoria ASC`)
      .all(diasAtras(agora, dias - 1))
      .map((l) => ({ categoria: String(l.categoria), posts: Number(l.posts) }));
  }

  /** Ofertas esperando na fila, por categoria. */
  filaPorCategoria(): Array<{ categoria: string; total: number }> {
    return this.db
      .prepare(`SELECT COALESCE(json_extract(dados, '$.categoria'), 'geral') AS categoria, COUNT(*) AS total FROM fila GROUP BY categoria ORDER BY total DESC, categoria ASC`)
      .all()
      .map((l) => ({ categoria: String(l.categoria), total: Number(l.total) }));
  }

  /** Posts do dia por loja (para o teto de cada loja). */
  postsDoDiaPorLoja(agora: Date): Record<string, number> {
    const linhas = this.db.prepare(`SELECT loja, COUNT(*) AS n FROM postados WHERE dia = ? GROUP BY loja`).all(diaDe(agora)) as Array<{ loja: string; n: number }>;
    return Object.fromEntries(linhas.map((l) => [l.loja, Number(l.n)]));
  }

  postsNoDia(agora: Date): number {
    const linha = this.db.prepare(`SELECT COUNT(*) AS n FROM postados WHERE dia = ?`).get(diaDe(agora)) as { n: number };
    return linha.n;
  }

  /** Posts do dia que valeram para o canal geral (o post só do grupo de um nicho não conta: ele não gasta as vagas do geral). */
  postsNoGeralNoDia(agora: Date): number {
    const linha = this.db.prepare(`SELECT COUNT(*) AS n FROM postados WHERE dia = ? AND COALESCE(no_geral, 1) = 1`).get(diaDe(agora)) as { n: number };
    return linha.n;
  }

  /** Categoria que o robô deu ao produto quando o postou (a mais recente), se postou. */
  categoriaPostada(loja: Loja, idProduto: string): string | undefined {
    const l = this.db.prepare(`SELECT categoria FROM postados WHERE loja = ? AND id_produto = ? ORDER BY postado_em DESC LIMIT 1`).get(loja, idProduto) as { categoria: string } | undefined;
    return l?.categoria;
  }

  /** Grava (ou atualiza o status de) um item vendido. */
  guardarVenda(v: { chave: string; loja: Loja; itemId: string; nome: string; categoria: string; valor: number; comissao: number; status?: string; compradoEm: number }): void {
    this.db
      .prepare(
        `INSERT INTO vendas (chave, loja, item_id, nome, categoria, valor, comissao, status, dia, comprado_em) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT (chave) DO UPDATE SET valor = excluded.valor, comissao = excluded.comissao, status = excluded.status`,
      )
      .run(v.chave, v.loja, v.itemId, v.nome, v.categoria, v.valor, v.comissao, v.status ?? null, diaDe(new Date(v.compradoEm)), v.compradoEm);
  }

  /** Vendas e comissão por categoria nos últimos `dias` dias (pedidos cancelados ficam de fora). */
  vendasPorCategoria(dias: number, agora: Date): Array<{ categoria: string; vendas: number; valor: number; comissao: number }> {
    return this.db
      .prepare(
        `SELECT categoria, COUNT(*) AS vendas, SUM(valor) AS valor, SUM(comissao) AS comissao FROM vendas
         WHERE dia >= ? AND COALESCE(LOWER(status), '') NOT LIKE '%cancel%' GROUP BY categoria ORDER BY comissao DESC`,
      )
      .all(diasAtras(agora, dias - 1))
      .map((l) => ({ categoria: String(l.categoria), vendas: Number(l.vendas), valor: Math.round(Number(l.valor) * 100) / 100, comissao: Math.round(Number(l.comissao) * 100) / 100 }));
  }

  ultimoPostDeCampanha(id: string): number | undefined {
    const l = this.db.prepare(`SELECT MAX(postado_em) AS t FROM campanhas_postadas WHERE id = ?`).get(id) as { t: number | null };
    return l.t ?? undefined;
  }

  registrarCampanha(id: string, agora: Date): void {
    this.db.prepare(`INSERT INTO campanhas_postadas (id, dia, postado_em) VALUES (?, ?, ?)`).run(id, diaDe(agora), agora.getTime());
  }

  campanhasNoDia(agora: Date): number {
    return (this.db.prepare(`SELECT COUNT(*) AS n FROM campanhas_postadas WHERE dia = ?`).get(diaDe(agora)) as { n: number }).n;
  }

  /** Quando o cupom foi postado pela última vez (ms), se já foi. */
  ultimoPostDeCupom(chave: string): number | undefined {
    const linha = this.db.prepare(`SELECT MAX(postado_em) AS t FROM cupons_postados WHERE chave = ?`).get(chave) as { t: number | null };
    return linha.t ?? undefined;
  }

  registrarCupom(chave: string, agora: Date): void {
    this.db.prepare(`INSERT INTO cupons_postados (chave, dia, postado_em) VALUES (?, ?, ?)`).run(chave, diaDe(agora), agora.getTime());
  }

  cuponsNoDia(agora: Date): number {
    const linha = this.db.prepare(`SELECT COUNT(*) AS n FROM cupons_postados WHERE dia = ?`).get(diaDe(agora)) as { n: number };
    return linha.n;
  }

  /** Coloca na fila; se o produto já estiver lá, fica a versão mais nova. */
  enfileirar(o: OfertaAvaliada, agora: Date): void {
    this.db
      .prepare(
        `INSERT INTO fila (loja, id_produto, dados, pontos, criado_em) VALUES (?, ?, ?, ?, ?)
         ON CONFLICT (loja, id_produto) DO UPDATE SET dados = excluded.dados, pontos = excluded.pontos, criado_em = excluded.criado_em`,
      )
      .run(o.loja, o.idProduto, JSON.stringify(o), o.pontos, agora.getTime());
  }

  /**
   * Melhor oferta da fila (maior pontuação), sem removê-la. Com `evitar`, prefere a melhor de outra loja: assim as lojas se alternam
   * em vez de uma (a que dá mais pontos) ocupar tudo. Se só houver ofertas da loja a evitar, usa a melhor delas.
   */
  melhorDaFila(evitar?: Loja, semCategorias: string[] = [], soCategorias: string[] = [], semLojas: string[] = []): OfertaAvaliada | undefined {
    const pegar = (sql: string, ...args: string[]) => this.db.prepare(sql).get(...args) as { dados: string } | undefined;
    const categoria = `COALESCE(json_extract(dados, '$.categoria'), 'geral')`;
    // Nichos que já bateram o limite do dia ficam de fora (continuam na fila para amanhã). Com `soCategorias`, só esses nichos concorrem.
    const partes = ['1 = 1'];
    if (semCategorias.length) partes.push(`${categoria} NOT IN (${semCategorias.map(() => '?').join(', ')})`);
    if (soCategorias.length) partes.push(`${categoria} IN (${soCategorias.map(() => '?').join(', ')})`);
    if (semLojas.length) partes.push(`loja NOT IN (${semLojas.map(() => '?').join(', ')})`);
    const base = `SELECT dados FROM fila WHERE ${partes.join(' AND ')}`;
    const parametros = [...semCategorias, ...soCategorias, ...semLojas];
    const ordem = 'ORDER BY pontos DESC, criado_em ASC LIMIT 1';
    const linha = (evitar ? pegar(`${base} AND loja <> ? ${ordem}`, ...parametros, evitar) : undefined) ?? pegar(`${base} ${ordem}`, ...parametros);
    return linha ? (JSON.parse(linha.dados) as OfertaAvaliada) : undefined;
  }

  /** Quantas ofertas do nicho estão na fila. */
  tamanhoDaFilaDoNicho(categoria: string): number {
    return Number((this.db.prepare(`SELECT COUNT(*) AS n FROM fila WHERE COALESCE(json_extract(dados, '$.categoria'), 'geral') = ?`).get(categoria) as { n: number }).n);
  }

  /** Loja da última oferta publicada no Instagram (feed ou story), para alternar as lojas lá também. */
  ultimaLojaNoInstagram(): string | undefined {
    const l = this.db.prepare(`SELECT chave FROM social_saida WHERE ig_feed_em IS NOT NULL OR ig_story_em IS NOT NULL ORDER BY MAX(COALESCE(ig_feed_em, 0), COALESCE(ig_story_em, 0)) DESC LIMIT 1`).get() as { chave: string } | undefined;
    return l?.chave.split(':')[0];
  }

  /** Loja do último post feito, para a próxima oferta vir de outra loja. */
  ultimaLojaPostada(): Loja | undefined {
    const l = this.db.prepare(`SELECT loja FROM postados ORDER BY postado_em DESC LIMIT 1`).get() as { loja: Loja } | undefined;
    return l?.loja;
  }

  /** Lojas dos últimos `n` posts (do mais novo para o mais antigo), para manter a proporção entre as lojas. */
  lojasDosUltimosPosts(n: number): Loja[] {
    return (this.db.prepare(`SELECT loja FROM postados ORDER BY postado_em DESC, id DESC LIMIT ?`).all(n) as Array<{ loja: Loja }>).map((l) => l.loja);
  }

  removerDaFila(loja: Loja, idProduto: string): void {
    this.db.prepare(`DELETE FROM fila WHERE loja = ? AND id_produto = ?`).run(loja, idProduto);
  }

  /** Preço muda rápido: oferta parada na fila há muito tempo é descartada. */
  limparFilaAntiga(horas: number, agora: Date): number {
    const r = this.db.prepare(`DELETE FROM fila WHERE criado_em < ?`).run(agora.getTime() - horas * 3_600_000);
    return Number(r.changes);
  }

  tamanhoDaFila(): number {
    return (this.db.prepare(`SELECT COUNT(*) AS n FROM fila`).get() as { n: number }).n;
  }

  /** Quantas ofertas da loja estão na fila. */
  tamanhoDaFilaDaLoja(loja: Loja): number {
    return Number((this.db.prepare(`SELECT COUNT(*) AS n FROM fila WHERE loja = ?`).get(loja) as { n: number }).n);
  }

  itensDaFila(limite: number): OfertaAvaliada[] {
    const linhas = this.db.prepare(`SELECT dados FROM fila ORDER BY pontos DESC, criado_em ASC LIMIT ?`).all(limite) as Array<{ dados: string }>;
    return linhas.map((l) => JSON.parse(l.dados) as OfertaAvaliada);
  }

  ultimosPosts(limite: number): Array<{ loja: string; titulo: string; categoria: string; preco: number; postadoEm: number }> {
    const linhas = this.db
      .prepare(`SELECT loja, titulo, categoria, preco, postado_em FROM postados ORDER BY postado_em DESC LIMIT ?`)
      .all(limite) as Array<{ loja: string; titulo: string; categoria: string; preco: number; postado_em: number }>;
    return linhas.map((l) => ({ loja: l.loja, titulo: l.titulo, categoria: l.categoria, preco: l.preco, postadoEm: l.postado_em }));
  }

  /** Mensagens por dia nos últimos `dias` dias (do mais antigo ao de hoje), incluindo dias sem posts. */
  postsPorDia(dias: number, agora: Date): Array<{ dia: string; posts: number }> {
    const linhas = this.db.prepare(`SELECT dia, COUNT(*) AS n FROM postados WHERE dia >= ? GROUP BY dia`).all(diasAtras(agora, dias - 1)) as Array<{ dia: string; n: number }>;
    const porDia = new Map(linhas.map((l) => [l.dia, l.n]));
    const saida: Array<{ dia: string; posts: number }> = [];
    for (let i = dias - 1; i >= 0; i--) {
      const dia = diasAtras(agora, i);
      saida.push({ dia, posts: porDia.get(dia) ?? 0 });
    }
    return saida;
  }

  /** Guarda a mensagem de WhatsApp de uma oferta já postada. O enviador do PC lê isto pelo arquivo whatsapp.json. */
  guardarParaWhatsapp(o: OfertaAvaliada, texto: string, agora: Date, soNicho = false): void {
    this.db
      .prepare(`INSERT OR REPLACE INTO whatsapp_saida (chave, loja, texto, imagem, link, criado_em, categoria, so_nicho) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`)
      .run(`${o.loja}:${o.idProduto}:${agora.getTime()}`, o.loja, texto, o.imagem ?? null, o.link, agora.getTime(), o.categoria ?? null, soNicho ? 1 : 0);
  }

  /** Quando a oferta entrou na fila do grupo do WhatsApp (a primeira vez), ou undefined se ela não foi para o WhatsApp. */
  horaNoWhatsapp(loja: string, idProduto: string): number | undefined {
    const l = this.db.prepare(`SELECT MIN(criado_em) AS t FROM whatsapp_saida WHERE chave LIKE ?`).get(`${loja}:${idProduto}:%`) as { t: number | null } | undefined;
    return l?.t ?? undefined;
  }

  /** Guarda uma mensagem pronta (o cupom do dia, por exemplo) para o enviador do WhatsApp mandar aos grupos e canais gerais. */
  guardarMensagemParaWhatsapp(m: { chave: string; loja: string; texto: string; link: string; imagem?: string }, agora: Date): void {
    this.db
      .prepare(`INSERT OR REPLACE INTO whatsapp_saida (chave, loja, texto, imagem, link, criado_em, categoria, so_nicho) VALUES (?, ?, ?, ?, ?, ?, 'geral', 0)`)
      .run(m.chave, m.loja, m.texto, m.imagem ?? null, m.link, agora.getTime());
  }

  /** Quantas ofertas dos canais gerais entraram na fila do WhatsApp nos últimos minutos (as que são só do grupo de um nicho não gastam a cota do geral) (uma rodada posta tudo em poucos segundos; as rodadas ficam a ~27 min uma da outra). */
  whatsappNosUltimosMinutos(minutos: number, agora: Date): number {
    return (this.db.prepare(`SELECT COUNT(*) AS n FROM whatsapp_saida WHERE criado_em >= ? AND COALESCE(so_nicho, 0) = 0`).get(agora.getTime() - minutos * 60_000) as { n: number }).n;
  }

  /** Guarda a oferta postada para virar conteúdo de Stories e Reels. A arte é feita depois (precisa baixar a foto). */
  guardarParaSocial(o: OfertaAvaliada, agora: Date): void {
    this.db
      .prepare(`INSERT OR REPLACE INTO social_saida (chave, dados, svg, criado_em) VALUES (?, ?, NULL, ?)`)
      .run(`${o.loja}:${o.idProduto}:${agora.getTime()}`, JSON.stringify(o), agora.getTime());
  }

  socialSemArte(limite: number, horas: number, agora: Date): Array<{ chave: string; dados: string }> {
    return this.db
      .prepare(`SELECT chave, dados FROM social_saida WHERE svg IS NULL AND criado_em >= ? ORDER BY criado_em DESC LIMIT ?`)
      .all(agora.getTime() - horas * 3_600_000, limite) as Array<{ chave: string; dados: string }>;
  }

  /** Ofertas que já têm arte mas ficaram sem a foto (para tentar baixar de novo). */
  socialSemFoto(limite: number, horas: number, agora: Date): Array<{ chave: string; dados: string }> {
    return this.db
      .prepare(`SELECT chave, dados FROM social_saida WHERE svg IS NOT NULL AND imagem IS NULL AND criado_em >= ? ORDER BY criado_em DESC LIMIT ?`)
      .all(agora.getTime() - horas * 3_600_000, limite) as Array<{ chave: string; dados: string }>;
  }

  salvarFotoSocial(chave: string, imagem: string): void {
    this.db.prepare(`UPDATE social_saida SET imagem = ? WHERE chave = ?`).run(imagem, chave);
  }

  salvarArteSocial(chave: string, svg: string, imagem?: string): void {
    this.db.prepare(`UPDATE social_saida SET svg = ?, imagem = ? WHERE chave = ?`).run(svg, imagem ?? null, chave);
  }

  socialRecentes(horas: number, limite: number, agora: Date): Array<{ chave: string; dados: string; svg?: string; imagem?: string; criadoEm: number; igFeedEm?: number; igStoryEm?: number }> {
    const linhas = this.db
      .prepare(`SELECT chave, dados, svg, imagem, ig_feed_em, ig_story_em, criado_em FROM social_saida WHERE criado_em >= ? ORDER BY criado_em DESC LIMIT ?`)
      .all(agora.getTime() - horas * 3_600_000, limite) as Array<{ chave: string; dados: string; svg: string | null; imagem: string | null; ig_feed_em: number | null; ig_story_em: number | null; criado_em: number }>;
    return linhas.map((l) => ({ chave: l.chave, dados: l.dados, svg: l.svg ?? undefined, imagem: l.imagem ?? undefined, criadoEm: l.criado_em, igFeedEm: l.ig_feed_em ?? undefined, igStoryEm: l.ig_story_em ?? undefined }));
  }

  marcarInstagram(chave: string, tipo: 'feed' | 'story', agora: Date): void {
    const coluna = tipo === 'feed' ? 'ig_feed_em' : 'ig_story_em';
    this.db.prepare(`UPDATE social_saida SET ${coluna} = ? WHERE chave = ?`).run(agora.getTime(), chave);
  }

  /** Quantas publicações do tipo já saíram no Instagram no dia (horário de Brasília). O carrossel conta como post de feed. */
  instagramNoDia(tipo: 'feed' | 'story', agora: Date): number {
    const coluna = tipo === 'feed' ? 'ig_feed_em' : 'ig_story_em';
    const linhas = this.db.prepare(`SELECT ${coluna} AS t FROM social_saida WHERE ${coluna} IS NOT NULL`).all() as Array<{ t: number }>;
    const hoje = diaDe(agora);
    return linhas.filter((l) => diaDe(new Date(l.t)) === hoje).length + (tipo === 'feed' ? this.carrosseisPublicadosNoDia(agora) : 0);
  }

  // ───────── Pinterest ─────────

  /** Guarda um pin novo (os dados trazem textos e fotos, para refazer a imagem a cada rodada). */
  salvarPin(chave: string, estrategia: string, titulo: string, dados: string, agora: Date): void {
    this.db.prepare(`INSERT OR REPLACE INTO pinterest_pins (chave, dia, estrategia, titulo, dados, criado_em, publicado_em, tentativas) VALUES (?, ?, ?, ?, ?, ?, NULL, 0)`).run(chave, diaDe(agora), estrategia, titulo, dados, agora.getTime());
  }

  /** Os pins criados nos últimos `dias` dias, do mais novo para o mais antigo. */
  pinsRecentes(dias: number, agora: Date): Array<{ chave: string; dia: string; estrategia: string; titulo: string; dados: string; criadoEm: number; publicadoEm?: number; tentativas: number }> {
    const linhas = this.db.prepare(`SELECT chave, dia, estrategia, titulo, dados, criado_em AS criadoEm, publicado_em AS publicadoEm, tentativas FROM pinterest_pins WHERE criado_em >= ? ORDER BY criado_em DESC`).all(agora.getTime() - dias * 86_400_000) as Array<{ chave: string; dia: string; estrategia: string; titulo: string; dados: string; criadoEm: number; publicadoEm: number | null; tentativas: number }>;
    return linhas.map((l) => ({ ...l, publicadoEm: l.publicadoEm ?? undefined }));
  }

  pinsCriadosNoDia(agora: Date): number {
    return (this.db.prepare(`SELECT COUNT(*) AS n FROM pinterest_pins WHERE dia = ?`).get(diaDe(agora)) as { n: number }).n;
  }

  pinsPublicadosNoDia(agora: Date): number {
    const linhas = this.db.prepare(`SELECT publicado_em AS t FROM pinterest_pins WHERE publicado_em IS NOT NULL`).all() as Array<{ t: number }>;
    const hoje = diaDe(agora);
    return linhas.filter((l) => diaDe(new Date(l.t)) === hoje).length;
  }

  registrarFalhaDoPin(chave: string): void {
    this.db.prepare(`UPDATE pinterest_pins SET tentativas = tentativas + 1 WHERE chave = ?`).run(chave);
  }

  marcarPinPublicado(chave: string, agora: Date): void {
    this.db.prepare(`UPDATE pinterest_pins SET publicado_em = ? WHERE chave = ?`).run(agora.getTime(), chave);
  }

  // ───────── Carrossel do Instagram (dica "Antes de comprar") ─────────

  /** Guarda o carrossel pronto para publicar (os dados trazem as ofertas e as fotos, para refazer as imagens a cada rodada). */
  salvarCarrossel(chave: string, titulo: string, dados: string, agora: Date): void {
    this.db
      .prepare(`INSERT OR REPLACE INTO instagram_carrosseis (chave, dia, titulo, dados, criado_em, publicado_em) VALUES (?, ?, ?, ?, ?, NULL)`)
      .run(chave, diaDe(agora), titulo, dados, agora.getTime());
  }

  /** Já existe carrossel criado hoje (publicado ou não)? Só se cria um por dia. */
  carrosselCriadoNoDia(agora: Date): boolean {
    return Boolean(this.db.prepare(`SELECT 1 FROM instagram_carrosseis WHERE dia = ?`).get(diaDe(agora)));
  }

  /** O carrossel de hoje que ainda não foi publicado, se houver (e que não falhou demais: depois de 3 tentativas desiste). */
  carrosselPendente(agora: Date): { chave: string; titulo: string; dados: string; tentativas: number } | undefined {
    const l = this.db
      .prepare(`SELECT chave, titulo, dados, tentativas FROM instagram_carrosseis WHERE dia = ? AND publicado_em IS NULL AND tentativas < 3 ORDER BY criado_em DESC LIMIT 1`)
      .get(diaDe(agora)) as { chave: string; titulo: string; dados: string; tentativas: number } | undefined;
    return l;
  }

  registrarFalhaDoCarrossel(chave: string): void {
    this.db.prepare(`UPDATE instagram_carrosseis SET tentativas = tentativas + 1 WHERE chave = ?`).run(chave);
  }

  /** Marca como publicado e descarta o conteúdo pesado (fotos); fica só o registro, para saber o que já saiu. */
  marcarCarrosselPublicado(chave: string, agora: Date): void {
    this.db.prepare(`UPDATE instagram_carrosseis SET publicado_em = ?, dados = '{}' WHERE chave = ?`).run(agora.getTime(), chave);
  }

  /** Chaves dos carrosséis já publicados nos últimos `dias` dias (a chave de uma dica leva o assunto: dica-AAAA-MM-DD-slug). */
  carrosseisPublicadosRecentes(dias: number, agora: Date): string[] {
    const linhas = this.db.prepare(`SELECT chave FROM instagram_carrosseis WHERE publicado_em IS NOT NULL AND publicado_em >= ?`).all(agora.getTime() - dias * 86_400_000) as Array<{ chave: string }>;
    return linhas.map((l) => l.chave);
  }

  carrosseisPublicadosNoDia(agora: Date): number {
    const linhas = this.db.prepare(`SELECT publicado_em AS t FROM instagram_carrosseis WHERE publicado_em IS NOT NULL`).all() as Array<{ t: number }>;
    const hoje = diaDe(agora);
    return linhas.filter((l) => diaDe(new Date(l.t)) === hoje).length;
  }

  // ───────── Convite discreto aos outros canais ─────────

  convitePostado(canal: string, dia: string): boolean {
    return Boolean(this.db.prepare(`SELECT 1 FROM convites_postados WHERE canal = ? AND dia = ?`).get(canal, dia));
  }

  marcarConvitePostado(canal: string, dia: string, agora: Date): void {
    this.db.prepare(`INSERT OR IGNORE INTO convites_postados (canal, dia, postado_em) VALUES (?, ?, ?)`).run(canal, dia, agora.getTime());
    this.db.prepare(`DELETE FROM convites_postados WHERE postado_em < ?`).run(agora.getTime() - 30 * 86_400_000);
  }

  // ───────── Avisos do robô para o dono (só no painel) ─────────

  /**
   * Registra os avisos desta rodada. Um aviso que continua existindo mantém o "desde" original e conta mais uma vez;
   * um aviso que já tinha sumido e volta começa de novo (desde = agora). Os que não aparecem mais ficam como resolvidos.
   */
  registrarAvisos(avisos: Array<{ chave: string; texto: string; nivel: string }>, agora: Date): void {
    const t = agora.getTime();
    const ativoDesde = t - HORAS_PARA_RESOLVER * 3_600_000;
    const existente = this.db.prepare(`SELECT desde, visto_em, vezes FROM avisos_do_robo WHERE chave = ?`);
    const grava = this.db.prepare(
      `INSERT INTO avisos_do_robo (chave, texto, nivel, desde, visto_em, vezes) VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT (chave) DO UPDATE SET texto = excluded.texto, nivel = excluded.nivel, desde = excluded.desde, visto_em = excluded.visto_em, vezes = excluded.vezes`,
    );
    for (const a of avisos) {
      const antes = existente.get(a.chave) as { desde: number; visto_em: number; vezes: number } | undefined;
      const continua = antes !== undefined && antes.visto_em >= ativoDesde;
      grava.run(a.chave, a.texto, a.nivel, continua ? antes.desde : t, t, continua ? antes.vezes + 1 : 1);
    }
    this.db.prepare(`DELETE FROM avisos_do_robo WHERE visto_em < ?`).run(t - DIAS_DE_HISTORICO_DOS_AVISOS * 86_400_000);
  }

  /** Avisos para mostrar no painel: os ativos (vistos nas últimas horas) e os resolvidos dos últimos dias. */
  avisosDoRobo(agora: Date): Array<{ chave: string; texto: string; nivel: string; desde: number; vistoEm: number; vezes: number; ativo: boolean }> {
    const limite = agora.getTime() - HORAS_PARA_RESOLVER * 3_600_000;
    const linhas = this.db.prepare(`SELECT chave, texto, nivel, desde, visto_em, vezes FROM avisos_do_robo ORDER BY visto_em DESC LIMIT 60`).all() as Array<{ chave: string; texto: string; nivel: string; desde: number; visto_em: number; vezes: number }>;
    return linhas
      .map((l) => ({ chave: l.chave, texto: l.texto, nivel: l.nivel, desde: l.desde, vistoEm: l.visto_em, vezes: l.vezes, ativo: l.visto_em >= limite }))
      .sort((a, b) => Number(b.ativo) - Number(a.ativo) || Number(b.nivel === 'erro') - Number(a.nivel === 'erro') || b.vistoEm - a.vistoEm);
  }

  // ───────── Reel do Instagram (vídeo "Caiu mesmo? 3 achados de hoje") ─────────

  /** Guarda o Reel do dia (as ofertas e as fotos, para refazer o vídeo a cada rodada até ele ser publicado). */
  salvarReel(chave: string, titulo: string, dados: string, agora: Date): void {
    this.db
      .prepare(`INSERT OR REPLACE INTO instagram_reels (chave, dia, titulo, dados, criado_em, publicado_em) VALUES (?, ?, ?, ?, ?, NULL)`)
      .run(chave, diaDe(agora), titulo, dados, agora.getTime());
  }

  /** Quantos Reels já foram criados hoje (publicados ou não). */
  reelsCriadosNoDia(agora: Date): number {
    return (this.db.prepare(`SELECT COUNT(*) AS n FROM instagram_reels WHERE dia = ?`).get(diaDe(agora)) as { n: number }).n;
  }

  reelCriadoNoDia(agora: Date): boolean {
    return Boolean(this.db.prepare(`SELECT 1 FROM instagram_reels WHERE dia = ?`).get(diaDe(agora)));
  }

  /** O Reel de hoje que ainda não foi publicado (depois de 3 falhas desiste). */
  reelPendente(agora: Date): { chave: string; titulo: string; dados: string; tentativas: number } | undefined {
    return this.db
      .prepare(`SELECT chave, titulo, dados, tentativas FROM instagram_reels WHERE dia = ? AND publicado_em IS NULL AND tentativas < 3 ORDER BY criado_em DESC LIMIT 1`)
      .get(diaDe(agora)) as { chave: string; titulo: string; dados: string; tentativas: number } | undefined;
  }

  registrarFalhaDoReel(chave: string): void {
    this.db.prepare(`UPDATE instagram_reels SET tentativas = tentativas + 1 WHERE chave = ?`).run(chave);
  }

  marcarReelPublicado(chave: string, agora: Date): void {
    this.db.prepare(`UPDATE instagram_reels SET publicado_em = ?, dados = '{}' WHERE chave = ?`).run(agora.getTime(), chave);
  }

  reelsPublicadosNoDia(agora: Date): number {
    const linhas = this.db.prepare(`SELECT publicado_em AS t FROM instagram_reels WHERE publicado_em IS NOT NULL`).all() as Array<{ t: number }>;
    const hoje = diaDe(agora);
    return linhas.filter((l) => diaDe(new Date(l.t)) === hoje).length;
  }

  /** Anota o resultado da última coleta de uma loja. Sem `erro` zera a contagem de falhas seguidas. */
  registrarSaudeFonte(fonte: string, erro: string | undefined, agora: Date): void {
    if (erro === undefined) {
      this.db
        .prepare(`INSERT INTO saude_fontes (fonte, falhas, ultimo_erro, ultimo_ok_em) VALUES (?, 0, NULL, ?)
                  ON CONFLICT(fonte) DO UPDATE SET falhas = 0, ultimo_erro = NULL, ultimo_ok_em = excluded.ultimo_ok_em`)
        .run(fonte, agora.getTime());
    } else {
      this.db
        .prepare(`INSERT INTO saude_fontes (fonte, falhas, ultimo_erro) VALUES (?, 1, ?)
                  ON CONFLICT(fonte) DO UPDATE SET falhas = falhas + 1, ultimo_erro = excluded.ultimo_erro`)
        .run(fonte, erro);
    }
  }

  /** Lojas que falharam em pelo menos `minimo` coletas seguidas. */
  fontesComFalhas(minimo: number): Array<{ fonte: string; falhas: number; erro: string; ultimoOkEm?: number }> {
    const linhas = this.db
      .prepare(`SELECT fonte, falhas, ultimo_erro, ultimo_ok_em FROM saude_fontes WHERE falhas >= ? ORDER BY fonte`)
      .all(minimo) as Array<{ fonte: string; falhas: number; ultimo_erro: string | null; ultimo_ok_em: number | null }>;
    return linhas.map((l) => ({ fonte: l.fonte, falhas: l.falhas, erro: l.ultimo_erro ?? 'erro desconhecido', ultimoOkEm: l.ultimo_ok_em ?? undefined }));
  }

  /** Momento (ms) da última publicação do tipo no Instagram; undefined se nunca houve. */
  ultimoInstagram(tipo: 'feed' | 'story'): number | undefined {
    const coluna = tipo === 'feed' ? 'ig_feed_em' : 'ig_story_em';
    const l = this.db.prepare(`SELECT MAX(${coluna}) AS t FROM social_saida`).get() as { t: number | null } | undefined;
    const c = tipo === 'feed' ? (this.db.prepare(`SELECT MAX(publicado_em) AS t FROM instagram_carrosseis`).get() as { t: number | null } | undefined) : undefined;
    const maior = Math.max(l?.t ?? 0, c?.t ?? 0);
    return maior > 0 ? maior : undefined;
  }

  /** Mensagens de WhatsApp criadas nas últimas `horas` horas, da mais antiga para a mais nova. */
  mensagensDoWhatsapp(horas: number, agora: Date): Array<{ chave: string; loja: string; texto: string; imagem?: string; link: string; criadoEm: number; categoria: string; soNicho: boolean }> {
    const linhas = this.db
      .prepare(`SELECT chave, loja, texto, imagem, link, criado_em, categoria, so_nicho FROM whatsapp_saida WHERE criado_em >= ? ORDER BY criado_em ASC`)
      .all(agora.getTime() - horas * 3_600_000) as Array<{ chave: string; loja: string; texto: string; imagem: string | null; link: string; criado_em: number; categoria: string | null; so_nicho: number | null }>;
    return linhas.map((l) => ({ chave: l.chave, loja: l.loja, texto: l.texto, imagem: l.imagem ?? undefined, link: l.link, criadoEm: l.criado_em, categoria: l.categoria ?? 'geral', soNicho: l.so_nicho === 1 }));
  }

  /** Guarda a última versão de uma oferta boa. O blog lê daqui. */
  guardarProduto(o: OfertaAvaliada, agora: Date): void {
    this.db
      .prepare(
        `INSERT INTO produtos (loja, id_produto, dados, pontos, categoria, visto_em) VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT (loja, id_produto) DO UPDATE SET dados = excluded.dados, pontos = excluded.pontos, categoria = excluded.categoria, visto_em = excluded.visto_em`,
      )
      .run(o.loja, o.idProduto, JSON.stringify(o), o.pontos, o.categoria, agora.getTime());
  }

  /** Melhores produtos vistos nas últimas `horas`, por pontuação. Sem `categoria`, vale para todas. */
  melhoresProdutos(opcoes: { horas: number; limite: number; categoria?: string }, agora: Date): OfertaAvaliada[] {
    const desde = agora.getTime() - opcoes.horas * 3_600_000;
    const linhas = (
      opcoes.categoria
        ? this.db.prepare(`SELECT dados FROM produtos WHERE visto_em >= ? AND categoria = ? ORDER BY pontos DESC LIMIT ?`).all(desde, opcoes.categoria, opcoes.limite)
        : this.db.prepare(`SELECT dados FROM produtos WHERE visto_em >= ? ORDER BY pontos DESC LIMIT ?`).all(desde, opcoes.limite)
    ) as Array<{ dados: string }>;
    return linhas.map((l) => JSON.parse(l.dados) as OfertaAvaliada);
  }

  /** Categorias que têm produtos recentes, com a contagem de cada uma. */
  categoriasRecentes(horas: number, agora: Date): Array<{ categoria: string; total: number }> {
    return this.db
      .prepare(`SELECT categoria, COUNT(*) AS total FROM produtos WHERE visto_em >= ? GROUP BY categoria ORDER BY total DESC, categoria ASC`)
      .all(agora.getTime() - horas * 3_600_000) as Array<{ categoria: string; total: number }>;
  }

  /** Preço de cada dia registrado, do mais antigo ao mais novo (inclui hoje). */
  historicoDiario(loja: Loja, idProduto: string, dias: number, agora: Date): Array<{ dia: string; preco: number }> {
    return this.db
      .prepare(`SELECT dia, preco FROM precos WHERE loja = ? AND id_produto = ? AND dia >= ? ORDER BY dia ASC`)
      .all(loja, idProduto, diasAtras(agora, dias)) as Array<{ dia: string; preco: number }>;
  }

  /** Guarda o produto no acervo do guia do seu tipo (é de onde saem os "Melhores X"). */
  guardarParaGuia(tipo: string, o: Oferta, agora: Date): void {
    this.db
      .prepare(
        `INSERT INTO guia_produtos (tipo, loja, id_produto, dados, visto_em) VALUES (?, ?, ?, ?, ?)
         ON CONFLICT (tipo, loja, id_produto) DO UPDATE SET dados = excluded.dados, visto_em = excluded.visto_em`,
      )
      .run(tipo, o.loja, o.idProduto, JSON.stringify(o), agora.getTime());
  }

  /** Produtos de um tipo vistos nos últimos `dias`, do mais recente para o mais antigo. */
  produtosDoGuia(tipo: string, dias: number, limite: number, agora: Date): Array<{ oferta: Oferta; vistoEm: number }> {
    const linhas = this.db
      .prepare(`SELECT dados, visto_em FROM guia_produtos WHERE tipo = ? AND visto_em >= ? ORDER BY visto_em DESC LIMIT ?`)
      .all(tipo, agora.getTime() - dias * 86_400_000, limite) as Array<{ dados: string; visto_em: number }>;
    return linhas.map((l) => ({ oferta: JSON.parse(l.dados) as Oferta, vistoEm: l.visto_em }));
  }

  /** Tipos de guia que têm produtos recentes, com a contagem. */
  tiposComProdutos(dias: number, agora: Date): Array<{ tipo: string; total: number }> {
    return this.db
      .prepare(`SELECT tipo, COUNT(*) AS total FROM guia_produtos WHERE visto_em >= ? GROUP BY tipo ORDER BY total DESC, tipo ASC`)
      .all(agora.getTime() - dias * 86_400_000) as Array<{ tipo: string; total: number }>;
  }

  salvarGuia(g: { arquivo: string; tipo: string; titulo: string; dados: string; atualizadoEm: number }): void {
    this.db
      .prepare(
        `INSERT INTO guias (arquivo, tipo, titulo, dados, atualizado_em) VALUES (?, ?, ?, ?, ?)
         ON CONFLICT (arquivo) DO UPDATE SET tipo = excluded.tipo, titulo = excluded.titulo, dados = excluded.dados, atualizado_em = excluded.atualizado_em`,
      )
      .run(g.arquivo, g.tipo, g.titulo, g.dados, g.atualizadoEm);
  }

  /** As páginas fixas de preço por produto (o endereço nunca muda depois de publicado). */
  paginasDePreco(): Array<{ arquivo: string; tipo: string; loja: Loja; idProduto: string; dados: string; atualizadoEm: number }> {
    const linhas = this.db.prepare(`SELECT arquivo, tipo, loja, id_produto, dados, atualizado_em FROM paginas_preco ORDER BY arquivo ASC`).all() as Array<{ arquivo: string; tipo: string; loja: Loja; id_produto: string; dados: string; atualizado_em: number }>;
    return linhas.map((l) => ({ arquivo: l.arquivo, tipo: l.tipo, loja: l.loja, idProduto: l.id_produto, dados: l.dados, atualizadoEm: l.atualizado_em }));
  }

  salvarPaginaDePreco(p: { arquivo: string; tipo: string; loja: Loja; idProduto: string; dados: string; atualizadoEm: number }): void {
    this.db
      .prepare(`INSERT INTO paginas_preco (arquivo, tipo, loja, id_produto, dados, atualizado_em) VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT (arquivo) DO UPDATE SET dados = excluded.dados, atualizado_em = excluded.atualizado_em`)
      .run(p.arquivo, p.tipo, p.loja, p.idProduto, p.dados, p.atualizadoEm);
  }

  /** Guias publicados (a última versão boa de cada um). Eles não saem do ar por falta de produtos novos. */
  guiasSalvos(): Array<{ arquivo: string; tipo: string; titulo: string; dados: string; atualizadoEm: number }> {
    const linhas = this.db.prepare(`SELECT arquivo, tipo, titulo, dados, atualizado_em FROM guias ORDER BY arquivo ASC`).all() as Array<{ arquivo: string; tipo: string; titulo: string; dados: string; atualizado_em: number }>;
    return linhas.map((l) => ({ arquivo: l.arquivo, tipo: l.tipo, titulo: l.titulo, dados: l.dados, atualizadoEm: l.atualizado_em }));
  }

  /** Texto guardado sob a chave, desde que tenha sido escrito há no máximo `validadeEmDias`. */
  /** Guarda o post publicado no Instagram e o link que vai no direct de quem comentar "QUERO" nele. */
  registrarMidiaDoInstagram(mediaId: string, tipo: string, titulo: string, link: string, agora: Date): void {
    this.db.prepare(`INSERT OR REPLACE INTO instagram_midias (media_id, tipo, titulo, link, publicado_em) VALUES (?, ?, ?, ?, ?)`).run(mediaId, tipo, titulo, link, agora.getTime());
  }

  /** Cupom achado pelo garimpo, esperando a sua aprovação no Telegram. Devolve o id, ou undefined se esse cupom já foi visto antes. */
  novoCandidatoDeCupom(chave: string, dados: string, agora: Date): number | undefined {
    const r = this.db.prepare(`INSERT OR IGNORE INTO cupons_candidatos (chave, dados, criado_em) VALUES (?, ?, ?)`).run(chave, dados, agora.getTime());
    return Number(r.changes) > 0 ? Number(r.lastInsertRowid) : undefined;
  }

  /** Aprova ('aprovado') ou recusa ('recusado'/'ignorado') um candidato que ainda está pendente. Devolve se mudou algo. */
  decidirCandidatoDeCupom(id: number, estado: 'aprovado' | 'recusado' | 'ignorado'): boolean {
    return Number(this.db.prepare(`UPDATE cupons_candidatos SET estado = ? WHERE id = ? AND estado = 'pendente'`).run(estado, id).changes) > 0;
  }

  /** Os dados (JSON) dos candidatos num estado. */
  candidatosDeCupom(estado: string): string[] {
    return (this.db.prepare(`SELECT dados FROM cupons_candidatos WHERE estado = ? ORDER BY id`).all(estado) as Array<{ dados: string }>).map((l) => l.dados);
  }

  /** Quantos candidatos já foram enviados para aprovação hoje. */
  candidatosDeHoje(agora: Date): number {
    const desde = Date.parse(`${diaDe(agora)}T00:00:00-03:00`);
    return Number((this.db.prepare(`SELECT COUNT(*) AS n FROM cupons_candidatos WHERE criado_em >= ?`).get(desde) as { n: number }).n);
  }

  /** Consulta só de leitura (resumos): aceita apenas SELECT. */
  consultar<T>(sql: string, ...args: Array<string | number>): T[] {
    if (!/^\s*select\s/i.test(sql)) throw new Error('consultar() só aceita SELECT');
    return this.db.prepare(sql).all(...args) as T[];
  }

  /** Ajustes definidos por comando no Telegram (src/comandos.ts): valem por cima do ajustes.env. */
  ajustesDeComando(): Record<string, string> {
    return Object.fromEntries((this.db.prepare(`SELECT chave, valor FROM ajustes_por_comando`).all() as Array<{ chave: string; valor: string }>).map((l) => [l.chave, l.valor]));
  }

  salvarAjusteDeComando(chave: string, valor: string): void {
    this.db.prepare(`INSERT INTO ajustes_por_comando (chave, valor) VALUES (?, ?) ON CONFLICT (chave) DO UPDATE SET valor = excluded.valor`).run(chave, valor);
  }

  /** Anota o formato de gancho de texto de um Reel publicado, para comparar o alcance de cada formato depois. */
  anotarGanchoDaMidia(mediaId: string, gancho: string, agora: Date): void {
    this.db
      .prepare(`INSERT INTO instagram_metricas (media_id, formato, legenda, gancho, publicado_em, atualizado_em) VALUES (?, 'reel', '', ?, ?, 0) ON CONFLICT (media_id) DO UPDATE SET gancho = excluded.gancho`)
      .run(mediaId, gancho, agora.getTime());
  }

  /** Guarda os números de um post (o gancho anotado na publicação fica). */
  salvarMetricas(m: { mediaId: string; formato: string; legenda: string; publicadoEm: number; metricas: Record<string, number> }, agora: Date): void {
    this.db
      .prepare(
        `INSERT INTO instagram_metricas (media_id, formato, legenda, publicado_em, metricas, atualizado_em) VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT (media_id) DO UPDATE SET formato = excluded.formato, legenda = excluded.legenda, publicado_em = excluded.publicado_em, metricas = excluded.metricas, atualizado_em = excluded.atualizado_em`,
      )
      .run(m.mediaId, m.formato, m.legenda, m.publicadoEm, JSON.stringify(m.metricas), agora.getTime());
  }

  /** Os posts com números lidos, publicados nos últimos `dias`. */
  metricasDoInstagram(dias: number, agora: Date): Array<{ mediaId: string; formato: string; legenda: string; gancho: string; publicadoEm: number; metricas: Record<string, number> }> {
    const linhas = this.db.prepare(`SELECT * FROM instagram_metricas WHERE publicado_em >= ? AND atualizado_em > 0 ORDER BY publicado_em DESC`).all(agora.getTime() - dias * 86_400_000) as Array<Record<string, any>>;
    return linhas.map((l) => ({ mediaId: l.media_id, formato: l.formato, legenda: l.legenda, gancho: l.gancho, publicadoEm: l.publicado_em, metricas: JSON.parse(l.metricas) }));
  }

  /** Posts publicados nos últimos `dias` (o Instagram só deixa responder no direct comentários de até 7 dias), do mais novo ao mais antigo. */
  midiasRecentesDoInstagram(dias: number, agora: Date): Array<{ mediaId: string; tipo: string; titulo: string; link: string }> {
    return (this.db.prepare(`SELECT media_id, tipo, titulo, link FROM instagram_midias WHERE publicado_em >= ? ORDER BY publicado_em DESC`).all(agora.getTime() - dias * 86_400_000) as Array<{ media_id: string; tipo: string; titulo: string; link: string }>).map((l) => ({ mediaId: l.media_id, tipo: l.tipo, titulo: l.titulo, link: l.link }));
  }

  comentarioRespondido(commentId: string): boolean {
    return Boolean(this.db.prepare(`SELECT 1 FROM instagram_respostas WHERE comment_id = ?`).get(commentId));
  }

  /** Marca o comentário como tratado (respondido ou não, para nunca mandar duas vezes nem insistir num que o Instagram recusou). */
  marcarComentario(commentId: string, ok: boolean, agora: Date): void {
    this.db.prepare(`INSERT OR REPLACE INTO instagram_respostas (comment_id, respondido_em, ok) VALUES (?, ?, ?)`).run(commentId, agora.getTime(), ok ? 1 : 0);
  }

  /** Tira a anotação de um comentário (o direct não chegou a sair por um problema do app, não do comentário: ele pode ser tentado de novo). */
  esquecerComentario(commentId: string): void {
    this.db.prepare(`DELETE FROM instagram_respostas WHERE comment_id = ?`).run(commentId);
  }

  /** Quantos links o robô mandou no direct nos últimos `dias`. */
  respostasNoDirect(dias: number, agora: Date): number {
    return Number((this.db.prepare(`SELECT COUNT(*) AS n FROM instagram_respostas WHERE ok = 1 AND respondido_em >= ?`).get(agora.getTime() - dias * 86_400_000) as { n: number }).n);
  }

  textoSalvo(chave: string, validadeEmDias: number, agora: Date): string | undefined {
    const linha = this.db.prepare(`SELECT texto FROM textos WHERE chave = ? AND criado_em >= ?`).get(chave, agora.getTime() - validadeEmDias * 86_400_000) as { texto: string } | undefined;
    return linha?.texto;
  }

  salvarTexto(chave: string, texto: string, agora: Date): void {
    this.db
      .prepare(`INSERT INTO textos (chave, texto, criado_em) VALUES (?, ?, ?) ON CONFLICT (chave) DO UPDATE SET texto = excluded.texto, criado_em = excluded.criado_em`)
      .run(chave, texto, agora.getTime());
  }

  salvarPost(p: PostSalvo): void {
    this.db
      .prepare(
        `INSERT INTO posts (arquivo, dia, tema, titulo, dados, atualizado_em) VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT (arquivo) DO UPDATE SET dia = excluded.dia, tema = excluded.tema, titulo = excluded.titulo, dados = excluded.dados, atualizado_em = excluded.atualizado_em`,
      )
      .run(p.arquivo, p.dia, p.tema, p.titulo, p.dados, p.atualizadoEm);
  }

  /** Todos os posts no ar, do dia mais novo para o mais antigo; dentro do dia, o post geral vem primeiro. */
  postsSalvos(): PostSalvo[] {
    const linhas = this.db
      .prepare(`SELECT arquivo, dia, tema, titulo, dados, atualizado_em FROM posts ORDER BY dia DESC, (tema = 'todas') DESC, arquivo ASC`)
      .all() as Array<{ arquivo: string; dia: string; tema: string; titulo: string; dados: string; atualizado_em: number }>;
    return linhas.map((l) => ({ arquivo: l.arquivo, dia: l.dia, tema: l.tema, titulo: l.titulo, dados: l.dados, atualizadoEm: l.atualizado_em }));
  }

  /** Apaga os posts de dias anteriores a `dia` (AAAA-MM-DD). Devolve quantos saíram. */
  removerPostsAntesDe(dia: string): number {
    return Number(this.db.prepare(`DELETE FROM posts WHERE dia < ?`).run(dia).changes);
  }

  /**
   * Faxina: apaga o que não é mais usado, para o banco não crescer sem parar.
   * (Histórico de preços de 90 dias, posts do canal de 90 dias, produtos e textos antigos.)
   */
  /** O número fixo da oferta (o "Oferta nº 247" do post): o mesmo link sempre tem o mesmo número. A contagem começa em 101. */
  numeroDaOferta(o: { link: string; titulo: string; imagem?: string; loja?: string }, agora: Date): number {
    this.db
      .prepare(
        `INSERT INTO ofertas_numeradas (numero, link, titulo, imagem, loja, visto_em) VALUES ((SELECT COALESCE(MAX(numero), 100) + 1 FROM ofertas_numeradas), ?, ?, ?, ?, ?)
         ON CONFLICT (link) DO UPDATE SET titulo = excluded.titulo, imagem = COALESCE(excluded.imagem, ofertas_numeradas.imagem), visto_em = excluded.visto_em`,
      )
      .run(o.link, o.titulo, o.imagem ?? null, o.loja ?? null, agora.getTime());
    return Number((this.db.prepare(`SELECT numero FROM ofertas_numeradas WHERE link = ?`).get(o.link) as { numero: number }).numero);
  }

  /** Várias gravações numa ida só ao disco (milhares de números novos, um a um, levariam minutos). Se algo falhar, nada fica pela metade. */
  juntando<T>(fazer: () => T): T {
    this.db.exec('BEGIN');
    try {
      const r = fazer();
      this.db.exec('COMMIT');
      return r;
    } catch (e) {
      this.db.exec('ROLLBACK');
      throw e;
    }
  }

  /** Grava um número escolhido (o que já está desenhado num vídeo). Os próximos automáticos continuam depois do mais alto. */
  reservarNumero(numero: number, o: { link: string; titulo: string; imagem?: string; loja?: string }, agora: Date): void {
    this.db.prepare(`INSERT OR IGNORE INTO ofertas_numeradas (numero, link, titulo, imagem, loja, visto_em) VALUES (?, ?, ?, ?, ?, ?)`).run(numero, o.link, o.titulo, o.imagem ?? null, o.loja ?? null, agora.getTime());
  }

  /** As ofertas numeradas, da mais nova para a mais antiga (para a busca por número da página da bio). */
  ofertasNumeradas(limite = 1500): Array<{ numero: number; link: string; titulo: string; imagem?: string; loja?: string }> {
    const linhas = this.db.prepare(`SELECT numero, link, titulo, imagem, loja FROM ofertas_numeradas ORDER BY visto_em DESC, numero DESC LIMIT ?`).all(limite) as Array<{ numero: number; link: string; titulo: string; imagem: string | null; loja: string | null }>;
    return linhas.map((l) => ({ numero: Number(l.numero), link: l.link, titulo: l.titulo, imagem: l.imagem ?? undefined, loja: l.loja ?? undefined }));
  }

  limpar(agora: Date): void {
    const t = agora.getTime();
    // Números de oferta valem 120 dias depois da última vez que o produto saiu. O mais alto nunca é apagado, para um número não voltar.
    this.db.prepare(`DELETE FROM ofertas_numeradas WHERE visto_em < ? AND numero < (SELECT MAX(numero) FROM ofertas_numeradas)`).run(t - 120 * 86_400_000);
    this.db.prepare(`DELETE FROM precos WHERE dia < ?`).run(diasAtras(agora, 90));
    this.db.prepare(`DELETE FROM vendas_por_dia WHERE dia < ?`).run(diasAtras(agora, 10));
    this.db.prepare(`DELETE FROM instagram_midias WHERE publicado_em < ?`).run(t - 14 * 86_400_000);
    this.db.prepare(`DELETE FROM instagram_respostas WHERE respondido_em < ?`).run(t - 30 * 86_400_000);
    this.db.prepare(`DELETE FROM instagram_metricas WHERE publicado_em < ?`).run(t - 60 * 86_400_000);
    this.db.prepare(`DELETE FROM postados WHERE postado_em < ?`).run(t - 90 * 86_400_000);
    this.db.prepare(`DELETE FROM cupons_postados WHERE postado_em < ?`).run(t - 90 * 86_400_000);
    this.db.prepare(`DELETE FROM cupons_candidatos WHERE criado_em < ?`).run(t - 30 * 86_400_000);
    this.db.prepare(`DELETE FROM campanhas_postadas WHERE postado_em < ?`).run(t - 90 * 86_400_000);
    this.db.prepare(`DELETE FROM vendas WHERE comprado_em < ?`).run(t - 120 * 86_400_000);
    this.db.prepare(`DELETE FROM whatsapp_saida WHERE criado_em < ?`).run(t - 2 * 86_400_000);
    this.db.prepare(`DELETE FROM social_saida WHERE criado_em < ?`).run(t - 2 * 86_400_000);
    // Publicado vira só um registro (leve) e fica 30 dias, para o robô saber que assunto já usou; o que não saiu perde a validade em 2 dias.
    this.db.prepare(`DELETE FROM instagram_carrosseis WHERE criado_em < ?`).run(t - 30 * 86_400_000);
    this.db.prepare(`DELETE FROM instagram_carrosseis WHERE publicado_em IS NULL AND criado_em < ?`).run(t - 2 * 86_400_000);
    this.db.prepare(`DELETE FROM instagram_reels WHERE criado_em < ?`).run(t - 30 * 86_400_000);
    this.db.prepare(`DELETE FROM instagram_reels WHERE publicado_em IS NULL AND criado_em < ?`).run(t - 2 * 86_400_000);
    this.db.prepare(`DELETE FROM pinterest_pins WHERE criado_em < ?`).run(t - 8 * 86_400_000);
    this.db.prepare(`DELETE FROM produtos WHERE visto_em < ?`).run(t - 7 * 86_400_000);
    this.db.prepare(`DELETE FROM guia_produtos WHERE visto_em < ?`).run(t - 30 * 86_400_000);
    this.db.prepare(`DELETE FROM textos WHERE criado_em < ? AND chave LIKE 'produto:%'`).run(t - 30 * 86_400_000);
    this.db.prepare(`DELETE FROM textos WHERE criado_em < ? AND chave NOT LIKE 'produto:%' AND chave NOT LIKE 'indexnow:%' AND chave NOT LIKE 'reel:%'`).run(t - 3 * 86_400_000);
    this.db.prepare(`DELETE FROM textos WHERE criado_em < ? AND chave LIKE 'reel:%'`).run(t - 30 * 86_400_000);
    this.db.prepare(`DELETE FROM textos WHERE criado_em < ? AND chave LIKE 'indexnow:%'`).run(t - 30 * 86_400_000);
    // A arte (svg e foto) só serve para refazer os PNGs das últimas HORAS (12 h): depois disso fica só a oferta. É isso que mantém o arquivo do banco
    // longe do limite de 100 MB do GitHub (se passar, a rodada deixa de guardar o banco e o robô perde o que fez).
    this.db.prepare(`UPDATE social_saida SET svg = NULL, imagem = NULL WHERE criado_em < ? AND (svg IS NOT NULL OR imagem IS NOT NULL)`).run(t - 14 * 3_600_000);
    this.db.exec('VACUUM');
    // Rede de segurança: se mesmo assim o arquivo passar de 85 MB, joga fora a arte de tudo que não é da última hora.
    if (this.tamanhoEmMb() > 85) {
      this.db.prepare(`UPDATE social_saida SET svg = NULL, imagem = NULL WHERE criado_em < ?`).run(t - 3_600_000);
      this.db.exec('VACUUM');
    }
  }

  /** Tamanho do arquivo do banco, em MB (páginas x tamanho da página). */
  tamanhoEmMb(): number {
    const paginas = (this.db.prepare('PRAGMA page_count').get() as { page_count: number }).page_count;
    const tamanho = (this.db.prepare('PRAGMA page_size').get() as { page_size: number }).page_size;
    return (paginas * tamanho) / 1_000_000;
  }

  fechar(): void {
    this.db.close();
  }
}
