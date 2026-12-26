import { lerMetricasDoInstagram } from './metricas.ts';
import { execFile } from 'node:child_process';
import { appendFileSync, writeFileSync } from 'node:fs';
import { FonteSimulada, OFERTAS_SIMULADAS } from './fontes/simulada.ts';
import { iniciarPainel } from './painel.ts';
import { Robo, apiDoMercadoLivre } from './robo.ts';
import { publicarControle, type DadosDaRodada } from './exportar.ts';
import { gravarPngsDoCarrossel, prepararCarrossel } from './carrossel.ts';
import { publicarNoInstagram, responderComentarios } from './instagram.ts';
import { type Alerta, chaveDoAviso } from './alertas.ts';
import { avisarIndexNow } from './seo.ts';
import { gravarPins, prepararPins, publicarNoPinterest } from './pinterest.ts';
import { gravarQuiz, prepararQuiz } from './quiz.ts';
import { copiarReelsAgendados } from './agendados.ts';
import { gravarReel, prepararReel } from './reel.ts';
import { comentaQueroAtivo, gravarPngs, prepararSocial } from './social.ts';
import { gravarBannerDaBio, gravarBio } from './bio.ts';
import { avisosNoTelegram, previaDeCampanhas } from './avisos-telegram.ts';
import { confirmarCupomPostado, cuponsAprovados, enviarCandidatosDeCupom } from './cupons-aprovacao.ts';
import { chaveDoCupom } from './cupons.ts';
import { lerComandosDoTelegram } from './comandos.ts';
import { PublicadorDeTeste } from './telegram.ts';
import { gravarStoryDeDados } from './stories.ts';
import { gravarConviteDoStory, gravarDataEspecial, gravarResumoDoDia } from './vitrine.ts';

const pausa = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Quantas coletas seguidas com falha antes de a rodada ficar vermelha (o GitHub avisa por e-mail). */
const FALHAS_PARA_ALERTAR = 3;

function abrirNoNavegador(url: string): void {
  const [comando, args] =
    process.platform === 'win32' ? ['cmd', ['/c', 'start', '', url]] : process.platform === 'darwin' ? ['open', [url]] : ['xdg-open', [url]];
  execFile(comando as string, args as string[], { windowsHide: true }, () => undefined);
}

/** Demonstração: ofertas inventadas, nada é enviado e nada mexe no seu .env nem no seu banco. */
function criarRoboDeDemonstracao(): Robo {
  const robo = new Robo({
    caminhoEnv: '.env.demonstracao',
    modeloEnv: '',
    caminhoBanco: ':memory:',
    envBase: {
      ...process.env,
      TELEGRAM_BOT_TOKEN: 'demonstracao',
      TELEGRAM_CHAT_ID: '@canal_de_demonstracao',
      SHOPEE_APP_ID: 'demonstracao',
      SHOPEE_SECRET: 'demonstracao',
      MINUTOS_ENTRE_POSTS: '1',
      HORA_INICIO: '0',
      HORA_FIM: '24',
      BLOG_ATIVO: '1',
      BLOG_NOME: 'Mata Preço (demonstração)',
      BLOG_PASTA: 'blog-demonstracao',
    },
    criarFontes: () => [new FonteSimulada()],
    criarPublicador: () => new PublicadorDeTeste(),
  });
  // Histórico de preços inventado, para o gráfico e o selo de "menor preço" aparecerem.
  const agora = Date.now();
  for (const o of OFERTAS_SIMULADAS) {
    for (let dia = 6; dia >= 1; dia--) {
      robo.banco.registrarPreco({ ...o, preco: Math.round(o.preco * (1 + 0.04 * dia + (dia % 2) * 0.03) * 100) / 100 }, new Date(agora - dia * 86_400_000));
    }
  }
  return robo;
}

/**
 * Modo nuvem: uma rodada completa e sai. É o que o GitHub Actions executa a cada meia hora.
 * Coleta as ofertas, posta algumas no Telegram, atualiza o blog e faz a faxina do banco.
 * As chaves vêm dos Secrets do repositório; os ajustes, do arquivo ajustes.env.
 */
async function modoNuvem(): Promise<void> {
  const robo = new Robo({ caminhoEnv: 'ajustes.env', modeloEnv: '' });
  const rodada: DadosDaRodada = { postados: 0 };
  const resumo: string[] = ['## Rodada do robô', ''];
  const dizer = (linha: string) => {
    resumo.push(linha);
    console.log(linha.replace(/^- /, ''));
  };
  // Avisos para o dono: vão só para o painel (status.json), nunca para Telegram, WhatsApp ou blog.
  const avisos: Alerta[] = [];
  const avisar = (chave: string, texto: string, nivel: Alerta['nivel'] = 'aviso') => void avisos.push({ chave, texto, nivel });

  const problemas = robo.problemas();
  if (problemas.length) {
    dizer('**O robô ainda não pode rodar.** Falta cadastrar em Settings → Secrets and variables → Actions:');
    for (const p of problemas) {
      dizer(`- ${p}`);
      avisar(chaveDoAviso('config', p), p, 'erro');
    }
    process.exitCode = 1;
  } else {
    // Comandos do Telegram (tema do dia): lê o que o dono mandou ao bot; se mudou algo, remonta a configuração antes da coleta.
    // Desligado sem TELEGRAM_COMANDOS_CHAT no ajustes.env; qualquer erro é ignorado.
    try {
      const mudou = await lerComandosDoTelegram(robo.banco, robo.config.telegram.token, String(robo.env.TELEGRAM_COMANDOS_CHAT ?? '').trim(), new Date(), { temaAtivo: robo.config.temaDoDia, menuNaVps: String(robo.env.TELEGRAM_MENU_NA_VPS ?? '').trim() === '1' });
      if (mudou) {
        robo.recarregar();
        dizer('- Comando recebido pelo Telegram: ajustes de tema atualizados.');
      }
    } catch {
      // nunca atrapalha a rodada
    }
    const coleta = await robo.coletarAgora();
    rodada.coleta = coleta;
    dizer(`- Coleta: ${coleta.coletadas} ofertas vistas, ${coleta.aprovadas} aprovadas.`);
    for (const [fonte, erro] of Object.entries(coleta.errosPorFonte)) dizer(`- **Erro em ${fonte}:** ${erro}`);
    for (const [fonte, aviso] of Object.entries(coleta.avisosPorFonte)) {
      dizer(`- **Aviso em ${fonte}:** ${aviso}`);
      avisar(chaveDoAviso(`coleta-${fonte}`, aviso), aviso);
    }
    // Por que as ofertas vistas não foram aprovadas, loja a loja (para achar o filtro que está esvaziando a fila).
    for (const [loja, motivos] of Object.entries(coleta.reprovadasPorLoja)) {
      const lista = Object.entries(motivos).sort((a, b) => b[1] - a[1]).map(([m, n]) => `${m} x${n}`).join(', ');
      if (lista) dizer(`- Reprovadas (${loja}): ${lista}.`);
    }
    // Se nenhuma loja respondeu, a rodada termina em vermelho para chamar atenção, mas o blog e o banco seguem.
    const fontesComErro = Object.keys(coleta.errosPorFonte).length;
    if (fontesComErro > 0 && coleta.coletadas === 0) {
      process.exitCode = 1;
      avisar('coleta:todas', `Nenhuma loja respondeu na coleta: ${Object.entries(coleta.errosPorFonte).map(([l, e]) => `${l} (${e})`).join('; ')}`, 'erro');
    }
    // Uma loja quebrada em silêncio (as outras seguem postando) vira alerta depois de 3 coletas seguidas.
    // Loja pausada (ex.: ML_ATIVO=0) não coleta, então nunca zera a contagem: não vale alerta nem rodada vermelha.
    const lojaLigada: Record<string, boolean> = { mercadolivre: robo.config.ml.ativo, shopee: robo.config.shopee.ativo, amazon: robo.config.amazon.ativo, promobit: robo.config.promobit.ativo, espelho: robo.config.espelho.ativo, canais: robo.config.canaisTelegram.ativo };
    for (const f of robo.banco.fontesComFalhas(FALHAS_PARA_ALERTAR).filter((f) => lojaLigada[f.fonte] !== false)) {
      dizer(`- **ALERTA: ${f.fonte} falhou ${f.falhas} coletas seguidas.** Último erro: ${f.erro}`);
      avisar(`coleta:${f.fonte}`, `A coleta de ${f.fonte} falhou ${f.falhas} vezes seguidas. Último erro: ${f.erro}`, 'erro');
      process.exitCode = 1;
    }

    let postados = 0;
    let motivoDaParada = '';
    // Em data grande (10.10, Black Friday...), mais posts por rodada no Telegram (DATAS_POSTS_EXTRA).
    const postsDaRodada = robo.config.ritmo.postsPorRodada + robo.postsExtraDeHoje();
    if (postsDaRodada > robo.config.ritmo.postsPorRodada) dizer(`- Data grande hoje: ${postsDaRodada} posts nesta rodada (o normal são ${robo.config.ritmo.postsPorRodada}).`);
    // Cada rodada tem as suas vagas no canal geral. O post que só vai para o grupo de um nicho (a cota dele no geral acabou) não gasta vaga:
    // sai a mais, até o mesmo tanto da rodada, e o geral segue recebendo mesmo quando um nicho está atrás do seu mínimo.
    let soDeNicho = 0;
    for (let i = 0; postados < postsDaRodada && i < postsDaRodada * 2; i++) {
      if (i > 0) await pausa(3000);
      const r = await robo.postarAgora(undefined, false, soDeNicho >= postsDaRodada);
      if (!r.postou) {
        motivoDaParada = r.motivo === 'erro' ? `erro: ${r.detalhe}` : r.motivo;
        if (r.motivo === 'erro') process.exitCode = 1;
        break;
      }
      // Sem nenhum canal do Telegram, a oferta foi só para o grupo de WhatsApp do nicho.
      if (r.canais.length) postados++;
      else soDeNicho++;
      for (const aviso of r.avisos) dizer(`- **Aviso de roteamento:** ${aviso}`);
    }
    for (const aviso of [...robo.config.rotas.avisos, ...robo.config.whatsapp.avisos]) {
      dizer(`- **Aviso nas rotas:** ${aviso}`);
      avisar(chaveDoAviso('rotas', aviso), aviso);
    }
    if (robo.config.temaDoDia) dizer(`- Tema do dia: ${robo.config.temaDoDia}.`);
    const convite = await robo.postarConviteAgora();
    if (convite.postou) dizer('- Convite para os canais postado no Telegram.');
    else if (convite.motivo && !/fora do dia|já postado|Telegram não configurado/.test(convite.motivo)) avisar('convite:erro', `Não consegui postar o convite aos outros canais: ${convite.motivo}`);
    // Datas especiais (10.10, Black Friday...): aviso no Telegram e lembretes para o dono (só no painel).
    const data = await robo.postarDataEspecialAgora();
    if (data.postou) dizer('- Aviso de data especial postado no Telegram.');
    else if (data.motivo && !/desligado|fora do horário|nenhuma data|Telegram não configurado/.test(data.motivo)) avisar('datas:erro', `Não consegui postar o aviso da data especial: ${data.motivo}`);
    for (const a of data.avisos) avisar(a.chave, a.texto);
    if (motivoDaParada === 'fila vazia') avisar('fila:vazia', 'A fila de ofertas está vazia: não há o que postar até a próxima coleta trazer ofertas aprovadas.');
    else if (motivoDaParada.startsWith('erro')) avisar('telegram:erro', `Falha ao postar no Telegram (${motivoDaParada})`, 'erro');
    rodada.postados = postados;
    rodada.parou = motivoDaParada;
    const d = robo.descartes;
    if (d.parecidosComPostados || d.perdeuParaMelhorVendedor) dizer(`- Fila: ${d.parecidosComPostados} ofertas tiradas por serem parecidas com algo postado nas últimas ${robo.config.ritmo.parecidosHoras} h e ${d.perdeuParaMelhorVendedor} por perderem para outro anúncio do mesmo tipo.`);
    dizer(`- Telegram: ${postados} ofertas postadas${soDeNicho ? ` (e ${soDeNicho} só para grupos de nicho)` : ''}${motivoDaParada ? ` (parou por: ${motivoDaParada})` : ''}. Na fila: ${robo.banco.tamanhoDaFila()}.`);

    // Cupons do Mercado Livre e da Amazon, cadastrados em cupons.json (no máximo CUPONS_POR_DIA por dia).
    if (robo.config.cupons.ativo) {
      const cupom = await robo.postarCupomAgora();
      for (const aviso of cupom.avisos) {
        dizer(`- **Aviso nos cupons:** ${aviso}`);
        avisar(chaveDoAviso('cupons', aviso), aviso);
      }
      if (cupom.resultado.postou) {
        const postado = cupom.resultado.cupom;
        dizer(`- Cupom postado: ${postado.titulo}`);
        // Foi um que você aprovou no Telegram (botão Postar): avisa lá que saiu.
        if (robo.config.cupons.aprovacao && cuponsAprovados(robo.banco, new Date()).some((c) => chaveDoCupom(c) === chaveDoCupom(postado))) {
          await confirmarCupomPostado(robo.env, robo.config.telegram.token, postado);
        }
      }
      else if (cupom.resultado.motivo === 'erro') dizer(`- **Erro ao postar cupom:** ${cupom.resultado.detalhe}`);
    }

    // Campanhas da Shopee (CAMPANHAS_POR_DIA) e leitura das vendas para o painel. Erro aqui é aviso: não derruba a rodada.
    const campanha = await robo.postarCampanhaAgora();
    if (campanha.postou) dizer(`- Campanha da Shopee postada: ${campanha.campanha.nome}`);
    else if (campanha.motivo === 'erro') dizer(`- **Aviso na campanha da Shopee:** ${campanha.detalhe}`);
    try {
      const vendas = await robo.atualizarVendasAgora();
      if (vendas !== undefined) dizer(`- Vendas da Shopee: ${vendas} itens lidos (últimos ${robo.config.vendas.dias} dias).`);
    } catch (e) {
      dizer(`- **Aviso nas vendas da Shopee:** ${(e as Error).message}`);
    }
  }

  // O blog é gravado mesmo sem chaves: assim o site existe desde a primeira execução.
  if (robo.config.blog.ativo) {
    const blog = await robo.gerarBlogAgora();
    rodada.blog = blog;
    // IndexNow: avisa o Bing e outros buscadores das páginas novas (a chave só vale depois que o arquivo dela está no ar: se recusar, tenta na rodada seguinte).
    try {
      const nx = await avisarIndexNow(robo.banco, robo.config, blog.enderecos ?? [], new Date());
      if (nx.avisadas) dizer(`- IndexNow: ${nx.avisadas} páginas avisadas aos buscadores.`);
      for (const a of nx.avisos) dizer(`- Aviso do IndexNow: ${a}`);
    } catch (e) {
      dizer(`- Aviso: o IndexNow falhou (${(e as Error).message}).`);
    }
    dizer(`- Blog: ${blog.guias ?? 0} guias, ${blog.postsDeHoje} posts de hoje, ${blog.postsNoAr} no ar${blog.textosDeIA ? `, ${blog.textosDeIA} textos novos da IA (${blog.modeloDeIA})` : ''}.`);
    for (const aviso of blog.avisos) {
      dizer(`- Aviso do blog: ${aviso}`);
      avisar(chaveDoAviso('blog', aviso), aviso);
    }
    if (robo.config.blog.url) dizer(`- Endereço: ${robo.config.blog.url}`);
  }

  // Painel, status e fila do WhatsApp vão para a pasta do blog e sobem junto com o site.
  try {
    const artes = await prepararSocial(robo.banco, robo.config, new Date());
    const pngs = await gravarPngs(robo.banco, robo.config, new Date());
    if (pngs.semConversor) {
      dizer('- Aviso: faltou instalar o conversor de imagens (@resvg/resvg-js); o Instagram não terá imagens.');
      avisar('instagram:sem-conversor', 'Faltou instalar o conversor de imagens (@resvg/resvg-js): o Instagram não terá imagens.', 'erro');
    }
    // Carrossel do dia (dica "Antes de comprar"): criado numa rodada, com as imagens no ar na seguinte, quando é publicado.
    if (await prepararCarrossel(robo.banco, robo.config, new Date())) dizer('- Instagram: carrossel do dia preparado; sai na próxima rodada, quando as imagens estiverem no ar.');
    await gravarPngsDoCarrossel(robo.banco, robo.config, new Date());
    // Reel do dia (vídeo com trilha): montado numa rodada, publicado na seguinte (e dentro das horas dos Reels).
    if (await prepararReel(robo.banco, robo.config, new Date())) dizer('- Instagram: Reel do dia preparado; sai quando o vídeo estiver no ar e na hora certa.');
    if (await prepararQuiz(robo.banco, robo.config, new Date())) dizer('- Instagram: quiz "Preço certo" preparado; sai quando o vídeo estiver no ar e na hora certa.');
    copiarReelsAgendados(robo.config, new Date());
    const avisoDoReel = (await gravarReel(robo.banco, robo.config, new Date())) ?? (await gravarQuiz(robo.banco, robo.config, new Date()));
    if (avisoDoReel) {
      dizer(`- Aviso do Instagram: ${avisoDoReel}`);
      avisar(chaveDoAviso('reel', avisoDoReel), avisoDoReel);
    }
    // Story "Hoje no grupo" (a vitrine do grupo): gravado a partir de uma hora antes da hora do resumo.
    await gravarResumoDoDia(robo.banco, robo.config, new Date());
    // Story da data grande de hoje (10.10, Black Friday...): gravado a partir de uma hora antes da hora dele.
    await gravarDataEspecial(robo.banco, robo.config, new Date());
    // Story de convite ao Telegram e ao canal do WhatsApp (INSTAGRAM_CONVITE_STORIES_HORAS): gravado a partir de uma hora antes.
    await gravarConviteDoStory(robo.config, new Date());
    // Stories de dados (INSTAGRAM_STORIES_DE_DADOS_HORAS): gráfico, quedas do dia, recibo, A ou B e "eu esperava", em rodízio.
    await gravarStoryDeDados(robo.banco, robo.config, new Date());
    const ig = await publicarNoInstagram(robo.banco, robo.config, new Date());
    if (robo.config.instagram.ativo) dizer(`- Instagram: ${ig.feed} posts de feed, ${ig.stories} stories e ${ig.reels} reels publicados.`);
    for (const a of ig.avisos) {
      dizer(`- Aviso do Instagram: ${a}`);
      avisar(chaveDoAviso('instagram', a), a, /recusou|token|venceu|faltam os secrets/i.test(a) ? 'erro' : 'aviso');
    }
    rodada.instagram = ig;
    // "Comenta QUERO": quem comentou recebe o link no direct.
    const comentarios = await responderComentarios(robo.banco, robo.config, new Date());
    if (robo.config.instagram.ativo && robo.config.instagram.comentaQuero) dizer(`- Instagram, comenta QUERO: ${comentarios.lidos} comentários lidos, ${comentarios.respondidos} links mandados no direct.`);
    for (const a of comentarios.avisos) {
      dizer(`- Aviso do Instagram: ${a}`);
      avisar(chaveDoAviso('instagram', a), a, 'aviso');
    }
    // Os números do Instagram (uma vez por dia): alcance, salvamentos e o tempo assistido de cada post e Reel, e qual gancho rende mais.
    const numeros = await lerMetricasDoInstagram(robo.banco, robo.config, new Date());
    for (const linha of numeros.relatorio ?? []) dizer(linha);
    if (numeros.aviso) {
      dizer(`- Aviso do Instagram: ${numeros.aviso}`);
      avisar(chaveDoAviso('instagram', numeros.aviso), numeros.aviso, 'aviso');
    }
    // Pinterest: pins novos do dia, imagens/planilha/feed/galeria no site e, com token e quadro, publicação pela API.
    try {
      const novos = await prepararPins(robo.banco, robo.config, new Date());
      const pins = await gravarPins(robo.banco, robo.config, new Date());
      if (pins.semConversor) avisar('pinterest:sem-conversor', 'Faltou instalar o conversor de imagens (@resvg/resvg-js): o Pinterest não terá imagens.', 'erro');
      const pin = await publicarNoPinterest(robo.banco, robo.config, new Date());
      if (robo.config.pinterest.ativo) dizer(`- Pinterest: ${novos} pins novos, ${pins.gravados} imagens no site (${robo.config.blog.url}/pinterest.html), ${pin.publicados} publicados pela API.`);
      for (const a of pin.avisos) {
        dizer(`- Aviso do Pinterest: ${a}`);
        avisar(chaveDoAviso('pinterest', a), a, /token|recusou/i.test(a) ? 'erro' : 'aviso');
      }
    } catch (e) {
      dizer(`- Aviso: o Pinterest falhou nesta rodada (${(e as Error).message}).`);
    }
    // Mercado Livre pausado (a API parou de entregar preço em 24/11/2026): o vigia testa com 2 ou 3 pedidos se o preço voltou e,
    // se voltou, avisa no Telegram privado (uma vez por dia) para religar com ML_ATIVO=1.
    if (!robo.config.ml.ativo) {
      const api = apiDoMercadoLivre(robo.config, robo.banco);
      if (api) {
        const vigia = await api.precoVoltou();
        dizer(`- Mercado Livre pausado; vigia da API: ${vigia.voltou ? 'VOLTOU' : 'sem preço ainda'} (${vigia.detalhe}).`);
        if (vigia.voltou) avisar('ml-voltou', `✅ O Mercado Livre voltou a entregar preço pela API (${vigia.detalhe}). Para religar: ML_ATIVO=1 no ajustes.env (ou me peça).`);
      }
    }
    robo.banco.registrarAvisos(avisos, new Date());
    // Resumo do dia, números do Instagram e alertas no seu Telegram privado (só manda mensagem; erro nunca atrapalha a rodada).
    try {
      const enviadas = await avisosNoTelegram(robo.banco, robo.env, robo.config.telegram.token, avisos, numeros.relatorio, new Date());
      const previa = await previaDeCampanhas(robo.banco, robo.env, robo.config.telegram.token, () => robo.campanhasAgora(), new Date());
      const candidatos = await enviarCandidatosDeCupom(robo.banco, robo.env, robo.config.telegram.token, robo.config.cupons.aprovacao, () => robo.garimparParaAprovacao(), new Date());
      if (enviadas || previa || candidatos) dizer(`- Telegram privado: ${enviadas + previa} aviso(s)${candidatos ? ` e ${candidatos} cupom(ns) para você aprovar` : ''} enviado(s) ao dono.`);
    } catch {
      // ignora
    }
    publicarControle(robo.banco, robo.config, rodada, new Date());
    const naBio = gravarBio(robo.banco, robo.config, new Date());
    if (!(await gravarBannerDaBio(robo.banco, robo.config, new Date()).catch(() => false)) && robo.config.blog.ativo) dizer('- Aviso: não consegui gerar o banner da página da bio (bio-ofertas.png).');
    if (robo.config.blog.url) dizer(`- Página do link da bio: ${robo.config.blog.url}/bio.html (${naBio} ofertas).`);
    if (artes) dizer(`- Redes sociais: ${artes} artes de Story novas.`);
    if (robo.config.whatsapp.ativo) dizer(`- WhatsApp: ${robo.banco.mensagensDoWhatsapp(12, new Date()).length} mensagens na fila do enviador.`);
  } catch (e) {
    dizer(`- Aviso: não consegui gravar o painel (${(e as Error).message}).`);
  }

  robo.banco.limpar(new Date());
  robo.fechar();
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${resumo.join('\n')}\n`);
}

/**
 * Só o "comenta QUERO": lê os comentários e manda os links no direct, sem coletar nem postar nada.
 * Roda várias vezes no intervalo entre as rodadas (job "proxima" do robo.yml), para quem comenta não esperar a rodada inteira.
 */
async function modoComentarios(): Promise<void> {
  const robo = new Robo({ caminhoEnv: 'ajustes.env', modeloEnv: '' });
  try {
    const ativoAntes = comentaQueroAtivo(robo.banco, robo.config, new Date());
    // Os posts dos últimos 15 dias, como a rodada normal: um Reel antigo ainda recebe "eu quero". A leitura só roda quando a contagem de comentários muda, então o custo é baixo.
    const c = await responderComentarios(robo.banco, robo.config, new Date(), fetch, undefined, 15);
    if (robo.config.instagram.ativo && robo.config.instagram.comentaQuero) console.log(`Comenta QUERO: ${c.lidos} comentários lidos, ${c.respondidos} links mandados no direct.`);
    for (const a of c.avisos) console.log(`Aviso do Instagram: ${a}`);
    const desligou = ativoAntes && !comentaQueroAtivo(robo.banco, robo.config, new Date());
    // O direct foi desligado agora: o aviso vai para o painel (a rodada normal não o repete, porque o comenta QUERO já está desligado).
    if (desligou) robo.banco.registrarAvisos(c.avisos.map((a) => ({ chave: chaveDoAviso('instagram', a), texto: a, nivel: 'aviso' as const })), new Date());
    // Só vale guardar o banco (52 MB) quando algo importante mudou: um link foi mandado ou o direct foi desligado.
    if (c.respondidos > 0 || desligou) writeFileSync('.comentarios-mudou', String(c.respondidos));
  } finally {
    robo.fechar();
  }
}

async function main(): Promise<void> {
  const args = new Set(process.argv.slice(2));
  if (args.has('--nuvem')) return modoNuvem();
  if (args.has('--comentarios')) return modoComentarios();
  if (args.has('--exportar-radar') || args.has('exportar-radar')) {
    const { exportarRadar } = await import('./exportar-radar.ts');
    const r = await exportarRadar(process.argv.slice(2));
    console.log(r.texto);
    if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${r.texto}\n`);
    if (!r.ok) process.exitCode = 1;
    return;
  }
  if (args.has('--shopee-schema')) {
    const { descreverApiShopee } = await import('./descobrir.ts');
    const appId = (process.env.SHOPEE_APP_ID ?? '').trim();
    const secret = (process.env.SHOPEE_SECRET ?? '').trim();
    if (!appId || !secret) {
      console.log('Cadastre SHOPEE_APP_ID e SHOPEE_SECRET (Settings → Secrets and variables → Actions).');
      process.exitCode = 1;
      return;
    }
    const { listarCampanhasShopee } = await import('./descobrir.ts');
    const relatorio = `${await descreverApiShopee(appId, secret)}\n\n${await listarCampanhasShopee(appId, secret)}`;
    console.log(relatorio);
    if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${relatorio}\n`);
    return;
  }
  const demonstracao = args.has('--teste');
  const robo = demonstracao ? criarRoboDeDemonstracao() : new Robo();

  if (args.has('--checar')) {
    const linhas = await robo.checar();
    for (const l of linhas) console.log(`${l.ok ? '✓' : '✗'} ${l.texto}`);
    const tudoCerto = linhas.length > 0 && linhas.every((l) => l.ok);
    console.log(tudoCerto ? '\nTudo certo. Pode rodar: npm start' : '\nCorrija os itens marcados com ✗ e rode de novo.');
    process.exitCode = tudoCerto ? 0 : 1;
    robo.fechar();
    return;
  }

  if (args.has('--uma-vez') || args.has('--blog')) {
    const problemas = robo.problemas();
    if (problemas.length && args.has('--uma-vez')) {
      console.log('Não dá para rodar ainda:');
      for (const p of problemas) console.log(`  - ${p}`);
      process.exitCode = 1;
    } else if (args.has('--uma-vez')) {
      await robo.coletarAgora();
      const r = await robo.postarAgora();
      if (!r.postou && r.motivo !== 'erro') robo.log(`sem post agora: ${r.motivo}`);
    } else {
      await robo.gerarBlogAgora();
    }
    robo.fechar();
    return;
  }

  const servidor = await iniciarPainel(robo, robo.config.painel.porta);
  const url = `http://localhost:${robo.config.painel.porta}`;
  if (demonstracao) console.log('DEMONSTRAÇÃO: ofertas inventadas, nenhum post é enviado de verdade.\n');
  robo.log(`Painel aberto em ${url} — deixe esta janela aberta. Ctrl+C para parar.`);
  const problemas = robo.problemas();
  if (problemas.length) {
    robo.log('O robô ainda não está postando. Abra o painel, vá em Configurações e preencha:');
    for (const p of problemas) robo.log(`  - ${p}`);
  }
  if (args.has('--abrir')) abrirNoNavegador(url);

  let rodando = true;
  process.on('SIGINT', () => {
    robo.log('Encerrando...');
    rodando = false;
  });

  while (rodando) {
    try {
      await robo.tick();
    } catch (e) {
      // Nenhum erro inesperado deve parar o robô.
      robo.log(`ERRO inesperado: ${(e as Error).stack ?? e}`);
    }
    for (let i = 0; i < 5 && rodando; i++) await pausa(1000);
  }
  servidor.close();
  robo.fechar();
}

main().catch((e) => {
  console.error(`Falha ao iniciar: ${(e as Error).message}`);
  process.exitCode = 1;
});
