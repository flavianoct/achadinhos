import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { parseEnv } from 'node:util';
import { CATEGORIAS, definirPalavrasDosNichos } from './categoria.ts';
import { aplicarTemaDoDia, temaDeHoje } from './temas.ts';
import { NICHOS_DAS_LOJAS, aplicarNichosNovos, categoriasMlDosNichos, categoriasShopeeDosNichos, type CategoriaDaShopee } from './nichos.ts';

export interface Config {
  telegram: { token: string; chatId: string };
  /**
   * Roteamento por nicho: cada categoria pode ter o seu canal do Telegram (ROTAS_TELEGRAM=tech=@canaltech,moda=@canalmoda).
   * Categoria sem rota vai para o canal geral (TELEGRAM_CHAT_ID). Rota inválida é ignorada e vira aviso.
   */
  rotas: {
    porCategoria: Record<string, string>;
    tambemNoGeral: boolean;
    /** Nichos aceitos no canal geral (GERAL_NICHOS). Vazio = todos. */
    geralNichos: string[];
    /** Nichos que nunca vão para o canal geral (GERAL_SEM_NICHOS). */
    geralSem: string[];
    /** Máximo de posts por dia de cada nicho (NICHO_MAX_POR_DIA). 0 = sem limite. */
    limitePorDia: number;
    /** Limite próprio de alguns nichos (NICHO_LIMITES=moda=5,tech=10); vale mais que o geral. */
    limites: Record<string, number>;
    /** Quantos anúncios por dia o canal geral recebe de um nicho que tem canal ou grupo próprio (GERAL_LIMITES=pet=2); o resto vai só para o dele. */
    geralLimites: Record<string, number>;
    /** Mínimo de posts por dia de cada nicho (NICHO_MINIMOS), distribuído ao longo do dia. Vale quando o nicho tem oferta na fila. */
    minimos: Record<string, number>;
    /** Mínimo diário dos nichos com canal ou grupo próprio que não têm mínimo definido (NICHO_MINIMO_PADRAO). */
    minimoPadrao: number;
    /** Janela própria, em horas, da regra de "produto parecido" de alguns nichos (NICHO_PARECIDOS_HORAS=impressao3d=4); vale mais que PARECIDOS_HORAS. */
    parecidosHoras?: Record<string, number>;
    avisos: string[];
  };
  shopee: { ativo: boolean; appId: string; secret: string; palavras: string[]; paginas: number; buscasPorRodada: number; nichosPrioritarios: string[]; buscasDeNicho: number; categorias: CategoriaDaShopee[]; categoriasPorRodada: number; categoriasDeNicho: number; nichosAtivos: string[] };
  ml: {
    ativo: boolean;
    mattWord: string;
    mattTool: string;
    /** App do DevCenter do Mercado Livre (API oficial, o caminho principal da coleta). */
    clientId: string;
    clientSecret: string;
    /** Login de usuário (conta do dono): código de autorização (ML_CODIGO), chave para cifrar o token (ML_CHAVE) e endereço de retorno do app (ML_REDIRECT_URI). */
    usuario: { codigo: string; chave: string; redirectUri: string };
    /** Apelidos de vendedores para testar a busca por vendedor (ML_VENDEDORES, separados por vírgula). */
    vendedores: string[];
    /** Quantas páginas de ofertas ler a cada rodada, no total (cerca de 48 produtos por página). */
    paginas: number;
    /** Categorias do Mercado Livre lidas em rodízio (IDs como MLB1051). Vazio = só a vitrine geral. */
    categorias: string[];
    /** Quantas das páginas da rodada vão para as categorias; o resto vai para a vitrine geral. */
    paginasDeCategoria: number;
    /** Quantas categorias (ou subcategorias) a API lê por rodada, em rodízio. Cada uma traz até 20 produtos mais vendidos. */
    apiCategoriasPorRodada: number;
    /** Buscas por palavra pela API, por rodada, dos nichos com canal ou grupo próprio (ML_BUSCAS_DE_NICHO). 0 = nenhuma. */
    buscasDeNicho: number;
  };
  amazon: { ativo: boolean; tag: string };
  /** Promobit como fonte extra de ofertas (ML; Amazon só se AMAZON_ATIVO). Independe de ML_ATIVO. maximo = ofertas abertas por rodada. */
  promobit: { ativo: boolean; maximo: number; /** Garimpa cupons do ML no Promobit mesmo com ML_ATIVO=0. */ cupons: boolean };
  /** Espelho de grupos de WhatsApp (o enviador da VPS publica na branch espelho). Só ML. url vazia = a do próprio repositório. */
  espelho: { ativo: boolean; maximo: number; idadeMaximaMin: number; url: string };
  /** Canais públicos de ofertas do Telegram (página t.me/s/NOME) como fonte de produtos do ML. Só ML. Desligado por padrão. */
  canaisTelegram: { ativo: boolean; canais: string[]; maximo: number; idadeMaximaMin: number; palavrasBloqueadas: string[] };
  filtro: {
    /** Tema: só ofertas com uma destas palavras no título são coletadas e postadas (ex.: celular, projetor). Vazio = todos os assuntos. */
    tema: string[];
    descontoMinimo: number;
    quedaMinima: number;
    precoMinimo: number;
    precoMaximo: number;
    notaMinima: number;
    vendasMinimas: number;
    /** 1 = reprova a oferta que já esteve mais barato no último mês (PRECO_JA_MAIS_BARATO_REPROVA). Desligado: vale a promoção do dia, mesmo que o preço já tenha sido menor. */
    reprovarSeJaEsteveMaisBarato: boolean;
    /** Vendas mínimas dos produtos da Shopee, que entra com os mais vendidos do momento (SHOPEE_VENDAS_MINIMAS; padrão: o mesmo de todos). */
    vendasMinimasShopee: number;
    /**
     * Comissão mínima da Shopee, em fração (SHOPEE_COMISSAO_MIN=10 ou 0.10 = 10%). Abaixo dela a oferta não entra direto na fila:
     * só entra se a fila ficar curta (FILA_MINIMA), descendo os degraus de SHOPEE_COMISSAO_DEGRAUS. 0 desliga.
     */
    comissaoMinimaShopee: number;
    /** Degraus do corte de comissão quando falta oferta (SHOPEE_COMISSAO_DEGRAUS=7,5): primeiro as de 7%, depois 5%, e o resto por último. */
    degrausDeComissaoShopee: number[];
    /** Produto com nota a partir daqui passa mesmo com poucas vendas (NOTA_ALTA; padrão 4,8): produto caro vende pouco e pode ser ótimo. */
    notaAlta: number;
    /** Vendas mínimas (só como prova de que o produto é real) para quem tem nota alta (VENDAS_MINIMAS_NOTA_ALTA; padrão 150). */
    vendasMinimasNotaAlta: number;
    /** Vendas por dia a partir das quais o produto é "viral" e passa mesmo com poucas vendas no total (FEBRE_VENDAS_POR_DIA; padrão 30). 0 desliga. */
    febreVendasPorDia: number;
    /** Pontuação mínima para a oferta entrar na fila de postagem. 0 deixa tudo entrar (as fracas ficam só no blog). */
    pontosMinimos: number;
    /** Corte de pontuação próprio de alguns nichos (NICHO_PONTOS_MINIMOS=pet=48); vale mais que o de todos. Nicho pequeno tem menos oferta e precisa de um corte menor. */
    pontosPorNicho: Record<string, number>;
    /** Os únicos nichos que o robô busca e posta (NICHOS_ATIVOS=pet). Vazio = todos. Vale para a Shopee e para o Mercado Livre. */
    nichosAtivos: string[];
    /** Quantas ofertas o nicho com canal ou grupo próprio mantém na fila, entrando as melhores das fracas se faltar (NICHO_FILA_MINIMA). */
    filaMinimaDoNicho: number;
    palavrasBloqueadas: string[];
    /** Produto de baixo apelo para um grupo de ofertas (higiene, limpeza, saúde de nicho...): nem entra, mesmo vendendo muito. */
    palavrasSemApelo: string[];
    /** Se a fila ficar com menos ofertas que isso por causa do corte de pontuação, as melhores das fracas entram, para o robô nunca parar. */
    filaMinima: number;
    diasSemRepetir: number;
  };
  ritmo: {
    minutosEntreColetas: number;
    minutosEntrePosts: number;
    horaInicio: number;
    horaFim: number;
    maxPostsPorDia: number;
    /** RITMO_DISTRIBUIR=1: o limite do dia é liberado aos poucos, da abertura ao fechamento, para não acabar antes da noite. */
    distribuirNoDia: boolean;
    /** Não posta outro anúncio do mesmo tipo de produto (ex.: 3 chapas de policarbonato) por esta quantidade de horas. 0 desliga. */
    parecidosHoras: number;
    /** Modo nuvem: quantas ofertas postar no Telegram a cada execução. */
    postsPorRodada: number;
    /** Fatia desejada de cada loja nos posts (LOJA_PROPORCAO=mercadolivre=65,shopee=35). Vazio = as lojas se alternam. */
    proporcaoDasLojas: Record<string, number>;
    /** Teto de cada loja no dia, em % dos posts (LOJA_TETO=shopee=40): passou disso, a loja espera até a outra repor a fila. Vazio = sem teto. */
    tetoDasLojas: Record<string, number>;
  };
  /** Cupons do Mercado Livre e da Amazon, cadastrados por você em cupons.json. */
  cupons: { ativo: boolean; arquivo: string; porDia: number; repetirDias: number; garimpo: boolean; aprovacao: boolean; lojas: string[]; bloquear: string[]; linkShopee: string; paginaShopee: string };
  /** Convite discreto aos outros canais (WhatsApp, Telegram, Instagram): poucas vezes, sem encher o canal. */
  convite: { ativo: boolean; porDia: number; /** 'blog' = "perdeu alguma oferta? veja no blog"; 'canal' = convida para os outros canais; 'misto' = alterna os dois ao longo do dia. */ tipo: 'blog' | 'canal' | 'misto'; /** No misto: quantos dos convites do dia chamam para os outros canais (o resto leva à página da bio). */ canalPorDia: number; /** Horas fixas (Brasília) dos convites da página da bio (CONVITES_BIO_HORAS). Com elas, a agenda é fixa e CONVITES_POR_DIA não vale. */ horasBio: number[]; /** Horas fixas dos convites para os outros canais (CONVITES_CANAL_HORAS), junto com as da bio. */ horasCanal: number[] };
  /** Quiz "Preço certo" nos Reels: o último Reel do dia (ou os últimos QUIZ_POR_DIA) vira um quiz. */
  quiz: { ativo: boolean; lojas: string[]; porDia: number; dias: number[]; formatos: Array<'preco' | 'sombra' | 'prefere'>; enviarPara: string };
  /** Pinterest: pins no formato 2:3 que levam gente ao grupo e aos canais. Sempre gera as imagens, a planilha de envio em massa, o feed RSS e a galeria; publica pela API quando há token e quadro. */
  pinterest: { ativo: boolean; pinsPorDia: number; token: string; boardId: string; quadro: string; sandbox: boolean; verificacao: string };
  /** Datas especiais (10.10, Black Friday...): avisos no Telegram e lembretes para o dono. O datas.json do dono acrescenta ou ajusta datas. */
  datas: { ativo: boolean; arquivo: string; avisoDias: number; postsExtra: number };
  /** Vendas e comissão da Shopee (conversionReport), lidas de tempos em tempos para o painel. */
  vendas: { ativo: boolean; horasEntreLeituras: number; dias: number };
  /** Campanhas da própria Shopee postadas no canal geral do Telegram. 0 = desligado. */
  campanhas: { porDia: number; repetirDias: number };
  blog: {
    ativo: boolean;
    nome: string;
    /** Endereço público do blog (ex.: https://usuario.github.io/achadinhos). Vazio = ainda não publicado. */
    url: string;
    pasta: string;
    /** De quantas em quantas horas o blog é refeito. */
    horas: number;
    /** Quantos dias um post fica no ar antes de ser apagado. */
    diasNoAr: number;
    ia: 'nenhuma' | 'ollama' | 'github' | 'gemini';
    ollamaUrl: string;
    ollamaModelo: string;
    /** Token para a IA gratuita do GitHub. No GitHub Actions vem do próprio workflow. */
    githubToken: string;
    githubModelo: string;
    /** Espera entre pedidos à IA do GitHub (o plano gratuito aceita poucos por minuto). */
    githubPausaMs: number;
    /** Chave gratuita do Google Gemini (aistudio.google.com). Fica nos Secrets como GEMINI_API_KEY. */
    geminiChave: string;
    geminiModelo: string;
    /** Modelo usado quando o principal está sobrecarregado. */
    geminiReserva: string;
    publicar: 'nao' | 'git';
    /** Avisa o IndexNow (Bing e outros buscadores) das páginas novas ou alteradas, e publica o llms.txt. */
    indexnow: boolean;
    /** Quantas páginas fixas de preço por produto o blog mantém (0 = nenhuma). */
    paginasDePreco: number;
    /** Conta do GoatCounter (contador de visitas). Vazio = sem contador. */
    contador: string;
    /** Link do canal do Telegram mostrado no blog. */
    telegramLink: string;
    /** Link do perfil do Instagram mostrado no blog (vem de BLOG_INSTAGRAM, só o @ ou o endereço). */
    instagramLink: string;
    /** Canal ou grupo do WhatsApp mostrado no blog (BLOG_WHATSAPP): só endereços https do próprio WhatsApp. */
    whatsappLink: string;
    /** Arquivo com os achados da Amazon escolhidos à mão (página Amazon do blog). */
    amazonArquivo: string;
  };
  /** Mensagens de WhatsApp para o enviador do PC (ver pasta enviador/). */
  whatsapp: {
    ativo: boolean;
    /** Máximo de ofertas que entram na fila do WhatsApp por rodada (WHATSAPP_POR_RODADA); as primeiras de cada rodada são as melhores. 0 = sem limite. O Telegram não é afetado. */
    porRodada: number;
    /** Como o enviador (VPS) manda a fila: o robô publica isto no whatsapp.json e o enviador obedece, sem mexer na VPS. */
    envio: { maximoPorHora: number; esperaMinSeg: number; esperaMaxSeg: number; idadeMaximaMin: number; maisNovaPrimeiro: boolean };
    /** Duas linhas no fim de cada oferta com o Telegram e o Instagram (WHATSAPP_RODAPE). */
    rodape: boolean;
    /** Canais e grupos gerais onde o enviador posta (links https do WhatsApp), de WHATSAPP_DESTINOS. Seguem o filtro do geral. */
    destinos: string[];
    /** Canais e grupos de um nicho (WHATSAPP_ROTAS=moda=https://chat.whatsapp.com/...): recebem só as ofertas desse nicho. */
    rotas: Array<{ nicho: string; link: string }>;
    /** Nichos cujos grupos recebem a oferta só com texto e a prévia do link, sem foto (WHATSAPP_SEM_FOTO): nada fica salvo na galeria dos membros. */
    semFoto: string[];
    /** Grupos cheios (WHATSAPP_CHEIOS): continuam recebendo ofertas, mas nenhum convite, botão ou página manda gente nova para eles. */
    cheios: string[];
    avisos: string[];
  };
  /** Arte de Story, legenda e roteiro de vídeo das ofertas postadas (aparecem no painel). */
  social: { ativo: boolean };
  /** Publicação automática no Instagram (conta profissional). Token e ID ficam nos Secrets. */
  instagram: { ativo: boolean; token: string; userId: string; feedPorDia: number; storiesPorDia: number; intervaloFeedMin: number; intervaloStoryMin: number; notaMinima: number; vendasMinimas: number; palavrasBloqueadas: string[]; carrosselPorDia: number; carrosselItens: number; carrosselTetos: number[]; dicasDias: number[]; perguntaDias: number[]; horariosFeed: number[]; horariosStories: number[]; reelsPorDia: number; horariosReels: number[]; resumoHora: number; dataHora: number; /** Horas (Brasília) dos Stories de convite para o Telegram e o canal do WhatsApp (INSTAGRAM_CONVITE_STORIES / _HORAS). Vazio = desligado. No máximo 2 por dia. */ conviteHoras: number[]; /** Horas dos Stories de dados (src/stories.ts). Vazio = desligado. */ storiesDeDadosHoras: number[]; grupoDias: number[]; tokenData: string; comentaQuero: boolean; codigoNaBio: boolean; linkNaLegenda: boolean; directEuQuero: boolean; queroIgnorar: string[]; palavrasDoComentario: string[]; respostasPorRodada: number; reelRemotion: boolean; reelEstilo: 'achados' | 'impacto' | 'oferta'; reelPreco: boolean; reelVoz: boolean; reelNomeIa: boolean; reelSoDeUmProduto: boolean; destaqueNichos: string[]; reelsDeDestaque: number; destaquePrefere: string[]; soNosReels: string[]; reelsDeRoupa: number; destaqueMinFotos: number; nichos: string[]; problemas: boolean };
  painel: { porta: number };
  /** Reel de um produto (estilo oferta): REEL_VARIADO = cada Reel com enquadramento, câmera e cortes diferentes, focado no produto;
   *  REEL_FICHA_FINAL = tela final com a ficha da oferta (número, preço, "de", %, nota, vendas, loja e onde está o link). */
  reelFinal?: { variado: boolean; ficha: boolean; formatos?: string[]; temporada?: number; dados?: boolean; /** Quantos Reels de dados por dia (REEL_DE_DADOS_POR_DIA). 0 = todos os Reels viram de dados. */ dadosPorDia?: number };
  /** O tema do dia que está valendo hoje (nome para mostrar), se houver. */
  temaDoDia?: string;
}

export type Env = Record<string, string | undefined>;

/** Lista de horas ("12,18,21"). Sem a variável, usa o padrão; com a variável vazia, devolve vazio (sem restrição). */
/** Canais e grupos do WhatsApp (links https, separados por vírgula). Qualquer outra coisa é ignorada; sem repetidos. */
export function destinosDoWhatsapp(valor: string): string[] {
  const ok = /^https:\/\/(whatsapp\.com\/channel\/|chat\.whatsapp\.com\/)[A-Za-z0-9_-]{8,}\/?$/i;
  // O WhatsApp acrescenta parâmetros ao copiar o link (?s=cl&p=a...): só o endereço até a interrogação importa.
  return [...new Set(valor.split(/[,\s]+/).map((v) => v.trim().replace(/[?#].*$/, '')).filter((v) => ok.test(v)))];
}

/** Os canais e grupos gerais que ainda aceitam gente nova: sem os marcados como cheios (WHATSAPP_CHEIOS). O 1º da lista é o que os convites usam. */
export function destinosAbertos(c: { whatsapp: { destinos: string[]; cheios?: string[] } }): string[] {
  return c.whatsapp.destinos.filter((d) => !c.whatsapp.cheios?.includes(d));
}

/** Tira os grupos pausados (WHATSAPP_PAUSADOS): ficam guardados no ajustes.env, mas o robô age como se não existissem. */
function semPausados(env: Env) {
  const pausados = destinosDoWhatsapp(env.WHATSAPP_PAUSADOS ?? '');
  const { rotas, avisos } = rotasDoWhatsapp(env.WHATSAPP_ROTAS);
  return {
    destinos: destinosDoWhatsapp(env.WHATSAPP_DESTINOS ?? '').filter((d) => !pausados.includes(d)),
    rotas: rotas.filter((r) => !pausados.includes(r.link)),
    cheios: destinosDoWhatsapp(env.WHATSAPP_CHEIOS ?? ''),
    avisos,
  };
}

/** WHATSAPP_ROTAS: "nicho=link" separados por vírgula; um nicho pode ter vários links. Inválido vira aviso. */
export function rotasDoWhatsapp(valor: string | undefined): { rotas: Array<{ nicho: string; link: string }>; avisos: string[] } {
  const rotas: Array<{ nicho: string; link: string }> = [];
  const avisos: string[] = [];
  for (const item of lista(valor)) {
    const i = item.indexOf('=');
    const nicho = item.slice(0, Math.max(0, i)).trim().toLowerCase();
    const link = destinosDoWhatsapp(item.slice(i + 1))[0];
    if (!CATEGORIAS.includes(nicho)) avisos.push(`WHATSAPP_ROTAS: nicho "${nicho}" não existe (use: ${CATEGORIAS.join(', ')}).`);
    else if (!link) avisos.push(`WHATSAPP_ROTAS: o link de "${nicho}" precisa ser de um canal (https://whatsapp.com/channel/...) ou grupo (https://chat.whatsapp.com/...).`);
    else if (!rotas.some((r) => r.nicho === nicho && r.link === link)) rotas.push({ nicho, link });
  }
  return { rotas, avisos };
}

/** Só aceita endereço https do WhatsApp (canal, grupo ou wa.me); qualquer outra coisa vira vazio. */
function linkDoWhatsapp(valor: string): string {
  const v = valor.trim();
  return /^https:\/\/(whatsapp\.com\/channel\/|chat\.whatsapp\.com\/|wa\.me\/)[A-Za-z0-9_\-/?=&.]+$/i.test(v) ? v : '';
}

/** Aceita "@perfil", "perfil" ou o endereço completo; devolve o endereço https do perfil, ou vazio. */
function linkDoInstagram(valor: string): string {
  const v = valor.trim();
  if (!v) return '';
  if (/^https:\/\//i.test(v)) return v;
  const nome = v.replace(/^@/, '');
  return /^[A-Za-z0-9._]{1,30}$/.test(nome) ? `https://www.instagram.com/${nome}/` : '';
}

function horas(valor: string | undefined, padrao: number[]): number[] {
  if (valor === undefined) return padrao;
  return [...new Set(lista(valor).map(Number).filter((n) => Number.isInteger(n) && n >= 0 && n <= 23))].sort((a, b) => a - b);
}

function lista(valor: string | undefined): string[] {
  return (valor ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

function numero(env: Env, chave: string, padrao: number): number {
  const bruto = env[chave];
  if (bruto === undefined || bruto.trim() === '') return padrao;
  const n = Number(bruto.replace(',', '.'));
  if (!Number.isFinite(n)) throw new Error(`Valor inválido em ${chave}: "${bruto}" (esperado um número)`);
  return n;
}

/** Aceita a comissão em % (7) ou em fração (0.07): acima de 1 é porcentagem. */
export function fracaoDeComissao(n: number): number {
  const f = n > 1 ? n / 100 : n;
  return Math.max(0, Math.min(1, f));
}

function ligado(env: Env, chave: string, padrao: boolean): boolean {
  const bruto = env[chave];
  if (bruto === undefined || bruto.trim() === '') return padrao;
  return ['1', 'true', 'sim', 's', 'on'].includes(bruto.trim().toLowerCase());
}

function opcao<T extends string>(env: Env, chave: string, validas: readonly T[], padrao: T): T {
  const bruto = (env[chave] ?? '').trim().toLowerCase();
  if (!bruto) return padrao;
  if (!(validas as readonly string[]).includes(bruto)) throw new Error(`Valor inválido em ${chave}: "${bruto}" (use: ${validas.join(' ou ')})`);
  return bruto as T;
}

/** Lê o arquivo .env. Devolve undefined se ele não existir. */
export function lerArquivoEnv(caminho = '.env'): Record<string, string> | undefined {
  if (!existsSync(caminho)) return undefined;
  return parseEnv(readFileSync(caminho, 'utf8')) as Record<string, string>;
}

/** Valor pronto para uma linha do .env (com aspas quando necessário). */
function valorParaEnv(valor: string): string {
  if (/[\r\n]/.test(valor)) throw new Error('O valor não pode ter quebra de linha.');
  // Valor simples vai sem aspas; com #, aspas, barra ou espaço nas pontas, vai entre aspas.
  if (valor === valor.trim() && !/[#'"`\\]/.test(valor)) return valor;
  if (!valor.includes("'")) return `'${valor}'`;
  if (!valor.includes('"')) return `"${valor}"`;
  throw new Error('O valor não pode misturar aspas simples e duplas.');
}

/**
 * Grava alterações no .env sem apagar os comentários.
 * Se o .env ainda não existe, parte do .env.example.
 */
export function salvarNoEnv(alteracoes: Record<string, string>, caminho = '.env', modelo = '.env.example'): void {
  let texto = existsSync(caminho) ? readFileSync(caminho, 'utf8') : existsSync(modelo) ? readFileSync(modelo, 'utf8') : '';
  const fimDeLinha = texto.includes('\r\n') ? '\r\n' : '\n';
  const linhas = texto.split(/\r?\n/);
  for (const [chave, valor] of Object.entries(alteracoes)) {
    if (!/^[A-Z][A-Z0-9_]*$/.test(chave)) throw new Error(`Nome de ajuste inválido: ${chave}`);
    const nova = `${chave}=${valorParaEnv(valor)}`;
    const i = linhas.findIndex((l) => new RegExp(`^\\s*${chave}\\s*=`).test(l));
    if (i >= 0) linhas[i] = nova;
    else {
      if (linhas.length && linhas[linhas.length - 1] === '') linhas.pop();
      linhas.push(nova, '');
    }
  }
  texto = linhas.join(fimDeLinha);
  writeFileSync(caminho, texto, 'utf8');
}

/** Lê "categoria=@canal, categoria=-100123" do ajuste ROTAS_TELEGRAM. */
export function lerRotas(texto: string | undefined, tambemNoGeral: boolean, geralNichos?: string, geralSem?: string, limitePorDia = 0, limites?: string, geralLimites?: string): Config['rotas'] {
  const rotas: Config['rotas'] = { porCategoria: {}, tambemNoGeral, geralNichos: [], geralSem: [], limitePorDia: Math.max(0, limitePorDia), limites: {}, geralLimites: {}, minimos: {}, minimoPadrao: 0, avisos: [] };
  for (const item of lista(geralLimites)) {
    const [nicho, valor] = item.split('=').map((x) => x.trim().toLowerCase());
    const n = Number(valor);
    if (!CATEGORIAS.includes(nicho ?? '')) rotas.avisos.push(`GERAL_LIMITES: nicho "${nicho}" não existe (use: ${CATEGORIAS.join(', ')}).`);
    else if (!Number.isInteger(n) || n < 0) rotas.avisos.push(`GERAL_LIMITES: "${item}" precisa ser nicho=número (0 = sem limite).`);
    else rotas.geralLimites[nicho!] = n;
  }
  for (const item of lista(limites)) {
    const [nicho, valor] = item.split('=').map((x) => x.trim().toLowerCase());
    const n = Number(valor);
    if (!CATEGORIAS.includes(nicho ?? '')) rotas.avisos.push(`NICHO_LIMITES: nicho "${nicho}" não existe (use: ${CATEGORIAS.join(', ')}).`);
    else if (!Number.isInteger(n) || n < 0) rotas.avisos.push(`NICHO_LIMITES: "${item}" precisa ser nicho=número (0 = sem limite).`);
    else rotas.limites[nicho!] = n;
  }
  const nichos = (valor: string | undefined, chave: string): string[] =>
    lista(valor)
      .map((n) => n.toLowerCase())
      .filter((n) => {
        if (CATEGORIAS.includes(n)) return true;
        rotas.avisos.push(`${chave}: nicho "${n}" não existe (use: ${CATEGORIAS.join(', ')}).`);
        return false;
      });
  rotas.geralNichos = nichos(geralNichos, 'GERAL_NICHOS');
  rotas.geralSem = nichos(geralSem, 'GERAL_SEM_NICHOS');
  for (const item of lista(texto)) {
    const [categoria, ...resto] = item.split('=');
    const chave = (categoria ?? '').trim().toLowerCase();
    const canal = resto.join('=').trim();
    if (!CATEGORIAS.includes(chave)) rotas.avisos.push(`ROTAS_TELEGRAM: categoria "${chave}" não existe (use: ${CATEGORIAS.join(', ')}).`);
    else if (!/^(@[A-Za-z][A-Za-z0-9_]{4,}|-?\d{5,})$/.test(canal)) rotas.avisos.push(`ROTAS_TELEGRAM: canal "${canal}" de "${chave}" precisa ser @nomedocanal ou o ID numérico.`);
    else rotas.porCategoria[chave] = canal;
  }
  return rotas;
}

/** Lê "mercadolivre=65, shopee=35" do ajuste LOJA_PROPORCAO. Item inválido é ignorado. */
export function lerProporcaoDasLojas(texto: string | undefined): Record<string, number> {
  const mapa: Record<string, number> = {};
  for (const item of lista(texto)) {
    const [loja, valor] = item.split('=').map((x) => x.trim().toLowerCase());
    const n = Number(valor);
    if ((loja === 'mercadolivre' || loja === 'shopee') && Number.isFinite(n) && n > 0) mapa[loja] = n;
  }
  return mapa;
}

/** NICHO_PALAVRAS_<NICHO>=palavra,-palavra para cada nicho que tiver o ajuste. */
export function lerPalavrasDosNichos(env: Env): Record<string, string[]> {
  const porNicho: Record<string, string[]> = {};
  for (const nicho of CATEGORIAS) {
    const lido = lista(env[`NICHO_PALAVRAS_${nicho.toUpperCase()}`]);
    if (lido.length && nicho !== 'geral') porNicho[nicho] = lido;
  }
  return porNicho;
}

/** Produtos que vendem muito mas não empolgam ninguém num grupo de ofertas (supermercado, higiene, saúde de nicho). */
export const PALAVRAS_SEM_APELO_PADRAO = 'geriátrica,geriatrica,geriátrico,incontinência,incontinencia,absorvente,papel higiênico,papel higienico,papel toalha,detergente,sabão em pó,sabao em po,amaciante,desinfetante,água sanitária,agua sanitaria,cotonete,curativo';

/** Corte de pontuação de cada nicho pequeno: tem menos oferta, então um corte menor mantém o canal dele alimentado. */
export const PONTOS_POR_NICHO_PADRAO = 'pet=48,bebe=48,ferramentas=48,games=52';

/** "pet=48,bebe=50" vira { pet: 48, bebe: 50 }. Nicho que não existe ou valor inválido vira aviso. */
export function mapaPorNicho(texto: string | undefined, chave: string, avisos: string[], minimo = 0): Record<string, number> {
  const mapa: Record<string, number> = {};
  for (const item of lista(texto)) {
    const [nicho, valor] = item.split('=').map((x) => x.trim().toLowerCase());
    const n = Number(valor);
    if (!CATEGORIAS.includes(nicho ?? '')) avisos.push(`${chave}: nicho "${nicho}" não existe (use: ${CATEGORIAS.join(', ')}).`);
    else if (valor === undefined || valor === '' || !Number.isFinite(n) || n < minimo) avisos.push(`${chave}: "${item}" precisa ser nicho=número.`);
    else mapa[nicho!] = n;
  }
  return mapa;
}

/** Nichos com canal do Telegram ou grupo/canal de WhatsApp próprio. */
export function nichosComDestino(c: Config): string[] {
  return [...new Set([...Object.keys(c.rotas.porCategoria), ...c.whatsapp.rotas.map((r) => r.nicho)])].filter((n) => n !== 'geral');
}

export function lerConfig(envOriginal: Env = process.env, agora: Date = new Date()): Config {
  // Tema do dia: na data marcada, os ajustes do tema valem por cima dos de sempre (e somem sozinhos no dia seguinte).
  const env = aplicarTemaDoDia(envOriginal, agora);
  // Os nichos criados pelo dono entram antes de tudo: rotas, metas e palavras já podem citá-los.
  const avisosDosNichosNovos = aplicarNichosNovos(env.NICHOS_NOVOS);
  const c = lerConfigBase(env);
  c.temaDoDia = temaDeHoje(envOriginal, agora)?.tema.nome;
  c.rotas.avisos.push(...avisosDosNichosNovos);
  c.filtro.pontosPorNicho = mapaPorNicho(env.NICHO_PONTOS_MINIMOS ?? PONTOS_POR_NICHO_PADRAO, 'NICHO_PONTOS_MINIMOS', c.rotas.avisos);
  c.rotas.minimos = mapaPorNicho(env.NICHO_MINIMOS, 'NICHO_MINIMOS', c.rotas.avisos);
  c.rotas.minimoPadrao = Math.max(0, numero(env, 'NICHO_MINIMO_PADRAO', 6));
  c.rotas.parecidosHoras = mapaPorNicho(env.NICHO_PARECIDOS_HORAS, 'NICHO_PARECIDOS_HORAS', c.rotas.avisos);
  // Moda entra nas buscas de toda rodada quando há roupa feminina para o Reel de destaque.
  c.shopee.nichosPrioritarios = [...new Set([...nichosComDestino(c), ...(c.instagram.destaquePrefere.length ? ['moda'] : [])])];
  c.shopee.buscasDeNicho = Math.max(0, numero(env, 'SHOPEE_BUSCAS_DE_NICHO', 1));
  // NICHOS_ATIVOS: o robô puxa só esses nichos (vazio = todos). Vale para a Shopee (categorias e buscas) e para o Mercado Livre (categorias).
  const ativos = lista(env.NICHOS_ATIVOS)
    .map((n) => n.toLowerCase())
    .filter((n) => {
      if (NICHOS_DAS_LOJAS.includes(n)) return true;
      c.rotas.avisos.push(`NICHOS_ATIVOS: nicho "${n}" não existe (use: ${NICHOS_DAS_LOJAS.join(', ')}).`);
      return false;
    });
  const buscados = ativos.length ? ativos : NICHOS_DAS_LOJAS;
  c.filtro.nichosAtivos = ativos;
  c.shopee.nichosAtivos = ativos;
  c.shopee.categorias = categoriasShopeeDosNichos(buscados);
  c.shopee.categoriasPorRodada = Math.max(0, numero(env, 'SHOPEE_CATEGORIAS_POR_RODADA', 3));
  c.shopee.categoriasDeNicho = Math.max(0, numero(env, 'SHOPEE_CATEGORIAS_DE_NICHO', 1));
  // As categorias do Mercado Livre vêm dos nichos, a não ser que o dono liste as dele em ML_CATEGORIAS.
  if (env.ML_CATEGORIAS === undefined) c.ml.categorias = categoriasMlDosNichos(buscados);
  return c;
}

function lerConfigBase(env: Env): Config {
  const chatId = (env.TELEGRAM_CHAT_ID ?? '').trim();
  // As palavras dos nichos valem para o classificador inteiro (filtro, painel, guias), por isso são aplicadas aqui.
  definirPalavrasDosNichos(lerPalavrasDosNichos(env));
  return {
    rotas: lerRotas(env.ROTAS_TELEGRAM, ligado(env, 'ROTAS_TAMBEM_NO_GERAL', false), env.GERAL_NICHOS, env.GERAL_SEM_NICHOS, numero(env, 'NICHO_MAX_POR_DIA', 0), env.NICHO_LIMITES, env.GERAL_LIMITES),
    telegram: {
      token: (env.TELEGRAM_BOT_TOKEN ?? '').trim(),
      chatId,
    },
    shopee: {
      ativo: ligado(env, 'SHOPEE_ATIVO', true),
      appId: (env.SHOPEE_APP_ID ?? '').trim(),
      secret: (env.SHOPEE_SECRET ?? '').trim(),
      // Com tema, a busca da Shopee procura só pelas palavras do tema.
      palavras: lista(env.TEMA).length ? lista(env.TEMA) : lista(env.SHOPEE_PALAVRAS),
      paginas: numero(env, 'SHOPEE_PAGINAS', 2),
      buscasPorRodada: numero(env, 'SHOPEE_BUSCAS_POR_RODADA', 2),
      nichosPrioritarios: [],
      buscasDeNicho: 1,
      categorias: [],
      categoriasPorRodada: 3,
      categoriasDeNicho: 1,
      nichosAtivos: [],
    },
    ml: {
      ativo: ligado(env, 'ML_ATIVO', false),
      mattWord: (env.ML_MATT_WORD ?? '').trim(),
      mattTool: (env.ML_MATT_TOOL ?? '').trim(),
      clientId: (env.ML_CLIENT_ID ?? '').trim(),
      clientSecret: (env.ML_CLIENT_SECRET ?? '').trim(),
      vendedores: (env.ML_VENDEDORES ?? '').split(',').map((v) => v.trim()).filter(Boolean),
      usuario: { codigo: (env.ML_CODIGO ?? '').trim(), chave: (env.ML_CHAVE ?? '').trim(), redirectUri: (env.ML_REDIRECT_URI ?? '').trim() || 'https://flavianoct.github.io/achadinhos' },
      paginas: numero(env, 'ML_PAGINAS', 3),
      // Eletrônicos, Celulares, Informática, Eletrodomésticos, Casa, Games, Beleza e Esportes.
      categorias: env.ML_CATEGORIAS === undefined ? ['MLB1000', 'MLB1051', 'MLB1648', 'MLB5726', 'MLB1574', 'MLB1144', 'MLB1246', 'MLB1276', 'MLB1071', 'MLB1384', 'MLB1430', 'MLB263532'] : lista(env.ML_CATEGORIAS).map((c) => c.toUpperCase()),
      paginasDeCategoria: numero(env, 'ML_PAGINAS_DE_CATEGORIA', 2),
      apiCategoriasPorRodada: numero(env, 'ML_API_CATEGORIAS_POR_RODADA', 6),
      buscasDeNicho: Math.max(0, numero(env, 'ML_BUSCAS_DE_NICHO', 2)),
    },
    amazon: {
      ativo: ligado(env, 'AMAZON_ATIVO', false),
      tag: (env.AMAZON_TAG ?? '').trim(),
    },
    promobit: {
      ativo: ligado(env, 'PROMOBIT_ATIVO', false),
      maximo: Math.max(0, numero(env, 'PROMOBIT_MAXIMO', 15)),
      cupons: ligado(env, 'PROMOBIT_CUPONS_ATIVO', false),
    },
    espelho: {
      ativo: ligado(env, 'ESPELHO_ATIVO', false),
      maximo: Math.max(0, numero(env, 'ESPELHO_MAXIMO', 15)),
      idadeMaximaMin: Math.max(10, numero(env, 'ESPELHO_IDADE_MAXIMA_MIN', 180)),
      url: (env.ESPELHO_URL ?? '').trim(),
    },
    canaisTelegram: {
      ativo: ligado(env, 'TELEGRAM_CANAIS_ATIVO', false),
      canais: lista(env.TELEGRAM_CANAIS),
      maximo: Math.max(0, numero(env, 'TELEGRAM_CANAIS_MAXIMO', 15)),
      idadeMaximaMin: Math.max(10, numero(env, 'TELEGRAM_CANAIS_IDADE_MAXIMA_MIN', 180)),
      palavrasBloqueadas: lista(env.TELEGRAM_CANAIS_BLOQUEAR),
    },
    filtro: {
      tema: lista(env.TEMA),
      descontoMinimo: numero(env, 'DESCONTO_MINIMO', 25),
      quedaMinima: numero(env, 'QUEDA_MINIMA', 10),
      precoMinimo: numero(env, 'PRECO_MINIMO', 15),
      precoMaximo: numero(env, 'PRECO_MAXIMO', 5000),
      notaMinima: numero(env, 'NOTA_MINIMA', 4.5),
      pontosMinimos: numero(env, 'PONTOS_MINIMOS', 0),
      pontosPorNicho: {},
      nichosAtivos: [],
      filaMinimaDoNicho: Math.max(0, numero(env, 'NICHO_FILA_MINIMA', 3)),
      vendasMinimas: numero(env, 'VENDAS_MINIMAS', 50),
      reprovarSeJaEsteveMaisBarato: ligado(env, 'PRECO_JA_MAIS_BARATO_REPROVA', false),
      vendasMinimasShopee: numero(env, 'SHOPEE_VENDAS_MINIMAS', numero(env, 'VENDAS_MINIMAS', 50)),
      comissaoMinimaShopee: fracaoDeComissao(numero(env, 'SHOPEE_COMISSAO_MIN', 0)),
      degrausDeComissaoShopee: lista(env.SHOPEE_COMISSAO_DEGRAUS ?? '7,5')
        .map((x) => fracaoDeComissao(Number(x.replace(',', '.'))))
        .filter((x) => Number.isFinite(x) && x > 0)
        .sort((a, b) => b - a),
      notaAlta: numero(env, 'NOTA_ALTA', 4.8),
      vendasMinimasNotaAlta: numero(env, 'VENDAS_MINIMAS_NOTA_ALTA', 150),
      febreVendasPorDia: numero(env, 'FEBRE_VENDAS_POR_DIA', 30),
      palavrasBloqueadas: lista(env.PALAVRAS_BLOQUEADAS ?? 'réplica,replica,usado,recondicionado,erótico'),
      palavrasSemApelo: lista(env.PALAVRAS_SEM_APELO ?? PALAVRAS_SEM_APELO_PADRAO),
      filaMinima: numero(env, 'FILA_MINIMA', 12),
      diasSemRepetir: numero(env, 'DIAS_SEM_REPETIR', 7),
    },
    ritmo: {
      minutosEntreColetas: numero(env, 'MINUTOS_ENTRE_COLETAS', 30),
      minutosEntrePosts: numero(env, 'MINUTOS_ENTRE_POSTS', 12),
      horaInicio: numero(env, 'HORA_INICIO', 8),
      horaFim: numero(env, 'HORA_FIM', 23),
      maxPostsPorDia: numero(env, 'MAX_POSTS_POR_DIA', 60),
      distribuirNoDia: ligado(env, 'RITMO_DISTRIBUIR', false),
      parecidosHoras: numero(env, 'PARECIDOS_HORAS', 24),
      postsPorRodada: numero(env, 'POSTS_POR_RODADA', 2),
      proporcaoDasLojas: lerProporcaoDasLojas(env.LOJA_PROPORCAO),
      tetoDasLojas: lerProporcaoDasLojas(env.LOJA_TETO),
    },
    vendas: { ativo: ligado(env, 'VENDAS_ATIVO', true), horasEntreLeituras: numero(env, 'VENDAS_HORAS', 3), dias: numero(env, 'VENDAS_DIAS', 30) },
    campanhas: { porDia: numero(env, 'CAMPANHAS_POR_DIA', 0), repetirDias: numero(env, 'CAMPANHAS_REPETIR_DIAS', 7) },
    cupons: {
      ativo: ligado(env, 'CUPONS_ATIVO', true),
      arquivo: (env.CUPONS_ARQUIVO ?? '').trim() || 'cupons.json',
      porDia: numero(env, 'CUPONS_POR_DIA', 3),
      repetirDias: numero(env, 'CUPONS_REPETIR_DIAS', 3),
      garimpo: ligado(env, 'CUPONS_GARIMPO', true),
      // Garimpo com a sua aprovação: o robô manda cada cupom achado para o seu Telegram privado, com os botões Postar e Ignorar.
      aprovacao: ligado(env, 'CUPONS_APROVACAO', false),
      lojas: env.CUPONS_LOJAS === undefined ? ['mercadolivre', 'shopee'] : lista(env.CUPONS_LOJAS).map((l) => l.toLowerCase()),
      bloquear: lista(env.CUPONS_BLOQUEAR),
      linkShopee: (env.CUPONS_LINK_SHOPEE ?? '').trim(),
      paginaShopee: (env.CUPONS_PAGINA_SHOPEE ?? '').trim() || 'https://shopee.com.br/m/cupons-de-desconto',
    },
    blog: {
      ativo: ligado(env, 'BLOG_ATIVO', false),
      nome: (env.BLOG_NOME ?? '').trim() || 'Mata Preço',
      url: (env.BLOG_URL ?? '').trim().replace(/\/+$/, ''),
      pasta: (env.BLOG_PASTA ?? '').trim() || 'blog',
      horas: numero(env, 'BLOG_HORAS', 6),
      diasNoAr: numero(env, 'BLOG_DIAS_NO_AR', 60),
      ia: opcao(env, 'BLOG_IA', ['nenhuma', 'ollama', 'github', 'gemini'] as const, 'nenhuma'),
      ollamaUrl: ((env.OLLAMA_URL ?? '').trim() || 'http://localhost:11434').replace(/\/+$/, ''),
      ollamaModelo: (env.OLLAMA_MODELO ?? '').trim(),
      githubToken: (env.GITHUB_TOKEN ?? '').trim(),
      githubModelo: (env.GITHUB_MODELO ?? '').trim() || 'openai/gpt-4o-mini',
      githubPausaMs: numero(env, 'GITHUB_PAUSA_MS', 4500),
      geminiChave: (env.GEMINI_API_KEY ?? '').trim(),
      geminiModelo: (env.GEMINI_MODELO ?? '').trim() || 'gemini-3.8-flash',
      geminiReserva: (env.GEMINI_RESERVA ?? '').trim() || 'gemini-3.1-flash-lite',
      publicar: opcao(env, 'BLOG_PUBLICAR', ['nao', 'git'] as const, 'nao'),
      indexnow: ligado(env, 'BLOG_INDEXNOW', true),
      paginasDePreco: numero(env, 'BLOG_PAGINAS_DE_PRECO', 600),
      contador: (env.BLOG_CONTADOR ?? '').trim().toLowerCase(),
      telegramLink: (env.BLOG_TELEGRAM ?? '').trim() || (chatId.startsWith('@') ? `https://t.me/${chatId.slice(1)}` : ''),
      instagramLink: linkDoInstagram(env.BLOG_INSTAGRAM ?? ''),
      whatsappLink: linkDoWhatsapp(env.BLOG_WHATSAPP ?? ''),
      amazonArquivo: (env.BLOG_AMAZON_ARQUIVO ?? '').trim() || 'amazon.json',
    },
    datas: { ativo: ligado(env, 'DATAS_ATIVO', true), arquivo: (env.DATAS_ARQUIVO ?? '').trim() || 'datas.json', avisoDias: Math.max(0, numero(env, 'DATAS_AVISO_DIAS', 3)), postsExtra: Math.max(0, numero(env, 'DATAS_POSTS_EXTRA', 2)) },
    pinterest: {
      ativo: ligado(env, 'PINTEREST_ATIVO', true),
      pinsPorDia: Math.min(15, Math.max(0, numero(env, 'PINTEREST_PINS_POR_DIA', 5))),
      token: (env.PINTEREST_TOKEN ?? '').trim(),
      boardId: (env.PINTEREST_BOARD_ID ?? '').trim(),
      quadro: (env.PINTEREST_QUADRO ?? '').trim() || 'Achadinhos e ofertas do dia',
      sandbox: ligado(env, 'PINTEREST_SANDBOX', false),
      verificacao: /^[A-Za-z0-9]{10,64}$/.test((env.PINTEREST_VERIFICACAO ?? '').trim()) ? (env.PINTEREST_VERIFICACAO ?? '').trim() : '',
    },
    convite: { ativo: ligado(env, 'CONVITE_ATIVO', false), porDia: Math.min(6, Math.max(0, numero(env, 'CONVITES_POR_DIA', 3))), tipo: opcao(env, 'CONVITE_TIPO', ['blog', 'canal', 'misto'] as const, 'canal'), canalPorDia: Math.max(0, numero(env, 'CONVITES_CANAL_POR_DIA', 1)), horasBio: horas(env.CONVITES_BIO_HORAS, []), horasCanal: horas(env.CONVITES_CANAL_HORAS, []) },
    quiz: {
      ativo: ligado(env, 'QUIZ_ATIVO', false),
      // Chat privado do dono (ID numérico) que recebe o vídeo do quiz pronto, com a legenda, para postar no TikTok e nos Shorts. Vazio = não envia.
      enviarPara: /^-?\d{5,}$/.test((env.QUIZ_ENVIAR_PARA ?? '').trim()) ? (env.QUIZ_ENVIAR_PARA ?? '').trim() : '',
      // O preço é a estrela do quiz: por padrão só a Shopee, onde o preço vem direto da API (no Mercado Livre pela API ele pode diferir da página).
      lojas: env.QUIZ_LOJAS === undefined ? ['shopee'] : lista(env.QUIZ_LOJAS).map((l) => l.toLowerCase()),
      porDia: Math.min(4, Math.max(0, numero(env, 'QUIZ_POR_DIA', 1))),
      dias: lista(env.QUIZ_DIAS === undefined ? '0,1,2,3,4,5,6' : env.QUIZ_DIAS).map(Number).filter((n) => Number.isInteger(n) && n >= 0 && n <= 6),
      // O formato de cada dia da semana (domingo a sábado): preco, sombra ("Que produto é esse?") ou prefere ("Qual você prefere?"). Valor inválido ou faltando = preco.
      formatos: Array.from({ length: 7 }, (_, i) => {
        const f = (lista(env.QUIZ_FORMATOS)[i] ?? 'preco').toLowerCase();
        return f === 'sombra' || f === 'prefere' ? f : 'preco';
      }),
    },
    whatsapp: { ativo: ligado(env, 'WHATSAPP_ATIVO', true), porRodada: numero(env, 'WHATSAPP_POR_RODADA', 0), envio: { maximoPorHora: Math.min(30, Math.max(1, numero(env, 'WHATSAPP_MAX_POR_HORA', 10))), esperaMinSeg: Math.max(20, numero(env, 'WHATSAPP_ESPERA_MIN_SEG', 60)), esperaMaxSeg: Math.max(30, numero(env, 'WHATSAPP_ESPERA_MAX_SEG', 150)), idadeMaximaMin: Math.max(15, numero(env, 'WHATSAPP_IDADE_MAXIMA_MIN', 45)), maisNovaPrimeiro: ligado(env, 'WHATSAPP_MAIS_NOVA_PRIMEIRO', true) }, rodape: ligado(env, 'WHATSAPP_RODAPE', true), semFoto: lista(env.WHATSAPP_SEM_FOTO).map((n) => n.toLowerCase()), ...semPausados(env) },
    social: { ativo: ligado(env, 'SOCIAL_ATIVO', true) },
    instagram: {
      ativo: ligado(env, 'INSTAGRAM_ATIVO', false),
      // Tolerante a erro de colagem: tira espaço, quebra de linha e aspas do token e do ID (o Instagram recusa um token com quebra de linha no fim).
      token: (env.INSTAGRAM_TOKEN ?? '').replace(/[\s"'`]/g, ''),
      userId: (env.INSTAGRAM_USER_ID ?? '').replace(/[\s"'`]/g, ''),
      feedPorDia: numero(env, 'INSTAGRAM_FEED_POR_DIA', 3),
      storiesPorDia: numero(env, 'INSTAGRAM_STORIES_POR_DIA', 6),
      intervaloFeedMin: numero(env, 'INSTAGRAM_INTERVALO_FEED_MIN', 180),
      intervaloStoryMin: numero(env, 'INSTAGRAM_INTERVALO_STORY_MIN', 60),
      // O Instagram só recebe produtos que passam confiança: bem avaliados, muito vendidos e sem cara de genérico.
      notaMinima: numero(env, 'INSTAGRAM_NOTA_MINIMA', 4.6),
      vendasMinimas: numero(env, 'INSTAGRAM_VENDAS_MINIMAS', 300),
      // Carrossel do dia (só a dica "Antes de comprar", sem preço): no máximo um por dia (conta como post de feed).
      carrosselPorDia: numero(env, 'INSTAGRAM_CARROSSEL_POR_DIA', 1),
      carrosselItens: Math.min(9, Math.max(3, numero(env, 'INSTAGRAM_CARROSSEL_ITENS', 5))),
      carrosselTetos: lista(env.INSTAGRAM_CARROSSEL_TETOS === undefined ? '50,100,200' : env.INSTAGRAM_CARROSSEL_TETOS).map(Number).filter((n) => Number.isFinite(n) && n > 0),
      // Dias da semana (0 = domingo ... 6 = sábado) em que o carrossel da dica sai; nos outros dias não há carrossel.
      dicasDias: lista(env.INSTAGRAM_DICAS_DIAS === undefined ? '2,4,6' : env.INSTAGRAM_DICAS_DIAS).map(Number).filter((n) => Number.isInteger(n) && n >= 0 && n <= 6),
      // Horas (0 a 23, de Brasília) em que o robô pode publicar. Fora delas ele espera, para os posts caírem nos horários em que
      // mais gente está online em vez de saírem todos na primeira rodada do dia. Vazio = qualquer hora do horário de postagem.
      horariosFeed: horas(env.INSTAGRAM_HORARIOS_FEED, [12, 18, 21]),
      horariosStories: horas(env.INSTAGRAM_HORARIOS_STORIES, [8, 10, 12, 15, 18, 20, 21]),
      reelsPorDia: numero(env, 'INSTAGRAM_REELS_POR_DIA', 1),
      horariosReels: horas(env.INSTAGRAM_HORARIOS_REELS, [19, 20]),
      // Story "Hoje no grupo" (o resumo do que o grupo entregou no dia), uma vez por dia a partir desta hora. 0 desliga.
      resumoHora: numero(env, 'INSTAGRAM_RESUMO_HORA', 21),
      dataHora: numero(env, 'INSTAGRAM_DATA_HORA', 10),
      // Stories de convite aos canais (Telegram e canal do WhatsApp): um em cada hora da lista, no máximo 2 por dia. INSTAGRAM_CONVITE_STORIES=0 desliga.
      storiesDeDadosHoras: horas(env.INSTAGRAM_STORIES_DE_DADOS_HORAS, []),
      conviteHoras: ligado(env, 'INSTAGRAM_CONVITE_STORIES', true) ? horas(env.INSTAGRAM_CONVITE_STORIES_HORAS, [12, 20]).slice(0, 2) : [],
      // Dias da semana do carrossel "Por que entrar no grupo" (no máximo um por semana). Vazio = nunca. Padrão: segunda.
      perguntaDias: lista(env.INSTAGRAM_PERGUNTA_DIAS === undefined ? '0,5' : env.INSTAGRAM_PERGUNTA_DIAS).map(Number).filter((n) => Number.isInteger(n) && n >= 0 && n <= 6),
      grupoDias: lista(env.INSTAGRAM_GRUPO_DIAS === undefined ? '1' : env.INSTAGRAM_GRUPO_DIAS).map(Number).filter((n) => Number.isInteger(n) && n >= 0 && n <= 6),
      palavrasBloqueadas: env.INSTAGRAM_PALAVRAS_BLOQUEADAS === undefined ? ['generico', 'paralelo', 'similar', 'replica', 'imitacao', 'sem marca', 'inspirado', 'primeira linha'] : lista(env.INSTAGRAM_PALAVRAS_BLOQUEADAS),
      tokenData: (env.INSTAGRAM_TOKEN_DATA ?? '').trim(),
      // "Comenta QUERO": quem comenta uma das palavras recebe o link no direct (o robô lê os comentários a cada rodada).
      comentaQuero: ligado(env, 'INSTAGRAM_COMENTA_QUERO', true),
      // "Oferta nº 247 · link na bio" nas legendas, com busca pelo número na página da bio.
      codigoNaBio: ligado(env, 'INSTAGRAM_CODIGO_NA_BIO', false),
      linkNaLegenda: ligado(env, 'INSTAGRAM_LINK_NA_LEGENDA', false),
      // Há uma automação (ManyChat) que responde "eu quero" mandado no direct: as legendas e o fim do Reel oferecem essa opção.
      directEuQuero: ligado(env, 'INSTAGRAM_DIRECT_EU_QUERO', false),
      // Posts que outra ferramenta responde (ex.: um Reel turbinado no ManyChat): o robô não lê os comentários deles. Vale o link do post.
      queroIgnorar: (env.INSTAGRAM_QUERO_IGNORAR ?? '').split(',').map((v) => v.trim()).filter(Boolean),
      palavrasDoComentario: lista(env.INSTAGRAM_PALAVRAS_DO_COMENTARIO ?? 'quero,eu quero,link,manda,me manda,qual o link,preco,quanto,grupo'),
      respostasPorRodada: numero(env, 'INSTAGRAM_RESPOSTAS_POR_RODADA', 25),
      // Reel animado com o Remotion (pasta remotion/). Se ele não estiver instalado ou falhar, sai o Reel simples (ffmpeg).
      reelRemotion: ligado(env, 'REEL_REMOTION', true),
      reelEstilo: opcao(env, 'REEL_ESTILO', ['achados', 'impacto', 'oferta'] as const, 'achados'),
      reelPreco: ligado(env, 'REEL_PRECO', false),
      reelVoz: ligado(env, 'REEL_VOZ', true),
      reelNomeIa: ligado(env, 'REEL_NOME_DA_IA', true),
      reelSoDeUmProduto: ligado(env, 'REEL_SO_DE_UM_PRODUTO', false),
      // Reel de destaque (um produto só, "comenta EU QUERO"): os nichos que vendem pelo olho. Ocupa o 2º Reel do dia. Vazio = nunca.
      destaqueNichos: lista(env.INSTAGRAM_DESTAQUE_NICHOS === undefined ? 'todos' : env.INSTAGRAM_DESTAQUE_NICHOS).map((n) => n.toLowerCase()),
      // Quantos dos Reels do dia são de destaque (um produto só). Os outros são de 3 achados.
      reelsDeDestaque: numero(env, 'INSTAGRAM_REELS_DE_DESTAQUE', 3),
      // Palavras do título que ganham a vez no Reel de destaque (roupa feminina vende pelo olho). Vazio = sem preferência.
      // Nichos que só saem em Reel: ficam de fora do post de feed, dos Stories e do carrossel (INSTAGRAM_SO_NOS_REELS=moda).
      soNosReels: lista(env.INSTAGRAM_SO_NOS_REELS === undefined ? 'moda' : env.INSTAGRAM_SO_NOS_REELS).map((n) => n.toLowerCase()),
      // Quantos dos primeiros Reels do dia são de roupa feminina; os seguintes dão preferência a outros produtos.
      // Os nichos que vão para o Instagram (feed, Stories, carrossel e Reels). Vazio = todos. Os outros seguem para o Telegram e o WhatsApp.
      nichos: lista(env.INSTAGRAM_NICHOS === undefined ? 'tech,moda,games,casa' : env.INSTAGRAM_NICHOS).map((n) => n.toLowerCase()),
      // Problema → solução (src/problemas.ts) no gancho do Reel de destaque e na primeira linha da legenda. Desligado até a revisão.
      problemas: ligado(env, 'INSTAGRAM_PROBLEMAS', false),
      reelsDeRoupa: numero(env, 'INSTAGRAM_REELS_DE_ROUPA', 1),
      // Fotos mínimas do anúncio para virar Reel de destaque (3 = só galeria, sem zoom em foto parada). 0 = qualquer produto.
      destaqueMinFotos: numero(env, 'INSTAGRAM_DESTAQUE_MIN_FOTOS', 3),
      destaquePrefere: lista(env.INSTAGRAM_DESTAQUE_PREFERE === undefined ? 'vestido,saia,conjunto feminino,blusa feminina,cropped,macacao feminino,biquini,body feminino' : env.INSTAGRAM_DESTAQUE_PREFERE).map((p) => p.toLowerCase()),
    },
    painel: { porta: numero(env, 'PAINEL_PORTA', 3210) },
    reelFinal: { variado: ligado(env, 'REEL_VARIADO', true), ficha: ligado(env, 'REEL_FICHA_FINAL', true), formatos: (env.REEL_FORMATOS ?? '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean), temporada: Math.max(0, Math.floor(Number(env.REEL_TEMPORADA ?? 0)) || 0), dados: ligado(env, 'REEL_DE_DADOS', false), dadosPorDia: Math.max(0, Math.floor(Number(env.REEL_DE_DADOS_POR_DIA ?? 0)) || 0) },
  };
}

/** Lista o que falta preencher para o robô postar de verdade. Vazio = tudo certo. */
export function problemasDeConfig(c: Config): string[] {
  const p: string[] = [];
  if (!c.telegram.token) p.push('TELEGRAM_BOT_TOKEN está vazio (crie o bot no @BotFather).');
  if (!c.telegram.chatId) p.push('TELEGRAM_CHAT_ID está vazio (ex.: @seucanal).');
  if (!c.shopee.ativo && !c.ml.ativo && !c.amazon.ativo && !c.promobit.ativo && !c.espelho.ativo && !c.canaisTelegram.ativo) p.push('Nenhuma loja está ativa.');
  if (c.shopee.ativo && (!c.shopee.appId || !c.shopee.secret)) {
    p.push('Shopee ativa, mas SHOPEE_APP_ID ou SHOPEE_SECRET estão vazios.');
  }
  if (c.espelho.ativo && (!c.ml.mattWord || !c.ml.mattTool)) p.push('Espelho ativo, mas ML_MATT_WORD ou ML_MATT_TOOL estão vazios (sem eles nenhuma oferta do espelho sai com o seu código).');
  if (c.canaisTelegram.ativo && (!c.ml.mattWord || !c.ml.mattTool)) p.push('Canais do Telegram ativos, mas ML_MATT_WORD ou ML_MATT_TOOL estão vazios (sem eles nenhuma oferta sai com o seu código).');
  if (c.canaisTelegram.ativo && !c.canaisTelegram.canais.length) p.push('TELEGRAM_CANAIS_ATIVO=1, mas TELEGRAM_CANAIS está vazio (liste os canais públicos, separados por vírgula).');
  if (c.promobit.ativo && (!c.ml.mattWord || !c.ml.mattTool)) p.push('Promobit ativo, mas ML_MATT_WORD ou ML_MATT_TOOL estão vazios (sem eles nenhuma oferta do ML sai com o seu código).');
  if (c.ml.ativo) {
    if (!c.ml.mattWord || !c.ml.mattTool) p.push('Mercado Livre ativo, mas ML_MATT_WORD ou ML_MATT_TOOL estão vazios (sem eles o link não leva seu código).');
  }
  if (c.amazon.ativo) p.push('A Amazon ainda não coleta ofertas sozinha (fase 2). Deixe AMAZON_ATIVO=0 por enquanto.');
  if (c.ritmo.horaInicio >= c.ritmo.horaFim) p.push('HORA_INICIO precisa ser menor que HORA_FIM.');
  return p;
}

/** Problemas que só afetam o blog (não impedem o robô de postar no Telegram). */
export function problemasDoBlog(c: Config): string[] {
  const p: string[] = [];
  if (c.blog.publicar === 'git' && !c.blog.url) p.push('BLOG_PUBLICAR=git, mas BLOG_URL está vazio (o endereço público do blog).');
  return p;
}
