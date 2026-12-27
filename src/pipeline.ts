import type { Config } from './config.ts';
import { horaDe, type Banco } from './db.ts';
import { escaparHtml, montarMensagemWhatsapp, rodapeDoWhatsapp } from './mensagem.ts';
import { escolherCampanha, type Campanha, type ItemVendido } from './shopee-extra.ts';
import { chaveDoCupom, escolherCupom, montarMensagemCupomWhatsapp, urlDoBannerDoCupom, type Cupom } from './cupons.ts';
import { CATEGORIAS, categorizar, contemPalavra, normalizar } from './categoria.ts';
import { avaliar, comissaoBaixa, degrauDeComissao } from './filtro.ts';
import { melhorVendedor, mesmoTipoDeProduto, parecidoComAlgum } from './parecidos.ts';
import { elegivelParaGuia, tipoDeGuia } from './guias.ts';
import { cotaDoGeralAgora, destinosDaOferta, geralAceita, limiteNoGeral, lojaParaEvitar, nichoDoCanal, nichosAbaixoDaMeta, nichosNoLimite, nichoTemDestinoProprio, pontosMinimosDoNicho, temWhatsappDoNicho } from './rotas.ts';
import { ErroTelegram, type Publicador } from './telegram.ts';
import type { Fonte, Loja, OfertaAvaliada } from './types.ts';

/** Oferta parada na fila por mais tempo que isso é descartada (o preço pode ter mudado). */
const HORAS_NA_FILA = 6;

export interface ResumoDaColeta {
  coletadas: number;
  aprovadas: number;
  reprovadasPorMotivo: Record<string, number>;
  /** Os mesmos motivos, separados por loja (para o log mostrar de onde vem cada reprovação). */
  reprovadasPorLoja: Record<string, Record<string, number>>;
  errosPorFonte: Record<string, string>;
  /** Avisos que não derrubaram a coleta (a loja respondeu por um caminho reserva). */
  avisosPorFonte: Record<string, string>;
}

/** Sem tema, tudo vale. Com tema (TEMA=celular,projetor), só o título que tem uma dessas palavras. */
export function dentroDoTema(titulo: string, config: Config): boolean {
  const tema = config.filtro.tema;
  if (!tema.length) return true;
  const t = normalizar(titulo);
  // Começo de palavra: "celular" pega "celulares"; "tv" pega "tvs" mas não "gravidade".
  const palavras = t.split(/[^a-z0-9]+/);
  return tema.some((p) => palavras.some((w) => w.startsWith(normalizar(p).trim())));
}

/** Busca ofertas em todas as lojas, guarda os preços no histórico e enfileira as aprovadas. */
export async function coletar(fontes: Fonte[], banco: Banco, config: Config, agora: Date = new Date()): Promise<ResumoDaColeta> {
  const resumo: ResumoDaColeta = { coletadas: 0, aprovadas: 0, reprovadasPorMotivo: {}, reprovadasPorLoja: {}, errosPorFonte: {}, avisosPorFonte: {} };

  const fracas: OfertaAvaliada[] = [];
  const comissaoBaixaIds = new Set<OfertaAvaliada>();
  const contar = (loja: string, motivo: string) => {
    resumo.reprovadasPorMotivo[motivo] = (resumo.reprovadasPorMotivo[motivo] ?? 0) + 1;
    const deLoja = (resumo.reprovadasPorLoja[loja] ??= {});
    deLoja[motivo] = (deLoja[motivo] ?? 0) + 1;
  };

  for (const fonte of fontes) {
    let ofertas;
    try {
      ofertas = await fonte.coletar();
    } catch (e) {
      // Uma loja com problema não derruba as outras.
      resumo.errosPorFonte[fonte.nome] = (e as Error).message;
      banco.registrarSaudeFonte(fonte.nome, (e as Error).message, agora);
      continue;
    }
    const avisoDaFonte = fonte.avisoDaColeta?.();
    if (avisoDaFonte) resumo.avisosPorFonte[fonte.nome] = avisoDaFonte;
    // Loja que responde mas devolve zero ofertas também conta como falha (o site pode ter mudado sem dar erro).
    banco.registrarSaudeFonte(fonte.nome, ofertas.length === 0 ? 'respondeu, mas sem nenhuma oferta' : undefined, agora);
    resumo.coletadas += ofertas.length;

    for (const oferta of ofertas) {
      const resultado = avaliar(oferta, banco, config, agora);
      // O preço entra no histórico mesmo quando a oferta é reprovada: é assim que detectamos quedas depois.
      if (Number.isFinite(oferta.preco) && oferta.preco > 0 && oferta.idProduto) {
        banco.registrarPreco(oferta, agora);
        banco.registrarVendas(oferta, agora);
      }

      // Os guias "Melhores X" usam todo produto de boa avaliação, mesmo sem desconto grande: guia é sobre qualidade, não só promoção.
      const tipo = tipoDeGuia(oferta.titulo);
      const bloqueada = config.filtro.palavrasBloqueadas.some((p) => contemPalavra(normalizar(oferta.titulo), p));
      if (tipo && !bloqueada && elegivelParaGuia(oferta, config.filtro.notaMinima)) banco.guardarParaGuia(tipo.slug, oferta, agora);

      // Toda oferta boa fica guardada como produto: é disso que o blog monta as listas "Top N".
      if (resultado.oferta) banco.guardarProduto(resultado.oferta, agora);

      if (resultado.aprovada && !dentroDoTema(resultado.oferta.titulo, config)) {
        contar(oferta.loja, 'fora do tema');
      } else if (resultado.aprovada && config.filtro.nichosAtivos.length && !config.filtro.nichosAtivos.includes(resultado.oferta.categoria)) {
        // Só os NICHOS_ATIVOS: o resto continua no blog, mas não vai para os canais.
        contar(oferta.loja, 'fora dos nichos ativos');
      } else if (resultado.aprovada && comissaoBaixa(resultado.oferta, config)) {
        // Shopee com comissão abaixo de SHOPEE_COMISSAO_MIN (10%): não entra direto. Fica com as fracas e só entra se faltar oferta,
        // descendo um degrau de comissão de cada vez (SHOPEE_COMISSAO_DEGRAUS: 7%, 5%, e os 3% padrão por último).
        fracas.push(resultado.oferta);
        comissaoBaixaIds.add(resultado.oferta);
      } else if (resultado.aprovada && resultado.oferta.pontos < pontosMinimosDoNicho(resultado.oferta.categoria, config)) {
        // Oferta aprovada mas fraca: não vai para os canais (continua no blog e nos guias), a não ser que a fila fique curta (abaixo).
        fracas.push(resultado.oferta);
      } else if (resultado.aprovada) {
        banco.enfileirar(resultado.oferta, agora);
        resumo.aprovadas++;
      } else {
        const chave = resultado.motivo.split(':')[0];
        contar(oferta.loja, chave);
      }
    }
  }

  // Equilíbrio: o corte de qualidade nunca pode parar o robô. Se a fila ficou curta, entram as melhores das fracas até a FILA_MINIMA.
  // Primeiro o degrau de comissão (10%+, depois 7%, 5%, 3%), depois a pontuação: com a fila curta, o corte de comissão desce aos poucos.
  fracas.sort((a, b) => degrauDeComissao(a, config) - degrauDeComissao(b, config) || b.pontos - a.pontos);
  const resgatadas = new Set<OfertaAvaliada>();
  const resgatar = (oferta: OfertaAvaliada) => {
    banco.enfileirar(oferta, agora);
    resumo.aprovadas++;
    resgatadas.add(oferta);
  };
  let vagas = Math.max(0, config.filtro.filaMinima - banco.tamanhoDaFila());
  for (const oferta of fracas) {
    if (vagas <= 0) break;
    resgatar(oferta);
    vagas--;
  }
  // Cada loja de LOJA_PROPORCAO também mantém o seu mínimo na fila. A pontuação favorece quem informa vendas e nota (a Shopee), e a API do
  // Mercado Livre não dá nenhum dos dois: sem isto, a fila enchia só de Shopee, a válvula de cima nunca abria e o Mercado Livre sumia dos canais.
  for (const loja of Object.keys(config.ritmo.proporcaoDasLojas) as Loja[]) {
    let faltam = Math.max(0, config.filtro.filaMinima - banco.tamanhoDaFilaDaLoja(loja));
    for (const oferta of fracas) {
      if (faltam <= 0) break;
      if (oferta.loja !== loja || resgatadas.has(oferta)) continue;
      resgatar(oferta);
      faltam--;
    }
  }
  // E cada nicho com canal ou grupo próprio mantém um mínimo de ofertas na fila: sem isso o canal dele ficaria vazio sempre que o nicho
  // tivesse pouca oferta boa no dia (nicho pequeno raramente ganha do ranking geral).
  for (const nicho of config.shopee.nichosPrioritarios) {
    let faltam = Math.max(0, config.filtro.filaMinimaDoNicho - banco.tamanhoDaFilaDoNicho(nicho));
    for (const oferta of fracas) {
      if (faltam <= 0) break;
      if (oferta.categoria !== nicho || resgatadas.has(oferta)) continue;
      resgatar(oferta);
      faltam--;
    }
  }
  for (const oferta of fracas) if (!resgatadas.has(oferta)) contar(oferta.loja, comissaoBaixaIds.has(oferta) ? 'comissão abaixo do mínimo' : 'pontuação abaixo do mínimo');
  return resumo;
}

/** Quantas ofertas a regra de "parecidos" tirou da fila (contagem acumulada; quem chama zera a cada rodada). */
export interface Descartes {
  /** Parecidas com algo já postado nas últimas PARECIDOS_HORAS horas. */
  parecidosComPostados: number;
  /** Perderam para outro anúncio do mesmo tipo na fila (o do melhor vendedor fica). */
  perdeuParaMelhorVendedor: number;
}

export type ResultadoDoPost =
  | { postou: true; oferta: OfertaAvaliada; canais: string[]; avisos: string[] }
  | { postou: false; motivo: 'fora do horário' | 'limite diário' | 'ritmo do dia' | 'fila vazia' | 'nichos no limite' | 'erro'; detalhe?: string };

/** Quanto o robô pode adiantar sobre a distribuição por igual (uma rodada). */
const FOLGA_DO_RITMO_MIN = 30;

/**
 * Quantas vagas do limite diário já foram liberadas a esta hora: elas abrem por igual de HORA_INICIO a HORA_FIM. Assim, rodadas a mais
 * (disparo na mão, duas seguidas) não gastam de manhã as vagas da noite. Rodada que atrasou é compensada nas seguintes.
 */
export function vagasLiberadas(config: Config, agora: Date): number {
  const { horaInicio, horaFim, maxPostsPorDia } = config.ritmo;
  const total = Math.max(1, (horaFim - horaInicio) * 60);
  const passou = (horaDe(agora) - horaInicio) * 60 + agora.getUTCMinutes();
  return Math.min(maxPostsPorDia, Math.ceil((maxPostsPorDia * (passou + FOLGA_DO_RITMO_MIN)) / total));
}

/**
 * Posta a melhor oferta da fila, respeitando horário e limite diário.
 * Com `somenteGeral`, não escolhe oferta que só iria para o grupo de um nicho (a cota do nicho no geral já acabou): quem chama usa isso quando
 * os posts só de nicho da rodada já bastaram, para o canal geral nunca ficar sem oferta por causa do mínimo de um nicho.
 */
export async function postarProxima(publicador: Publicador, banco: Banco, config: Config, agora: Date = new Date(), descartes?: Descartes, somenteGeral = false): Promise<ResultadoDoPost> {
  const hora = horaDe(agora);
  if (hora < config.ritmo.horaInicio || hora >= config.ritmo.horaFim) return { postou: false, motivo: 'fora do horário' };
  // O post só do grupo de um nicho não gasta o limite do dia: ele é a mais, o geral segue com as suas vagas.
  const noGeral = banco.postsNoGeralNoDia(agora);
  if (noGeral >= config.ritmo.maxPostsPorDia) return { postou: false, motivo: 'limite diário' };
  if (config.ritmo.distribuirNoDia && noGeral >= vagasLiberadas(config, agora)) return { postou: false, motivo: 'ritmo do dia' };

  banco.limparFilaAntiga(HORAS_NA_FILA, agora);
  // Com tema ligado, o que está na fila fora do tema sai (a fila renasce a cada coleta).
  if (config.filtro.tema.length) for (const o of banco.itensDaFila(2000)) if (!dentroDoTema(o.titulo, config)) banco.removerDaFila(o.loja, o.idProduto);
  // Oferta de um nicho que não tem canal próprio e que o filtro do canal geral recusa não vai a lugar nenhum:
  // sai da fila e a próxima é tentada.
  let oferta: OfertaAvaliada | undefined;
  let destinos: string[] = [];
  let geralCheio = false;
  let canal = 'geral';
  let foraDoGeral = false;
  const postsHoje = banco.postsPorCategoria(1, agora);
  const cheios = nichosNoLimite(postsHoje, config);
  // Nichos que só rendem post para o grupo deles nesta rodada (cota do geral cheia): ficam de fora quando `somenteGeral`.
  const soDoGrupo = (n: string) => { const l = limiteNoGeral(n, config); return !geralAceita(n, config) || (l > 0 && banco.postsNoGeralHoje(n, agora) >= cotaDoGeralAgora(l, config, hora)); };
  if (somenteGeral) for (const n of CATEGORIAS) if (!cheios.includes(n) && nichoTemDestinoProprio(n, config) && soDoGrupo(n)) cheios.push(n);
  // Nicho com mínimo diário (NICHO_MINIMOS, ou o padrão dos nichos com canal próprio) que está atrás da meta de agora passa na frente do ranking geral.
  const preferidos = nichosAbaixoDaMeta(postsHoje, config, hora).filter((n) => !cheios.includes(n));
  const recentesGeral = config.ritmo.parecidosHoras > 0 ? banco.titulosPostados(config.ritmo.parecidosHoras, agora) : [];
  // Nicho com janela própria (NICHO_PARECIDOS_HORAS): compara só com os posts do próprio nicho nessa janela, com as palavras comuns do nicho fora.
  const janelaDoNicho = (n: string) => config.rotas.parecidosHoras?.[n];
  const recentesPorNicho = new Map<string, string[]>();
  const recentesDe = (n: string): string[] => {
    const h = janelaDoNicho(n);
    if (h === undefined) return recentesGeral;
    if (!recentesPorNicho.has(n)) recentesPorNicho.set(n, h > 0 ? banco.titulosPostados(h, agora, n) : []);
    return recentesPorNicho.get(n)!;
  };
  const nichoDaRegra = (n: string) => (janelaDoNicho(n) !== undefined ? n : undefined);
  // Teto por loja (LOJA_TETO): a loja que já passou da fatia máxima do dia (com pelo menos 20 posts no dia) espera a outra repor a fila.
  const semLojas: string[] = [];
  const tetos = Object.entries(config.ritmo.tetoDasLojas);
  if (tetos.length) {
    const porLoja = banco.postsDoDiaPorLoja(agora);
    const total = Object.values(porLoja).reduce((a, b) => a + b, 0);
    if (total >= 20) for (const [loja, teto] of tetos) if ((porLoja[loja] ?? 0) / total >= teto / 100) semLojas.push(loja);
    // O teto só serve para dar a vez à outra loja. Se na fila só há ofertas das lojas no teto (ex.: a outra loja está fora do ar
    // e não repõe a fila), o teto não vale: senão o canal fica parado o resto do dia (aconteceu em 24/11 com o Mercado Livre bloqueado).
    if (semLojas.length && !banco.itensDaFila(2000).some((o) => !semLojas.includes(o.loja))) semLojas.length = 0;
  }
  for (let tentativa = 0; tentativa < 200; tentativa++) {
    const evitarLoja = lojaParaEvitar(banco.lojasDosUltimosPosts(20), banco.ultimaLojaPostada(), config) as Loja | undefined;
    oferta = (preferidos.length ? banco.melhorDaFila(evitarLoja, cheios, preferidos, semLojas) : undefined) ?? banco.melhorDaFila(evitarLoja, cheios, [], semLojas);
    if (!oferta) break;
    // Outro anúncio do mesmo tipo de produto já saiu há pouco (ex.: 3 chapas de policarbonato de vendedores diferentes): sai da fila.
    if (parecidoComAlgum(oferta.titulo, recentesDe(oferta.categoria), nichoDaRegra(oferta.categoria))) {
      banco.removerDaFila(oferta.loja, oferta.idProduto);
      if (descartes) descartes.parecidosComPostados++;
      oferta = undefined;
      continue;
    }
    // Vários anúncios do mesmo tipo de produto na fila: fica só o do melhor vendedor (maior nota, depois mais vendas); os outros saem.
    if (config.ritmo.parecidosHoras > 0) {
      const base = oferta;
      const nichoBase = nichoDaRegra(base.categoria);
      const grupo = banco.itensDaFila(1000).filter((o) => o.loja === base.loja && o.idProduto === base.idProduto || (nichoBase ? o.categoria === base.categoria && mesmoTipoDeProduto(o.titulo, base.titulo, nichoBase) : mesmoTipoDeProduto(o.titulo, base.titulo)));
      if (grupo.length > 1) {
        const melhor = melhorVendedor(grupo);
        for (const o of grupo) {
          if (o === melhor || (o.loja === melhor.loja && o.idProduto === melhor.idProduto)) continue;
          banco.removerDaFila(o.loja, o.idProduto);
          if (descartes) descartes.perdeuParaMelhorVendedor++;
        }
        if (melhor.idProduto !== base.idProduto || melhor.loja !== base.loja) {
          // O melhor pode ser parecido com algo já postado (a semelhança não é transitiva): confere de novo.
          oferta = parecidoComAlgum(melhor.titulo, recentesDe(melhor.categoria), nichoDaRegra(melhor.categoria)) ? undefined : melhor;
          if (!oferta && descartes) descartes.parecidosComPostados++;
          if (!oferta) banco.removerDaFila(melhor.loja, melhor.idProduto);
          if (!oferta) continue;
        }
      }
    }
    // Nicho com canal ou grupo próprio que já usou a cota de hoje no geral (GERAL_LIMITES): o resto do dia vai só para o dele.
    const limiteGeral = limiteNoGeral(oferta.categoria, config);
    geralCheio = limiteGeral > 0 && banco.postsNoGeralHoje(oferta.categoria, agora) >= cotaDoGeralAgora(limiteGeral, config, hora);
    // Aparelho de Games usa o canal de Eletrônicos; se o geral não aceita Games, ele também não entra lá por esse caminho.
    canal = nichoDoCanal(oferta, config, 'whatsapp');
    foraDoGeral = geralCheio || (canal !== oferta.categoria && !geralAceita(oferta.categoria, config));
    destinos = destinosDaOferta(nichoDoCanal(oferta, config, 'telegram'), config, geralCheio || !geralAceita(oferta.categoria, config));
    // Sem canal no Telegram, mas com grupo ou canal de WhatsApp do nicho: vai só para o WhatsApp.
    if (destinos.length || temWhatsappDoNicho(canal, config)) break;
    banco.removerDaFila(oferta.loja, oferta.idProduto);
    oferta = undefined;
  }
  if (!oferta) return { postou: false, motivo: cheios.length && banco.tamanhoDaFila() > 0 ? 'nichos no limite' : 'fila vazia' };

  // Roteamento por nicho: o canal da categoria da oferta; sem rota, o canal geral (se o filtro dele aceitar).
  const geral = config.telegram.chatId;
  const canais: string[] = [];
  const avisos: string[] = [];
  for (const destino of destinos) {
    try {
      await publicador.publicar(oferta, destino);
      canais.push(destino);
    } catch (e) {
      const permanente = e instanceof ErroTelegram && e.permanente;
      if (permanente && destino !== geral && !canais.includes(geral) && geralAceita(oferta.categoria, config)) {
        // O canal do nicho recusou (bot sem permissão, canal apagado): a oferta não se perde, vai para o canal geral.
        avisos.push(`canal ${destino} recusou (${(e as Error).message}); enviada ao canal geral`);
        // O geral já está na lista (ROTAS_TAMBEM_NO_GERAL): recebe na vez dele, sem sair duas vezes.
        if (destinos.includes(geral)) continue;
        try {
          await publicador.publicar(oferta, geral);
          canais.push(geral);
          continue;
        } catch (e2) {
          if (e2 instanceof ErroTelegram && e2.permanente) banco.removerDaFila(oferta.loja, oferta.idProduto);
          return { postou: false, motivo: 'erro', detalhe: (e2 as Error).message };
        }
      }
      // Erro definitivo (post inválido): tira da fila para não travar. Erro de rede: fica para a próxima.
      if (permanente) banco.removerDaFila(oferta.loja, oferta.idProduto);
      if (canais.length === 0) return { postou: false, motivo: 'erro', detalhe: (e as Error).message };
      avisos.push(`canal ${destino} falhou (${(e as Error).message}) depois de postar em ${canais.join(', ')}`);
    }
  }

  banco.registrarPost(oferta, agora, canais[0] ?? 'whatsapp', geralAceita(oferta.categoria, config) && !geralCheio);
  // A mesma oferta que saiu no Telegram também vira mensagem de WhatsApp (o enviador do PC é quem posta e escolhe os
  // grupos e canais pelo nicho dela).
  // O WhatsApp (chip do dono, sem API oficial) recebe só as melhores de cada rodada (WHATSAPP_POR_RODADA); o Telegram posta todas.
  // A cota do WhatsApp (WHATSAPP_POR_RODADA) é dos canais gerais. Nicho que o geral não aceita e que tem grupo próprio não concorre com ela: o ritmo dele já é controlado pelos mínimos e limites do nicho.
  const soNoGrupoDoNicho = temWhatsappDoNicho(canal, config) && (!geralAceita(oferta.categoria, config) || geralCheio);
  const cabeNoWhatsapp = soNoGrupoDoNicho || config.whatsapp.porRodada <= 0 || banco.whatsappNosUltimosMinutos(20, agora) < config.whatsapp.porRodada;
  // Com a cota do geral cheia, a mensagem só serve ao grupo do nicho; sem grupo de WhatsApp do nicho, não há para quem mandar.
  const semDestinoNoWhatsapp = geralCheio && !temWhatsappDoNicho(canal, config);
  if (config.whatsapp.ativo && cabeNoWhatsapp && !semDestinoNoWhatsapp) {
    // Com o número da oferta ligado (INSTAGRAM_CODIGO_NA_BIO), a mensagem leva o mesmo nº dos Reels e da página da bio.
    const numero = config.instagram.codigoNaBio && /^https:\/\//i.test(oferta.link) ? banco.numeroDaOferta({ titulo: oferta.titulo, link: oferta.link, imagem: oferta.imagem, loja: oferta.loja }, agora) : undefined;
    banco.guardarParaWhatsapp({ ...oferta, categoria: canal }, montarMensagemWhatsapp(oferta, rodapeDoWhatsapp(config), numero), agora, foraDoGeral);
  }
  if (config.social.ativo) banco.guardarParaSocial(oferta, agora);
  banco.removerDaFila(oferta.loja, oferta.idProduto);
  return { postou: true, oferta, canais, avisos };
}

export type ResultadoDoCupom =
  | { postou: true; cupom: Cupom }
  | { postou: false; motivo: 'desligado' | 'fora do horário' | 'limite diário' | 'sem cupom' | 'erro'; detalhe?: string };

/** Posta o próximo cupom vigente, respeitando horário e o limite de cupons por dia. */
export async function postarProximoCupom(publicador: Publicador, banco: Banco, cupons: Cupom[], config: Config, agora: Date = new Date()): Promise<ResultadoDoCupom> {
  if (!config.cupons.ativo || !publicador.publicarCupom) return { postou: false, motivo: 'desligado' };
  const hora = horaDe(agora);
  if (hora < config.ritmo.horaInicio || hora >= config.ritmo.horaFim) return { postou: false, motivo: 'fora do horário' };
  if (banco.cuponsNoDia(agora) >= config.cupons.porDia) return { postou: false, motivo: 'limite diário' };
  const cupom = escolherCupom(cupons, (chave) => banco.ultimoPostDeCupom(chave), config.cupons.repetirDias, agora);
  if (!cupom) return { postou: false, motivo: 'sem cupom' };
  try {
    await publicador.publicarCupom(cupom);
  } catch (e) {
    return { postou: false, motivo: 'erro', detalhe: (e as Error).message };
  }
  banco.registrarCupom(chaveDoCupom(cupom), agora);
  // O cupom também vai para os grupos e canais gerais do WhatsApp, com o banner da loja.
  if (config.whatsapp.ativo) banco.guardarMensagemParaWhatsapp({ chave: `cupom:${chaveDoCupom(cupom)}:${agora.getTime()}`, loja: cupom.loja, texto: montarMensagemCupomWhatsapp(cupom, agora), link: cupom.link, imagem: urlDoBannerDoCupom(cupom.loja) }, agora);
  return { postou: true, cupom };
}

/**
 * Lê as vendas da Shopee e grava por nicho: o nicho é o que o robô deu ao produto quando o postou ou, se ele não foi
 * postado (a pessoa comprou outra coisa depois do clique), o que o classificador dá pelo nome. Lê no máximo a cada
 * VENDAS_HORAS horas. Devolve quantos itens foram lidos, ou undefined se não era hora.
 */
export async function atualizarVendas(buscar: (dias: number) => Promise<ItemVendido[]>, banco: Banco, config: Config, agora: Date = new Date()): Promise<number | undefined> {
  if (!config.vendas.ativo) return undefined;
  if (banco.textoSalvo('vendas:lidas', config.vendas.horasEntreLeituras / 24, agora)) return undefined;
  const itens = await buscar(config.vendas.dias);
  for (const v of itens) {
    const categoria = banco.categoriaPostada('shopee', v.itemId) ?? categorizar(v.nome);
    banco.guardarVenda({ ...v, loja: 'shopee', categoria });
  }
  banco.salvarTexto('vendas:lidas', agora.toISOString(), agora);
  return itens.length;
}

export function montarMensagemCampanha(c: Campanha): string {
  const linhas = ['🛍️ <b>CAMPANHA SHOPEE</b>', '', `🔥 <b>${escaparHtml(c.nome)}</b>`];
  if (c.fim) {
    const fim = new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit' }).format(new Date(c.fim));
    linhas.push(`⏰ Até ${fim}`);
  }
  linhas.push('', 'Ofertas e cupons da própria Shopee, reunidos numa página só.', '', `👉 ${escaparHtml(c.link)}`, '', '<i>Preços e cupons sujeitos à disponibilidade.</i>');
  return linhas.join('\n');
}

export type ResultadoDaCampanha = { postou: true; campanha: Campanha } | { postou: false; motivo: 'desligado' | 'fora do horário' | 'limite diário' | 'sem campanha' | 'erro'; detalhe?: string };

/** Posta no canal geral uma campanha da Shopee em vigor que não saiu nos últimos CAMPANHAS_REPETIR_DIAS dias. */
export async function postarCampanha(publicador: Publicador, buscar: () => Promise<Campanha[]>, banco: Banco, config: Config, agora: Date = new Date()): Promise<ResultadoDaCampanha> {
  if (config.campanhas.porDia <= 0 || !publicador.publicarAviso) return { postou: false, motivo: 'desligado' };
  const hora = horaDe(agora);
  if (hora < config.ritmo.horaInicio || hora >= config.ritmo.horaFim) return { postou: false, motivo: 'fora do horário' };
  if (banco.campanhasNoDia(agora) >= config.campanhas.porDia) return { postou: false, motivo: 'limite diário' };
  try {
    const campanha = escolherCampanha(await buscar(), (id) => banco.ultimoPostDeCampanha(id), config.campanhas.repetirDias, agora);
    if (!campanha) return { postou: false, motivo: 'sem campanha' };
    await publicador.publicarAviso({ texto: montarMensagemCampanha(campanha), botao: '🛍️ Ver a campanha', url: campanha.link, imagem: campanha.imagem }, config.telegram.chatId);
    banco.registrarCampanha(campanha.id, agora);
    return { postou: true, campanha };
  } catch (e) {
    return { postou: false, motivo: 'erro', detalhe: (e as Error).message };
  }
}
