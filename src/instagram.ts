import { legendaDosDados, type DadosDoReelDeDados } from './dados.ts';
import { contemPalavra, normalizar } from './categoria.ts';
import { comCodigo, comLinkNaLegenda, type ProdutoNumerado } from './codigo.ts';
import { destinosAbertos, type Config } from './config.ts';
import type { Banco } from './db.ts';
import { diaDe, horaDe } from './db.ts';
import { CHAVE_DIRECT_BLOQUEADO, HORAS_DO_SOCIAL, comentaQueroAtivo, marcaDoToken, textoAlternativo, arquivoDaArte, arquivosDoCarrossel, legendaDoCarrossel, montarLegenda, totalDeImagens, type DadosDoCarrossel, type Fetch } from './social.ts';
import { Telegram } from './telegram.ts';
import { legendaDoQuiz, legendaParaTikTokEShorts, type DadosDoQuiz } from './quiz.ts';
import { arquivoNoSite, lerReelsAgendados, reelsNaHora, reservarNumerosDosAgendados } from './agendados.ts';
import { arquivoDoReel, legendaDoDestaque, legendaDoReel, type DadosDoDestaque, type DadosDoReel } from './reel.ts';
import { linhaDeChegada, linhaDeOntem, numerosDoGrupo } from './grupo.ts';
import type { OfertaAvaliada } from './types.ts';
import { ganchoDoReel } from './ganchos.ts';
import { campanhaDeHoje, carregarCampanhas } from './datas.ts';
import { arquivoDoStoryDeDados, chaveDoStoryPublicado, storyDaVez } from './stories.ts';
import { arquivoDaData, arquivoDoConviteDoStory, arquivoDoResumo, chaveDaDataPublicada, chaveDoConviteDoStory, chaveDoResumoPublicado, conviteDaVez } from './vitrine.ts';

const BASE = 'https://graph.instagram.com/v23.0';
/**
 * Descreve o token SEM revelá-lo (vai para o aviso do robô, que é público): tamanho, as 2 primeiras letras e os defeitos comuns de colagem
 * (espaço, quebra de linha, aspas, dois pontos de token do Telegram). Serve para achar o defeito do secret sem ninguém ver a chave.
 */
export function descreverToken(token: string): string {
  const t = String(token ?? '');
  const defeitos: string[] = [];
  if (!t) return 'o secret INSTAGRAM_TOKEN está vazio';
  if (/\s/.test(t)) defeitos.push(/\n|\r/.test(t) ? 'tem quebra de linha ou espaço' : 'tem espaço');
  if (/["'`]/.test(t)) defeitos.push('tem aspas');
  if (t.includes(':')) defeitos.push('tem dois pontos (parece token do Telegram)');
  if (/^\d{15,}$/.test(t.trim())) defeitos.push('só tem números (parece o ID da conta)');
  if (t.length < 100) defeitos.push('curto demais para um token do Instagram');
  return `diagnóstico do token: ${t.length} caracteres, começa com "${t.trim().slice(0, 2)}"${defeitos.length ? `, ${defeitos.join(', ')}` : ', formato parece normal'}`;
}

/** Em que momento do Reel (ms) fica a capa. */
export const CAPA_DO_REEL_MS = 3000;
const pausa = (ms: number) => new Promise((r) => setTimeout(r, ms));

export class ErroInstagram extends Error {
  /** Verdadeiro quando repetir na mesma rodada não adianta (token vencido, permissão). */
  fatal: boolean;
  constructor(mensagem: string, fatal: boolean) {
    super(mensagem);
    this.fatal = fatal;
  }
}

/** Cliente mínimo da API do Instagram com Instagram Login (conta profissional). */
export class Instagram {
  private token: string;
  private userId: string;
  private fetchFn: Fetch;
  private esperaMs: number;

  constructor(token: string, userId: string, fetchFn: Fetch = fetch, esperaMs = 3000) {
    this.token = token;
    this.userId = userId;
    this.fetchFn = fetchFn;
    this.esperaMs = esperaMs;
  }

  private async chamar(metodo: 'GET' | 'POST', caminho: string, params: Record<string, string> = {}): Promise<any> {
    const corpo = new URLSearchParams({ ...params, access_token: this.token });
    let r: Response;
    try {
      r = await this.fetchFn(metodo === 'GET' ? `${BASE}/${caminho}?${corpo}` : `${BASE}/${caminho}`, {
        method: metodo,
        headers: metodo === 'POST' ? { 'content-type': 'application/x-www-form-urlencoded' } : undefined,
        body: metodo === 'POST' ? corpo : undefined,
        signal: AbortSignal.timeout(30_000),
      });
    } catch (e) {
      throw new ErroInstagram(`Sem conexão com o Instagram: ${(e as Error).message}`, false);
    }
    const dados = (await r.json().catch(() => ({}))) as any;
    if (r.ok && !dados.error) return dados;
    const erro = dados.error ?? {};
    // 190 = token inválido ou vencido; 10 e 200 = falta de permissão.
    const fatal = erro.code === 190 || erro.code === 10 || erro.code === 200 || r.status === 401 || r.status === 403;
    const codigo = `${r.status}${erro.code ? `/${erro.code}` : ''}${erro.error_subcode ? `/${erro.error_subcode}` : ''}`;
    const detalhe = erro.error_user_msg && erro.error_user_msg !== erro.message ? ` (${erro.error_user_msg})` : '';
    const dica = erro.code === 190 ? ` [${descreverToken(this.token)}]` : '';
    throw new ErroInstagram(`Instagram recusou (${codigo}): ${erro.message ?? 'erro desconhecido'}${detalhe}${dica}`, fatal);
  }

  /** Confere o token e o ID da conta, sem postar nada. */
  async checar(): Promise<string> {
    const eu = await this.chamar('GET', this.userId, { fields: 'username' });
    return `conta @${eu.username ?? this.userId}`;
  }

  /** Cria o contêiner de mídia e espera o Instagram terminar de processar a imagem. Devolve o id do contêiner. */
  private async criarContainer(params: Record<string, string>, verificacoes = 10): Promise<string> {
    const container = await this.chamar('POST', `${this.userId}/media`, params);
    // A imagem leva alguns segundos para ser processada (um vídeo leva bem mais); espera pelas verificações.
    let pronto = false;
    for (let i = 0; i < verificacoes; i++) {
      const st = await this.chamar('GET', container.id, { fields: 'status_code' });
      if (st.status_code === 'FINISHED') {
        pronto = true;
        break;
      }
      if (st.status_code === 'ERROR' || st.status_code === 'EXPIRED') throw new ErroInstagram(`O Instagram não processou a mídia (${st.status_code}).`, false);
      await pausa(this.esperaMs);
    }
    if (!pronto && verificacoes > 10) throw new ErroInstagram('O Instagram demorou demais para processar o vídeo.', false);
    return container.id as string;
  }

  private async publicar(params: Record<string, string>, verificacoes = 10): Promise<string> {
    const container = await this.criarContainer(params, verificacoes);
    // Às vezes o Instagram ainda não liberou o contêiner e recusa a publicação ("The requested resource does not exist"):
    // espera um pouco e tenta de novo com o mesmo contêiner (3 tentativas). Token vencido ou falta de permissão não se repete.
    for (let tentativa = 1; ; tentativa++) {
      try {
        const feito = await this.chamar('POST', `${this.userId}/media_publish`, { creation_id: container });
        return feito.id as string;
      } catch (e) {
        if (tentativa >= 3 || !(e instanceof ErroInstagram) || e.fatal) throw e;
        await pausa(this.esperaMs * 2);
      }
    }
  }

  /** Foto do feed. Com `alt`, vai o texto alternativo da imagem; se o Instagram recusar o campo, publica sem ele (o post não pode parar por isso). */
  async publicarFoto(urlDaImagem: string, legenda: string, alt?: string): Promise<string> {
    if (!alt) return this.publicar({ image_url: urlDaImagem, caption: legenda });
    try {
      return await this.publicar({ image_url: urlDaImagem, caption: legenda, alt_text: alt });
    } catch (e) {
      if (e instanceof ErroInstagram && !e.fatal && /alt_text/i.test(e.message)) return this.publicar({ image_url: urlDaImagem, caption: legenda });
      throw e;
    }
  }

  /** Carrossel de 2 a 10 imagens: cada imagem vira um contêiner "filho" e o contêiner do carrossel leva a legenda. */
  async publicarCarrossel(urls: string[], legenda: string): Promise<string> {
    if (urls.length < 2 || urls.length > 10) throw new ErroInstagram('Um carrossel precisa de 2 a 10 imagens.', false);
    const filhos: string[] = [];
    for (const url of urls) filhos.push(await this.criarContainer({ image_url: url, is_carousel_item: 'true' }));
    return this.publicar({ media_type: 'CAROUSEL', children: filhos.join(','), caption: legenda });
  }

  /**
   * Reel (vídeo vertical em mp4 já no ar no site). O Instagram leva de alguns segundos a poucos minutos para processar o vídeo.
   * A capa é o quadro de 1 segundo (e não o primeiro, em que o produto ainda está entrando e o texto, transparente): a frase do gancho já
   * está inteira e nítida.
   */
  publicarReel(urlDoVideo: string, legenda: string, capaMs: number = CAPA_DO_REEL_MS): Promise<string> {
    return this.publicar({ media_type: 'REELS', video_url: urlDoVideo, caption: legenda, share_to_feed: 'true', thumb_offset: String(Math.max(0, Math.round(capaMs))) }, 60);
  }

  /** Comentários de um post (só os de primeiro nível; as respostas não entram). */
  async comentarios(mediaId: string): Promise<Array<{ id: string; texto: string; usuario?: string }>> {
    const r = await this.chamar('GET', `${mediaId}/comments`, { fields: 'id,text,username', limit: '50' });
    return ((r.data ?? []) as any[]).map((c) => ({ id: String(c.id), texto: String(c.text ?? ''), usuario: c.username }));
  }

  private usuarioCache?: string;

  /** O @ da própria conta (para o robô não responder aos comentários que ele mesmo faz). */
  async meuUsuario(): Promise<string | undefined> {
    if (this.usuarioCache === undefined) this.usuarioCache = String((await this.chamar('GET', this.userId, { fields: 'username' })).username ?? '').toLowerCase();
    return this.usuarioCache || undefined;
  }

  /** Quantos comentários o Instagram diz que o post tem (inclui os que o app não pode ler), ou undefined se não informou. */
  async contagemDeComentarios(mediaId: string): Promise<number | undefined> {
    const r = await this.chamar('GET', mediaId, { fields: 'comments_count' });
    const n = Number(r?.comments_count);
    return Number.isFinite(n) ? n : undefined;
  }

  /** Resposta privada a um comentário: a mensagem chega no direct de quem comentou (o Instagram aceita uma por comentário, em até 7 dias). */
  async mandarNoDirect(commentId: string, texto: string): Promise<void> {
    await this.chamar('POST', `${this.userId}/messages`, { recipient: JSON.stringify({ comment_id: commentId }), message: JSON.stringify({ text: texto }) });
  }

  /** Os posts mais recentes da conta (feed, carrossel e Reels; os Stories não aparecem aqui). */
  async midiasRecentes(limite = 40): Promise<Array<{ id: string; formato: string; legenda: string; publicadoEm: number }>> {
    const r = await this.chamar('GET', `${this.userId}/media`, { fields: 'id,media_type,media_product_type,caption,timestamp', limit: String(limite) });
    return ((r.data ?? []) as any[]).map((m) => ({
      id: String(m.id),
      formato: m.media_product_type === 'REELS' ? 'reel' : m.media_type === 'CAROUSEL_ALBUM' ? 'carrossel' : 'feed',
      legenda: String(m.caption ?? ''),
      publicadoEm: Date.parse(m.timestamp ?? '') || 0,
    }));
  }

  /**
   * Os números de um post. Se o Instagram recusar alguma métrica da lista (ele muda os nomes de tempos em tempos), tenta de novo com as
   * básicas. Precisa da permissão instagram_business_manage_insights no token.
   */
  async metricas(mediaId: string, reel: boolean): Promise<Record<string, number>> {
    const basicas = ['reach', 'views', 'saved', 'shares', 'likes', 'comments', 'total_interactions'];
    const listas = reel ? [[...basicas, 'ig_reels_avg_watch_time'], basicas, ['reach', 'saved', 'likes', 'comments']] : [basicas, ['reach', 'saved', 'likes', 'comments']];
    let ultimo: unknown;
    for (const lista of listas) {
      try {
        const r = await this.chamar('GET', `${mediaId}/insights`, { metric: lista.join(',') });
        const saida: Record<string, number> = {};
        for (const m of (r.data ?? []) as any[]) {
          const v = Number(m.values?.[0]?.value ?? m.total_value?.value);
          if (Number.isFinite(v)) saida[m.name] = v;
        }
        return saida;
      } catch (e) {
        if (e instanceof ErroInstagram && e.fatal) throw e;
        ultimo = e;
      }
    }
    throw ultimo;
  }

  /** Resposta pública ao comentário ("te mandei no direct"), que mostra para quem passa que funciona. */
  async responderComentario(commentId: string, texto: string): Promise<void> {
    await this.chamar('POST', `${commentId}/replies`, { message: texto });
  }

  /** Story pela API não aceita legenda nem adesivos. */
  publicarStory(urlDaImagem: string): Promise<string> {
    return this.publicar({ image_url: urlDaImagem, media_type: 'STORIES' });
  }
}

export interface ResumoDoInstagram {
  feed: number;
  stories: number;
  reels: number;
  avisos: string[];
}

/** Dias desde a data no formato AAAA-MM-DD; undefined se a data for inválida. */
export function diasDesde(data: string, agora: Date): number | undefined {
  const t = Date.parse(`${data}T12:00:00Z`);
  return Number.isFinite(t) ? Math.floor((agora.getTime() - t) / 86_400_000) : undefined;
}

/** Aviso quando o token de 60 dias está para vencer (a data de criação é informada em INSTAGRAM_TOKEN_DATA). */
export function avisoDoToken(config: Config, agora: Date): string | undefined {
  if (!config.instagram.ativo || !config.instagram.tokenData) return undefined;
  const dias = diasDesde(config.instagram.tokenData, agora);
  if (dias === undefined) return 'INSTAGRAM_TOKEN_DATA não é uma data válida (use AAAA-MM-DD).';
  if (dias >= 60) return 'O token do Instagram venceu. Gere um novo e atualize o Secret INSTAGRAM_TOKEN e a data INSTAGRAM_TOKEN_DATA.';
  if (dias >= 50) return `O token do Instagram vence em ${60 - dias} dias. Gere um novo e atualize o Secret INSTAGRAM_TOKEN e a data INSTAGRAM_TOKEN_DATA.`;
  return undefined;
}

/** Nota alta, muitas vendas e sem palavras que passam desconfiança (genérico, paralelo...). Sem nota ou sem vendas informadas, não passa. */
export function passaNoFiltroDoInstagram(o: OfertaAvaliada, ig: Config['instagram']): boolean {
  // Só os nichos escolhidos (INSTAGRAM_NICHOS) vão para o Instagram; os outros seguem para o Telegram e o WhatsApp.
  if (ig.nichos.length && !ig.nichos.includes(o.categoria)) return false;
  // Produto do ranking dos mais vendidos da loja já é campeão de vendas: se a loja não informou nota ou vendas, vale pelo ranking.
  if (o.nota ? o.nota < ig.notaMinima : !o.maisVendido) return false;
  if (o.vendas ? o.vendas < ig.vendasMinimas : !o.maisVendido) return false;
  const titulo = normalizar(o.titulo);
  return !ig.palavrasBloqueadas.some((p) => contemPalavra(titulo, p));
}

/** Diz no aviso qual publicação falhou (feed, Story...), mantendo se o erro é fatal. */
async function etapa<T>(nome: string, fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (e) {
    throw e instanceof ErroInstagram ? new ErroInstagram(`Instagram, ${nome}: ${e.message}`, e.fatal) : e;
  }
}

/** Só publica se o PNG já estiver no ar (o site é publicado no fim de cada rodada, então vale a partir da seguinte). */
async function pngNoAr(url: string, fetchFn: Fetch): Promise<boolean> {
  try {
    const r = await fetchFn(url, { method: 'HEAD', signal: AbortSignal.timeout(15_000) });
    return r.ok;
  } catch {
    return false;
  }
}

/**
 * Publica no Instagram as melhores ofertas postadas e ainda não enviadas: o feed (4:5, com legenda) e o Story (9:16).
 * Respeita horário, limite diário e escolhe a de maior pontuação primeiro.
 */
export async function publicarNoInstagram(banco: Banco, config: Config, agora: Date, fetchFn: Fetch = fetch, cliente?: Instagram): Promise<ResumoDoInstagram> {
  const resumo: ResumoDoInstagram = { feed: 0, stories: 0, reels: 0, avisos: [] };
  const ig = config.instagram;
  if (!ig.ativo) return resumo;
  const aviso = avisoDoToken(config, agora);
  if (aviso) resumo.avisos.push(aviso);
  if (!ig.token || !ig.userId) {
    resumo.avisos.push('Instagram ligado, mas faltam os Secrets INSTAGRAM_TOKEN e INSTAGRAM_USER_ID.');
    return resumo;
  }
  if (!config.blog.url) {
    resumo.avisos.push('O Instagram precisa do endereço público do blog (BLOG_URL) para buscar as imagens.');
    return resumo;
  }
  const hora = horaDe(agora);
  if (hora < config.ritmo.horaInicio || hora >= config.ritmo.horaFim) return resumo;

  const api = cliente ?? new Instagram(ig.token, ig.userId, fetchFn);
  const comentaQuero = comentaQueroAtivo(banco, config, agora);
  // "Oferta nº 247 · link na bio" na legenda (INSTAGRAM_CODIGO_NA_BIO): funciona mesmo quando o direct não chega.
  // INSTAGRAM_LINK_NA_LEGENDA: o link de afiliado do produto também vai escrito na legenda ("🛒 Link: ...").
  const codificar = (legenda: string, produtos: ProdutoNumerado[], direct = ig.directEuQuero) => {
    const comNumero = ig.codigoNaBio ? comCodigo(legenda, produtos, banco, agora, direct) : legenda;
    return ig.linkNaLegenda ? comLinkNaLegenda(comNumero, produtos) : comNumero;
  };
  const ontem = linhaDeOntem(numerosDoGrupo(banco, agora));
  const todos = banco
    .socialRecentes(HORAS_DO_SOCIAL, 50, agora)
    .map((l) => ({ ...l, oferta: JSON.parse(l.dados) as OfertaAvaliada }));
  // As lojas se alternam no Instagram: depois de publicar de uma, a próxima vem da outra (a de maior pontuação não ocupa tudo).
  const ultimaLoja = banco.ultimaLojaNoInstagram();
  // Perfil de achadinhos vive de confiança: só vai para o Instagram produto bem avaliado, muito vendido e com cara de marca.
  // Sem a foto do produto, a arte não vai para o Instagram (sairia um cartão vazio): a foto é tentada de novo nas próximas rodadas.
  const candidatos = todos.filter((c) => c.imagem && !ig.soNosReels.includes(c.oferta.categoria) && passaNoFiltroDoInstagram(c.oferta, ig)).sort((a, b) => (a.oferta.loja === ultimaLoja ? 1 : 0) - (b.oferta.loja === ultimaLoja ? 1 : 0) || b.oferta.pontos - a.oferta.pontos);

  const url = (chave: string, tipo: 'feed' | 'story') => `${config.blog.url}/social/${arquivoDaArte(chave, tipo)}`;
  const carrossel = ig.carrosselPorDia > 0 && banco.carrosseisPublicadosNoDia(agora) < ig.carrosselPorDia ? banco.carrosselPendente(agora) : undefined;
  if (!candidatos.length && !carrossel) {
    resumo.avisos.push(
      todos.length
        ? `Instagram: ${todos.length} ofertas recentes, mas nenhuma passa no filtro de qualidade (nota ${ig.notaMinima}+, ${ig.vendasMinimas}+ vendas, sem "genérico").`
        : 'Instagram: nenhuma oferta recente com arte pronta para publicar.',
    );
  }
  let esperando = 0;
  const noAr = async (u: string) => {
    const ok = await pngNoAr(u, fetchFn);
    if (!ok) esperando++;
    return ok;
  };
  // Limite por dia, no máximo um de cada tipo por rodada e um intervalo mínimo desde a última publicação (evita rajada, que o Instagram trata como spam).
  const podePublicar = (tipo: 'feed' | 'story') => {
    // Só nas horas escolhidas (horários em que o público está online); com a lista vazia vale o horário de postagem inteiro.
    const janelas = tipo === 'feed' ? ig.horariosFeed : ig.horariosStories;
    if (janelas.length > 0 && !janelas.includes(hora)) return false;
    const [porDia, intervaloMin, feitos] = tipo === 'feed' ? [ig.feedPorDia, ig.intervaloFeedMin, resumo.feed] : [ig.storiesPorDia, ig.intervaloStoryMin, resumo.stories];
    if (feitos >= 1 || banco.instagramNoDia(tipo, agora) >= porDia) return false;
    const ultimo = banco.ultimoInstagram(tipo);
    return ultimo === undefined || agora.getTime() - ultimo >= intervaloMin * 60_000;
  };
  try {
    // O carrossel do dia ocupa a vaga do feed da rodada (conta como post de feed): é a variação de formato do perfil.
    if (carrossel && podePublicar('feed')) {
      const dados = JSON.parse(carrossel.dados) as DadosDoCarrossel;
      const urls = arquivosDoCarrossel(carrossel.chave, totalDeImagens(dados)).map((a) => `${config.blog.url}/social/${a}`);
      let todasNoAr = true;
      for (const u of urls) {
        if (!(await noAr(u))) {
          todasNoAr = false;
          break;
        }
      }
      if (todasNoAr) {
        try {
          const id = await api.publicarCarrossel(urls, codificar(legendaDoCarrossel(dados, config, comentaQuero, ontem), dados.formato === 'achados' ? dados.itens.map((it) => it.oferta) : []));
          banco.marcarCarrosselPublicado(carrossel.chave, agora);
          if (id) {
            // Carrossel de achados: o "comenta 3" leva ao produto 3. Os outros formatos levam à página da bio.
            const produtos = dados.formato === 'achados' ? dados.itens.map((it, i) => ({ titulo: dados.nomes?.[i] || it.oferta.titulo, link: it.oferta.link })) : undefined;
            banco.registrarMidiaDoInstagram(id, 'carrossel', dados.titulo, produtos ? JSON.stringify(produtos) : paginaDaBio(config), agora);
          }
          resumo.feed++;
          await pausa(2000);
        } catch (e) {
          // O carrossel é um formato novo: se falhar, anota (3 tentativas no máximo) e os posts de foto seguem normalmente.
          banco.registrarFalhaDoCarrossel(carrossel.chave);
          resumo.avisos.push(`Instagram: o carrossel não saiu (tentativa ${carrossel.tentativas + 1} de 3): ${(e as Error).message}`);
          if (e instanceof ErroInstagram && e.fatal) throw e;
        }
      }
    }
    // Reel pronto e agendado (reels-prontos/): sai na hora marcada, uma vez só, e o "eu quero" leva ao link real do produto dele.
    let agendadoPublicado = false;
    for (const ag of reelsNaHora(lerReelsAgendados(), agora)) {
      if (banco.textoSalvo(`agendado:${ag.id}`, 60, agora)) continue;
      const video = `${config.blog.url}/social/${arquivoNoSite(ag)}`;
      if (!(await noAr(video))) continue;
      if (ag.numero && ig.codigoNaBio) {
        reservarNumerosDosAgendados(banco, agora, [ag]);
        // O vídeo mostra um número: se a legenda e a bio fossem dar outro, quem digitasse cairia no produto errado.
        const dado = banco.numeroDaOferta({ titulo: ag.titulo, link: ag.link, imagem: ag.imagem, loja: ag.loja }, agora);
        if (dado !== ag.numero) {
          resumo.avisos.push(`Instagram: o Reel agendado "${ag.titulo}" não saiu: o vídeo mostra a oferta nº ${ag.numero}, mas este link tem o nº ${dado}.`);
          continue;
        }
      }
      try {
        const id = await api.publicarReel(video, codificar(ag.legenda, [{ titulo: ag.titulo, link: ag.link }], ag.semEuQuero ? false : undefined), ag.capaMs);
        banco.salvarTexto(`agendado:${ag.id}`, agora.toISOString(), agora);
        if (id) {
          banco.registrarMidiaDoInstagram(id, 'reel', ag.titulo, ag.link, agora);
          banco.anotarGanchoDaMidia(id, 'pronto', agora);
        }
        resumo.reels++;
        agendadoPublicado = true;
        await pausa(2000);
      } catch (e) {
        resumo.avisos.push(`Instagram: o Reel agendado "${ag.titulo}" não saiu: ${(e as Error).message}`);
        if (e instanceof ErroInstagram && e.fatal) throw e;
      }
      break;
    }
    // O Reel do dia é um formato à parte (vídeo): tem o próprio limite diário e as próprias horas.
    const reel = agendadoPublicado ? undefined : ig.reelsPorDia > 0 && banco.reelsPublicadosNoDia(agora) < ig.reelsPorDia && (ig.horariosReels.length === 0 || ig.horariosReels.includes(hora)) ? banco.reelPendente(agora) : undefined;
    if (reel) {
      const video = `${config.blog.url}/social/${arquivoDoReel(reel.chave)}`;
      if (await noAr(video)) {
        try {
          const dadosDoReel = JSON.parse(reel.dados) as DadosDoReel | DadosDoQuiz | DadosDoDestaque | DadosDoReelDeDados;
          const legenda = dadosDoReel.formato === 'dados' ? legendaDosDados(dadosDoReel, config) : dadosDoReel.formato === 'quiz' ? legendaDoQuiz(dadosDoReel, config) : dadosDoReel.formato === 'destaque' ? legendaDoDestaque(dadosDoReel, config, comentaQuero, ontem) : legendaDoReel(dadosDoReel, config, comentaQuero, ontem);
          const doReel = dadosDoReel.formato === 'dados' ? [dadosDoReel.escolha.oferta] : dadosDoReel.formato === 'destaque' ? [dadosDoReel.item.oferta] : dadosDoReel.formato === 'reel' ? dadosDoReel.itens.map((it) => it.oferta) : [];
          const id = await api.publicarReel(video, codificar(legenda, doReel));
          banco.marcarReelPublicado(reel.chave, agora);
          if (id) {
            // Reel de produtos: guarda o nome e o link de cada um, na ordem (o "comenta 2" leva ao produto 2). O quiz leva à página da bio.
            const produtos = dadosDoReel.formato === 'reel' ? dadosDoReel.itens.map((it) => ({ titulo: it.oferta.titulo, link: it.oferta.link })) : undefined;
            // Destaque: um produto só, o "eu quero" leva direto a ele.
            const link = dadosDoReel.formato === 'dados' ? dadosDoReel.escolha.oferta.link : dadosDoReel.formato === 'destaque' ? dadosDoReel.item.oferta.link : produtos ? JSON.stringify(produtos) : paginaDaBio(config);
            banco.registrarMidiaDoInstagram(id, 'reel', dadosDoReel.titulo, link, agora);
            // O formato do gancho de texto (o mesmo que o vídeo usou: depende só dos produtos e da chave), para comparar o alcance.
            const ofertas = dadosDoReel.formato === 'reel' ? dadosDoReel.itens.map((it) => it.oferta) : dadosDoReel.formato === 'destaque' ? [dadosDoReel.item.oferta] : [];
            if (ofertas.length) banco.anotarGanchoDaMidia(id, ganchoDoReel(ofertas, reel.chave, ig.problemas).tipo, agora);
          }
          resumo.reels++;
          await pausa(2000);
          if (dadosDoReel.formato === 'quiz' && config.quiz.enviarPara && config.telegram.token) {
            // O quiz também vai para o TikTok e os Shorts: o robô manda o vídeo pronto, com a legenda, para o chat privado do dono.
            try {
              await new Telegram(config.telegram.token, config.quiz.enviarPara, fetchFn).enviarVideo(video, legendaParaTikTokEShorts(dadosDoReel));
            } catch (e) {
              resumo.avisos.push(`Quiz: não consegui mandar o vídeo para o seu Telegram privado: ${(e as Error).message}`);
            }
          }
        } catch (e) {
          banco.registrarFalhaDoReel(reel.chave);
          resumo.avisos.push(`Instagram: o Reel não saiu (tentativa ${reel.tentativas + 1} de 3): ${(e as Error).message}`);
          if (e instanceof ErroInstagram && e.fatal) throw e;
        }
      }
    }
    // Story da data grande de hoje (10.10, Black Friday...): uma vez por data e dia, a partir de INSTAGRAM_DATA_HORA, antes dos Stories de produto.
    const dataDeHoje = config.datas.ativo && ig.dataHora > 0 && hora >= ig.dataHora ? campanhaDeHoje(carregarCampanhas(config, agora), diaDe(agora)) : undefined;
    if (dataDeHoje && !banco.textoSalvo(chaveDaDataPublicada(dataDeHoje, agora), 1, agora)) {
      const arteDaData = `${config.blog.url}/social/${arquivoDaData(dataDeHoje, agora)}`;
      if (await noAr(arteDaData)) {
        await etapa(`Story da data ${dataDeHoje.nome}`, () => api.publicarStory(arteDaData));
        banco.salvarTexto(chaveDaDataPublicada(dataDeHoje, agora), arteDaData, agora);
        resumo.stories++;
        await pausa(2000);
      }
    }
    // Story "Hoje no grupo": uma vez por dia, a partir da hora do resumo. É o post que vende o grupo, por isso vem antes
    // dos Stories de produto (e ocupa a vaga de Story da rodada, para não sair dois Stories juntos).
    if (ig.resumoHora > 0 && hora >= ig.resumoHora && !banco.textoSalvo(chaveDoResumoPublicado(agora), 1, agora)) {
      const arte = `${config.blog.url}/social/${arquivoDoResumo(agora)}`;
      if (await noAr(arte)) {
        await etapa('Story "Hoje no grupo"', () => api.publicarStory(arte));
        banco.salvarTexto(chaveDoResumoPublicado(agora), arte, agora);
        resumo.stories++;
        await pausa(2000);
      }
    }
    // Story de dados (src/stories.ts) do horário de agora: um por horário e nunca junto com outro Story na mesma rodada.
    const storyDeDados = storyDaVez(config, agora);
    if (storyDeDados !== undefined && resumo.stories === 0 && !banco.textoSalvo(chaveDoStoryPublicado(agora, storyDeDados), 1, agora)) {
      const arte = `${config.blog.url}/social/${arquivoDoStoryDeDados(agora, storyDeDados)}`;
      if (await noAr(arte)) {
        await etapa('Story de dados', () => api.publicarStory(arte));
        banco.salvarTexto(chaveDoStoryPublicado(agora, storyDeDados), arte, agora);
        resumo.stories++;
        await pausa(2000);
      }
    }
    // Story de convite ao Telegram e ao canal do WhatsApp: nas horas de INSTAGRAM_CONVITE_STORIES_HORAS (no máximo 2 por dia), fora da cota
    // dos Stories de produto. Não sai junto com outro Story na mesma rodada; se a rodada já teve um, fica para a próxima.
    const convite = conviteDaVez(config, agora);
    if (convite !== undefined && resumo.stories === 0 && !banco.textoSalvo(chaveDoConviteDoStory(agora, convite), 1, agora)) {
      const arte = `${config.blog.url}/social/${arquivoDoConviteDoStory(agora, convite)}`;
      if (await noAr(arte)) {
        await etapa('Story de convite aos canais', () => api.publicarStory(arte));
        banco.salvarTexto(chaveDoConviteDoStory(agora, convite), arte, agora);
        resumo.stories++;
        await pausa(2000);
      }
    }
    for (const c of candidatos) {
      if (!c.igFeedEm && podePublicar('feed') && (await noAr(url(c.chave, 'feed')))) {
        const id = await etapa('post do feed', () => api.publicarFoto(url(c.chave, 'feed'), codificar(montarLegenda(c.oferta, config, comentaQuero, { chegada: linhaDeChegada(banco, c.oferta, agora), ontem }), [c.oferta]), textoAlternativo(c.oferta)));
        banco.marcarInstagram(c.chave, 'feed', agora);
        if (id) banco.registrarMidiaDoInstagram(id, 'feed', c.oferta.titulo, c.oferta.link, agora);
        resumo.feed++;
        await pausa(2000);
      }
      if (!c.igStoryEm && podePublicar('story') && (await noAr(url(c.chave, 'story')))) {
        await etapa('Story', () => api.publicarStory(url(c.chave, 'story')));
        banco.marcarInstagram(c.chave, 'story', agora);
        resumo.stories++;
        await pausa(2000);
      }
      if (resumo.feed >= 1 && resumo.stories >= 1) break;
    }
  } catch (e) {
    resumo.avisos.push((e as Error).message);
  }
  if (esperando && !resumo.feed && !resumo.stories) resumo.avisos.push(`Instagram: ${esperando} imagens ainda não estão no ar; saem na próxima rodada.`);
  return resumo;
}

/** Página com todas as ofertas do dia (link da bio): é o link do direct para carrossel e Reel, que mostram vários produtos. */
function paginaDaBio(config: Config): string {
  return `${config.blog.url.replace(/\/+$/, '')}/bio.html`;
}

/** Código do Instagram para "fora da janela permitida" ou "pessoa indisponível": vale só para aquele comentário, não para a conta. */
const ERROS_DO_COMENTARIO = /2534022|2018278|551\b|2018001/;

export interface ResumoDosComentarios {
  lidos: number;
  respondidos: number;
  avisos: string[];
}

/** Mensagem do direct: o link do produto (que leva ao preço de agora), o aviso de afiliado e o convite para o grupo. */
/** Versões do direct: a abertura, a linha do preço e o convite ao grupo, escolhidas pelo comentário para as mensagens não ficarem iguais. */
const ABERTURAS_1 = ['Oi! Aqui está o link que você pediu 👇', 'Que bom que você gostou! Olha o link 👇', 'Prontinho, aqui está o que você pediu 👇', 'Oi, tudo bem? Separei o link pra você 👇'];
const ABERTURAS_N = ['Oi! Aqui estão os links que você pediu 👇', 'Que bom que você gostou! Olha os links 👇', 'Prontinho, aqui está o que você pediu 👇', 'Oi, tudo bem? Separei os links pra você 👇'];
const AVISOS_DO_PRECO = ['O preço pode mudar a qualquer momento.', 'Lembrando: o preço muda de uma hora pra outra.', 'Confere o preço na loja antes de comprar, ele pode mudar.', 'Preço sujeito a mudança.'];
const CONVITES = [
  'Quer receber achados assim todo dia? Entra no grupo:',
  'Quer ver mais achados como esse? Tem um grupo grátis:',
  'Todo dia chegam achados novos no grupo. Entra aqui:',
  'Não quer perder os próximos? O grupo é grátis:',
];

/** Número estável de 0 a n-1 para o mesmo texto (o mesmo comentário sempre recebe a mesma versão). */
function variante(chave: string, n: number): number {
  let h = 0;
  for (const c of chave) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return h % n;
}

/** O link para onde o convite leva: o CANAL de WhatsApp (BLOG_WHATSAPP); sem canal, o grupo geral de WHATSAPP_DESTINOS. Vazio se não houver nenhum. */
export function linkDoGrupo(config: Config): string {
  const grupo = destinosAbertos(config).find((d) => /^https:\/\/chat\.whatsapp\.com\//i.test(d));
  return config.blog.whatsappLink || grupo || '';
}

const eLinkDeWhatsapp = (l: string) => /^https:\/\/(chat\.whatsapp\.com|whatsapp\.com\/channel)\//i.test(l);

/** O direct de quem pediu o grupo (comentou "grupo", ou "eu quero" num post de convite): só o link do grupo, sem aviso de preço. */
export function mensagemDoGrupo(link: string, chave = link): string {
  const aberturas = ['Oi! Aqui está o link do canal 👇', 'Que bom que você quer entrar! Olha o link 👇', 'Prontinho, aqui está o canal 👇', 'Oi, tudo bem? Separei o link do canal pra você 👇'];
  return [aberturas[variante(chave, aberturas.length)]!, '', `👉 ${link}`, '', 'É grátis e você sai quando quiser. As ofertas do dia chegam direto no seu WhatsApp, sem conversa e sem mostrar o seu número.'].join('\n');
}

export function mensagemDoDirect(titulo: string, link: string, config: Config, chave = link): string {
  // Post de convite ao grupo: o link do post já é o do grupo.
  if (eLinkDeWhatsapp(link)) return mensagemDoGrupo(link, chave);
  const grupo = linkDoGrupo(config);
  const curto = titulo.length > 80 ? `${titulo.slice(0, 80).replace(/\s+\S*$/, '')}…` : titulo;
  const linhas = [ABERTURAS_1[variante(chave, ABERTURAS_1.length)]!, '', `🛒 ${curto}`, `👉 ${link}`, '', AVISOS_DO_PRECO[variante(`a${chave}`, AVISOS_DO_PRECO.length)]!];
  if (grupo) linhas.push('', `📲 ${CONVITES[variante(`c${chave}`, CONVITES.length)]} ${grupo}`);
  return linhas.join('\n');
}

/** Produtos de um Reel guardados como lista ([{titulo, link}]), ou undefined se o post leva a um link só. */
function produtosDoPost(link: string): Array<{ titulo: string; link: string }> | undefined {
  if (!link.startsWith('[')) return undefined;
  try {
    const lista = JSON.parse(link) as Array<{ titulo: string; link: string }>;
    return Array.isArray(lista) && lista.length ? lista : undefined;
  } catch {
    return undefined;
  }
}

/**
 * A mensagem do direct para um comentário, ou undefined se o comentário não pediu nada. No Reel de produtos, o número comentado ("2",
 * "quero o 3") leva ao link daquele produto; "quero" sem número leva aos links de todos. Nos outros posts, uma das palavras leva ao link do post.
 */
export function mensagemParaOComentario(texto: string, midia: { titulo: string; link: string }, palavras: string[], config: Config, idDoComentario = texto): string | undefined {
  // "Grupo" no comentário (em qualquer post): o link do grupo, sem o produto.
  const grupo = linkDoGrupo(config);
  if (grupo && contemPalavra(texto, 'grupo')) return mensagemDoGrupo(grupo, idDoComentario);
  const produtos = produtosDoPost(midia.link);
  const pediu = palavras.some((p) => contemPalavra(texto, p));
  if (!produtos) return pediu ? mensagemDoDirect(midia.titulo, midia.link, config, idDoComentario) : undefined;
  const numeros = [...new Set([...texto.matchAll(/(?:^|[^0-9])([1-9])(?![0-9])/g)].map((m) => Number(m[1])).filter((n) => n >= 1 && n <= produtos.length))];
  const escolhidos = numeros.length ? numeros.map((n) => produtos[n - 1]!) : pediu ? produtos : [];
  if (!escolhidos.length) return undefined;
  if (escolhidos.length === 1) return mensagemDoDirect(escolhidos[0]!.titulo, escolhidos[0]!.link, config, idDoComentario);
  const curto = (t: string) => (t.length > 60 ? `${t.slice(0, 60).replace(/\s+\S*$/, '')}…` : t);
  const linhas = [ABERTURAS_N[variante(idDoComentario, ABERTURAS_N.length)]!, ''];
  for (const p of escolhidos) linhas.push(`${produtos.indexOf(p) + 1}. ${curto(p.titulo)}`, `👉 ${p.link}`, '');
  linhas.push(AVISOS_DO_PRECO[variante(`a${idDoComentario}`, AVISOS_DO_PRECO.length)]!);
  if (grupo) linhas.push('', `📲 ${CONVITES[variante(`c${idDoComentario}`, CONVITES.length)]} ${grupo}`);
  return linhas.join('\n');
}

const RESPOSTAS_PUBLICAS = ['Te mandei no direct! 📩', 'Mandei o link no seu direct 📩', 'Enviado! Olha o seu direct 📩', 'Prontinho, link no direct 📩', 'Olha lá no seu direct 😉', 'Já te mandei! Confere o direct 📲'];

/**
 * "Comenta QUERO": lê os comentários dos posts dos últimos 15 dias (ou `dias`; a leitura rápida entre as rodadas olha só os mais novos) e, a quem comentou uma das palavras, manda o link no direct e responde
 * o comentário ("te mandei no direct"). Cada comentário é tratado uma vez só. Se o token não tiver as permissões de comentários e mensagens
 * (ou o app não puder mandar direct ao público), desliga o "comenta QUERO" até o token mudar e avisa como resolver.
 */
export async function responderComentarios(banco: Banco, config: Config, agora: Date, fetchFn: Fetch = fetch, cliente?: Instagram, dias = 15): Promise<ResumoDosComentarios> {
  const resumo: ResumoDosComentarios = { lidos: 0, respondidos: 0, avisos: [] };
  const ig = config.instagram;
  if (!ig.ativo || !ig.token || !ig.userId || !comentaQueroAtivo(banco, config, agora)) return resumo;
  const api = cliente ?? new Instagram(ig.token, ig.userId, fetchFn);
  const palavras = ig.palavrasDoComentario.map(normalizar);
  let falhas = 0;
  let escondidos = 0;
  let semLeitura = 0;
  const detalhesSemLeitura: string[] = [];
  const diagnostico: string[] = [];
  const eu = await api.meuUsuario?.().catch(() => undefined);
  const bloquear = (motivo: string, como: string) => {
    banco.salvarTexto(CHAVE_DIRECT_BLOQUEADO, `${marcaDoToken(ig.token)}|${motivo}`, agora);
    resumo.avisos.push(`O "comenta QUERO" foi desligado (as artes e legendas voltam para o link da bio): ${motivo}. ${como}`);
  };
  try {
    for (const midia of banco.midiasRecentesDoInstagram(dias, agora)) {
      if (resumo.respondidos >= ig.respostasPorRodada) break;
      // Post cuidado por outra ferramenta (INSTAGRAM_QUERO_IGNORAR): dois respondendo o mesmo comentário não dá certo.
      if (ig.queroIgnorar.includes(midia.link)) continue;
      // Um post apagado (ou sem acesso) não pode derrubar a leitura dos outros: pula só ele. Token vencido ou falta de permissão continuam
      // parando tudo (e desligando o comenta QUERO), como antes.
      let comentarios: Array<{ id: string; texto: string; usuario?: string }>;
      try {
        comentarios = await api.comentarios(midia.mediaId);
      } catch (e) {
        if (e instanceof ErroInstagram && !e.fatal) {
          semLeitura++;
          detalhesSemLeitura.push(`${midia.titulo.slice(0, 30)} [${midia.mediaId}]: ${e.message.slice(0, 40)}`);
          continue;
        }
        throw e;
      }
      // O Instagram diz quantos comentários o post tem; se diz que há e o app não recebe nenhum, o app está em modo de desenvolvimento
      // (nesse modo só chegam os comentários de quem tem função no app) ou falta a permissão.
      const total = await api.contagemDeComentarios?.(midia.mediaId).catch(() => undefined);
      if (total && total > comentarios.length) escondidos += total - comentarios.length;
      if (diagnostico.length < 8 && (comentarios.length > 0 || (total ?? 0) > 0)) diagnostico.push(`${midia.titulo.slice(0, 18)}: ${comentarios.length}/${total ?? '?'}`);
      for (const c of comentarios) {
        if (resumo.respondidos >= ig.respostasPorRodada) break;
        resumo.lidos++;
        if (banco.comentarioRespondido(c.id)) continue;
        // Comentário da própria conta (a resposta pública do robô tem a palavra "link"): nunca responde a si mesmo.
        if (eu && c.usuario?.toLowerCase() === eu) continue;
        const texto = normalizar(c.texto);
        const mensagem = mensagemParaOComentario(texto, midia, palavras, config, c.id);
        if (!mensagem) continue;
        // Anota ANTES de mandar: se a rodada cair no meio, o mesmo comentário não recebe o direct de novo na seguinte.
        banco.marcarComentario(c.id, false, agora);
        try {
          await api.mandarNoDirect(c.id, mensagem);
        } catch (e) {
          if (e instanceof ErroInstagram && e.fatal && !ERROS_DO_COMENTARIO.test(e.message)) {
            banco.esquecerComentario(c.id);
            throw e;
          }
          // Só aquele comentário não deu (passou de 7 dias, a pessoa bloqueou mensagens): já está anotado para não insistir.
          // Várias falhas seguidas sem nenhum direct entregue: não é a pessoa, é o app (sem a aprovação da Meta para mandar mensagens).
          if (++falhas >= 3 && resumo.respondidos === 0 && banco.respostasNoDirect(7, agora) === 0) {
            bloquear(`o Instagram recusou o direct em ${falhas} comentários seguidos (${(e as Error).message})`, 'O app precisa do acesso avançado à permissão instagram_business_manage_messages (revisão do app na Meta). Depois, gere um token novo e atualize o Secret INSTAGRAM_TOKEN: o robô volta a tentar sozinho.');
            return resumo;
          }
          continue;
        }
        banco.marcarComentario(c.id, true, agora);
        resumo.respondidos++;
        try {
          await api.responderComentario(c.id, RESPOSTAS_PUBLICAS[variante(`p${c.id}`, RESPOSTAS_PUBLICAS.length)]!);
        } catch {
          // A resposta pública é um extra: se falhar, o link já foi no direct.
        }
        await pausa(1500);
      }
    }
    if (diagnostico.length) resumo.avisos.push(`Instagram, diagnóstico dos comentários (recebidos/contagem do post): ${diagnostico.join(' | ')}`);
    if (semLeitura > 0) resumo.avisos.push(`Instagram: ${semLeitura} post(s) sem leitura de comentários (provavelmente apagados no Instagram); os outros foram lidos normalmente. Detalhe: ${detalhesSemLeitura.join(" | ").slice(0, 900)}`);
    if (escondidos > 0) resumo.avisos.push(`Instagram: os posts têm ${escondidos} comentário(s) que o app não recebeu (modo de desenvolvimento: só chegam comentários de quem tem função no app). Para o público receber o link no direct, o app precisa do acesso avançado da Meta.`);
  } catch (e) {
    const mensagem = (e as Error).message;
    if (e instanceof ErroInstagram && e.fatal) {
      bloquear(`o token do Instagram não deixa ler comentários ou mandar direct (${mensagem})`, 'Gere um token novo com as permissões instagram_business_manage_comments e instagram_business_manage_messages e atualize o Secret INSTAGRAM_TOKEN: o robô volta a tentar sozinho.');
    } else {
      resumo.avisos.push(`Instagram, comentários: ${mensagem}`);
    }
  }
  return resumo;
}
