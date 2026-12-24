import { NICHOS } from './categoria.ts';
import { destinosAbertos, type Config } from './config.ts';
import { diaDe } from './db.ts';
import { opcoesDeGrupo } from './grupos-do-site.ts';

/**
 * Convites para os canais: algumas vezes por dia (CONVITES_POR_DIA), em horários sorteados a cada dia dentro do horário de postagem,
 * o robô manda uma chamada CURTA com um gatilho mental, para quem não curte grupo nem mostrar o número: o canal tem as mesmas ofertas
 * do grupo, sem mostrar o número e sem conversa. Cada lugar convida para os OUTROS canais, nunca para si mesmo: o canal do Telegram
 * convida para o canal do WhatsApp, o canal do WhatsApp convida para o canal do Telegram e o grupo do WhatsApp convida para os dois.
 * Cada mensagem tem a saudação da hora e um gatilho diferente (só os verdadeiros: nada de número ou estoque inventado).
 */
export interface Convite {
  /** Único por dia e por horário: o enviador de WhatsApp só manda uma vez cada um. */
  id: string;
  dia: string;
  /** Número do convite no dia (0, 1, 2...). */
  numero: number;
  /** Hora sorteada do convite (ms): o enviador descarta mensagem com mais de 3 horas, então ele não sai atrasado. */
  criadoEm: number;
  /**
   * O texto de cada lugar. Vazio quando não há para onde convidar (o outro canal não está configurado).
   * telegram: canal do Telegram, convida para o canal do WhatsApp. whatsappCanal: canal do WhatsApp, convida para o canal do Telegram.
   * whatsappGrupo: grupo do WhatsApp, convida para os dois.
   */
  textos: { telegram: string; whatsappCanal: string; whatsappGrupo: string };
  /** Só no convite do blog: o banner (endereço público) e o endereço da página da bio, para o Telegram mandar foto com botão. */
  imagem?: string;
  blogUrl?: string;
}

/** O banner da mensagem do blog: PNG do repositório (marca/blog, gerado por `npm run banner-blog`), que o Telegram e o enviador baixam do GitHub. */
export function urlDoBannerDoBlog(repositorio: string = process.env.GITHUB_REPOSITORY || 'flavianoct/achadinhos'): string {
  return `https://raw.githubusercontent.com/${repositorio}/main/marca/blog/blog-ofertas.png`;
}

/**
 * O banner que o robô refaz a cada rodada na pasta do blog (bio-ofertas.png): as ofertas de verdade das últimas 24 horas, com foto e preço.
 * `versao` muda o endereço a cada convite, para o Telegram e o WhatsApp não reaproveitarem uma imagem antiga guardada.
 */
export function urlDoBannerDaBio(config: Config, versao: number): string {
  return /^https:\/\//.test(config.blog.url) ? `${config.blog.url.replace(/\/+$/, '')}/bio-ofertas.png?v=${versao}` : '';
}

/** Onde o convite aparece. */
export type LugarDoConvite = 'telegram' | 'whatsapp-canal' | 'whatsapp-grupo';

/** Quantas horas depois da hora sorteada o convite ainda pode sair. */
export const HORAS_DE_VALIDADE_DO_CONVITE = 3;
/** Máximo de convites por dia, qualquer que seja o ajuste (mais que isso vira spam). */
export const MAXIMO_DE_CONVITES_POR_DIA = 8;

interface Variante {
  /** O emoji que abre a mensagem, depois da saudação. */
  emoji: string;
  /** A frase do gatilho mental. */
  frase: string;
  /** A vantagem do canal para quem não curte grupo nem mostrar o número. */
  vantagem: string;
  /** Chamada para agir, logo acima dos links. */
  chamada: string;
}

/**
 * Um gatilho mental por variante, todos verdadeiros: aversão à perda, curiosidade, exclusividade (o preço das artes do Instagram está
 * no canal), escassez, autoridade (o histórico de 30 dias), gratuidade, pertencimento e urgência do momento.
 * Escolhidas ao acaso, sem repetir no mesmo dia. Textos aprovados pelo dono.
 */
const VARIANTES: Variante[] = [
  { emoji: '💸', frase: 'Está deixando de economizar só porque não curte grupo?', vantagem: 'No canal são as mesmas ofertas, sem mostrar o seu número e sem conversa.', chamada: 'Entre agora, é grátis:' },
  { emoji: '👀', frase: 'Já viu qual produto mais caiu de preço hoje?', vantagem: 'Está no canal, as mesmas ofertas do grupo, sem ninguém ver o seu número.', chamada: 'Toque e confira:' },
  { emoji: '🔎', frase: 'Viu no Instagram e quer saber o preço? Ele está no canal.', vantagem: 'Mesmas ofertas do grupo, sem mostrar o seu número e sem barulho.', chamada: 'O preço está aqui:' },
  { emoji: '⏳', frase: 'Oferta boa acaba rápido, e no canal ela chega na hora.', vantagem: 'Sem grupo, sem conversa e sem mostrar o seu número.', chamada: 'Entre e fique na frente:' },
  { emoji: '✔️', frase: 'A gente confere o histórico de 30 dias antes de postar.', vantagem: 'Mesmas ofertas do grupo, sem mostrar o seu número e sem conversa.', chamada: 'Receba só o que vale:' },
  { emoji: '🎁', frase: 'De graça e sem pegadinha: você compra direto na loja.', vantagem: 'Para quem não curte grupo: as mesmas ofertas, sem mostrar o seu número.', chamada: 'É só tocar para entrar:' },
  { emoji: '🙌', frase: 'Quem gosta de economizar já está por lá.', vantagem: 'Mesmas ofertas do grupo, sem mostrar o seu número e sem conversa.', chamada: 'Junte-se a eles:' },
  { emoji: '🔥', frase: 'Ainda tem oferta boa saindo hoje.', vantagem: 'Receba na hora, sem grupo e sem mostrar o seu número.', chamada: 'Não perca as próximas:' },
  // Para quem AINDA está no grupo e pensa em sair por causa da notificação (quem já saiu não vê o convite): o canal tem as mesmas ofertas e dá para silenciar.
  { emoji: '🔕', frase: 'Notificação toda hora irrita? A gente entende.', vantagem: 'No canal as mesmas ofertas chegam sem barulho: você silencia e olha quando quiser.', chamada: 'Siga no seu ritmo:' },
  { emoji: '🛍️', frase: 'Quer economizar sem o celular apitando o dia inteiro?', vantagem: 'O canal tem as mesmas ofertas do grupo, e você abre quando der.', chamada: 'Entre no canal, é grátis:' },
  { emoji: '🤫', frase: 'Dica: silencie o grupo e siga as ofertas pelo canal.', vantagem: 'Você não perde oferta e não recebe notificação de conversa.', chamada: 'Entre no canal:' },
];

/**
 * Mensagem "o que já saiu hoje": em vez de pedir para entrar em outro canal, leva ao blog, onde estão as ofertas do dia.
 * Serve a quem chegou agora ou perdeu alguma, e vale em qualquer lugar (canal do Telegram, canal e grupo do WhatsApp).
 */
const FRASES_DO_BLOG: Array<{ emoji: string; frase: string; chamada: string }> = [
  { emoji: '🛒', frase: 'Perdeu alguma oferta hoje? Veja tudo o que já saiu no blog.', chamada: 'Acesse e veja todas:' },
  { emoji: '👀', frase: 'Quer saber quais ofertas já saíram hoje?', chamada: 'Estão todas no blog:' },
  { emoji: '🔎', frase: 'Chegou agora e não sabe o que perdeu? As principais ofertas de hoje estão no blog.', chamada: 'Confira:' },
  { emoji: '📋', frase: 'Quer ver as principais ofertas do dia de uma vez só?', chamada: 'Acesse o blog:' },
  { emoji: '⏪', frase: 'Passou batido? No blog você vê o que já saiu hoje, sem rolar a conversa.', chamada: 'Veja aqui:' },
  { emoji: '🔥', frase: 'Entrou depois e quer ver o que já saiu? Todas as ofertas de hoje ficam no blog.', chamada: 'Abra e confira:' },
];

/**
 * A mesma mensagem, mas levando à página do link da bio (bio.html): lá estão TODAS as ofertas das últimas 24 horas, em páginas, com busca.
 * É a que vai ao WhatsApp (canal e grupo), a pedido do dono; o Telegram continua levando ao blog.
 */
const FRASES_DA_BIO: Array<{ emoji: string; frase: string; chamada: string }> = [
  { emoji: '🛒', frase: 'Perdeu alguma oferta hoje? Veja tudo o que saiu nas últimas 24 horas.', chamada: 'Acesse e veja todas:' },
  { emoji: '👀', frase: 'Quer saber quais ofertas já saíram hoje?', chamada: 'Estão todas aqui:' },
  { emoji: '🔎', frase: 'Chegou agora e não sabe o que perdeu? Todas as ofertas de hoje estão numa página só, com busca.', chamada: 'Confira:' },
  { emoji: '📋', frase: 'Quer ver todas as ofertas do dia de uma vez só?', chamada: 'Acesse aqui:' },
  { emoji: '⏪', frase: 'Passou batido? Veja tudo o que já saiu hoje, sem rolar a conversa.', chamada: 'Veja aqui:' },
  { emoji: '🔥', frase: 'Entrou depois e quer ver o que já saiu? Todas as ofertas das últimas 24 horas estão aqui.', chamada: 'Abra e confira:' },
];

/** Endereço da página do link da bio (bio.html), dentro do blog. Vazio quando o blog não tem endereço público (https). */
export function linkDaBio(config: Config): string {
  return /^https:\/\//.test(config.blog.url) ? `${config.blog.url.replace(/\/+$/, '')}/bio.html` : '';
}

/**
 * O texto "veja o que já saiu hoje". `destino` 'blog' leva à página inicial do blog; 'bio' leva à bio.html (todas as ofertas das últimas
 * 24 horas). Vazio quando o blog não tem endereço público (https).
 */
export function textoDoBlog(config: Config, variante: number, hora: number, destino: 'blog' | 'bio' = 'blog'): string {
  const link = destino === 'bio' ? linkDaBio(config) : config.blog.url;
  if (!/^https:\/\//.test(link)) return '';
  const frases = destino === 'bio' ? FRASES_DA_BIO : FRASES_DO_BLOG;
  const v = frases[((variante % frases.length) + frases.length) % frases.length]!;
  return [`${saudacaoDaHora(hora)}! ${v.emoji} ${v.frase}`, '', `👇 ${v.chamada}`, `🌐 ${link}`].join('\n');
}

/**
 * O "Perdeu alguma oferta hoje?" pedido na hora (botão "Run workflow" com convite_agora): só no WhatsApp, levando à página da bio.
 * O id leva a hora do pedido, então o enviador manda uma vez só. Vazio quando o blog não tem endereço público.
 */
export function conviteDaBioAgora(config: Config, criadoEm: number): Convite | undefined {
  const hora = Number(new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', hour: '2-digit', hourCycle: 'h23' }).format(new Date(criadoEm)));
  const texto = textoDoBlog(config, Math.floor(criadoEm / 60_000), hora, 'bio');
  if (!texto) return undefined;
  const dia = diaDe(new Date(criadoEm));
  return { id: `convite:agora:${criadoEm}`, dia, numero: -1, criadoEm, textos: { telegram: '', whatsappCanal: texto, whatsappGrupo: texto }, imagem: urlDoBannerDaBio(config, criadoEm), blogUrl: linkDaBio(config) };
}

/** Bom dia, boa tarde ou boa noite, pela hora de Brasília. */
export function saudacaoDaHora(hora: number): string {
  if (hora < 12) return 'Bom dia';
  if (hora < 18) return 'Boa tarde';
  return 'Boa noite';
}

/** Gerador pseudoaleatório pequeno e determinístico (mulberry32): o mesmo dia sorteia sempre os mesmos horários. */
export function sorteio(semente: string): () => number {
  let h = 1779033703;
  for (let i = 0; i < semente.length; i++) h = Math.imul(h ^ semente.charCodeAt(i), 3432918353), (h = (h << 13) | (h >>> 19));
  let a = h >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Os canais que o convite divulga (só os configurados). O grupo nunca entra: o convite é para quem não curte grupo.
 * Sem `lugar`, os dois. Com `lugar`, só os OUTROS: o Telegram não convida para o Telegram e o canal do WhatsApp não convida para si mesmo.
 */
export function linksDosCanais(config: Config, lugar?: LugarDoConvite): Array<{ emoji: string; rotulo: string; link: string }> {
  const canalWhatsapp = config.blog.whatsappLink || destinosAbertos(config).find((d) => /whatsapp\.com\/channel\//i.test(d)) || '';
  return [
    { emoji: '📢', rotulo: 'Canal do WhatsApp', link: canalWhatsapp, lugar: 'whatsapp-canal' },
    { emoji: '✈️', rotulo: 'Canal do Telegram', link: config.blog.telegramLink, lugar: 'telegram' },
  ]
    .filter((l) => /^https:\/\//.test(l.link))
    .filter((l) => lugar === undefined || lugar === 'whatsapp-grupo' || l.lugar !== lugar)
    .map(({ emoji, rotulo, link }) => ({ emoji, rotulo, link }));
}

/**
 * O convite curto: uma frase e um link só, para a página onde a pessoa escolhe o grupo ou canal de cada assunto (grupos.html).
 * A lista com todos os grupos dentro da mensagem ficava longa demais e crescia a cada nicho novo.
 */
const FRASES_DOS_GRUPOS: Array<{ emoji: string; frase: string }> = [
  { emoji: '🎯', frase: 'Quer receber só as ofertas do que você gosta?' },
  { emoji: '👀', frase: 'Já escolheu de quais assuntos quer receber ofertas?' },
  { emoji: '🔕', frase: 'Muita oferta que não é para você? Fique só com o seu assunto.' },
  { emoji: '🤫', frase: 'Não curte grupo? Também tem canal, sem mostrar o seu número.' },
  { emoji: '🎁', frase: 'Tem lugar de graça para cada tipo de oferta.' },
  { emoji: '🐶', frase: 'De ração a celular: onde você quer economizar?' },
  { emoji: '⏳', frase: 'Oferta boa acaba rápido. Receba na hora as do seu assunto.' },
  { emoji: '🛒', frase: 'Escolha o que quer comprar mais barato.' },
  { emoji: '📲', frase: 'Grupo, canal ou Telegram: onde você prefere receber?' },
  { emoji: '✔️', frase: 'Menos mensagem, mais oferta do que interessa a você.' },
  { emoji: '🙌', frase: 'Conhece alguém que ama promoção? Mande esta página.' },
];

/** Endereço da página de escolha dos grupos. Vazio sem blog público ou sem nenhum grupo ou canal aberto. */
export function linkDosGrupos(config: Config): string {
  return /^https:\/\//.test(config.blog.url) && opcoesDeGrupo(config).length ? `${config.blog.url.replace(/\/+$/, '')}/grupos.html` : '';
}

/** O texto de um convite: saudação e gatilho, a vantagem, a chamada e os canais para onde convidar. Vazio quando não há canal para divulgar. */
export function textoDoConvite(config: Config, variante: number, hora: number, lugar?: LugarDoConvite): string {
  const pagina = linkDosGrupos(config);
  if (pagina) {
    const f = FRASES_DOS_GRUPOS[((variante % FRASES_DOS_GRUPOS.length) + FRASES_DOS_GRUPOS.length) % FRASES_DOS_GRUPOS.length]!;
    return [`${saudacaoDaHora(hora)}! ${f.emoji} ${f.frase}`, '', '👇 Escolha o seu aqui:', pagina].join('\n');
  }
  const links = linksDosCanais(config, lugar);
  if (links.length === 0) return '';
  const v = VARIANTES[((variante % VARIANTES.length) + VARIANTES.length) % VARIANTES.length]!;
  const nichos = linhasDosNichos(config, variante);
  // No canal do Telegram e no canal do WhatsApp, o grupo entra como opção para quem gosta de grupo (no próprio grupo, não).
  const grupo = lugar === 'telegram' || lugar === 'whatsapp-canal' ? linkDoGrupo(config) : '';
  const opcaoDoGrupo = grupo ? ['', `👥 Prefere grupo? Também tem o grupo do WhatsApp, com as mesmas ofertas: ${grupo}`] : [];
  return [`${saudacaoDaHora(hora)}! ${v.emoji} ${v.frase}`, v.vantagem, '', `👇 ${v.chamada}`, ...links.map((l) => `${l.emoji} ${l.rotulo}: ${l.link}`), ...opcaoDoGrupo, ...(nichos.length ? ['', ...nichos] : [])].join('\n');
}

/** O link do grupo geral do WhatsApp (o primeiro chat.whatsapp.com de WHATSAPP_DESTINOS ou BLOG_WHATSAPP). Vazio sem grupo. */
export function linkDoGrupo(config: Config): string {
  return [...destinosAbertos(config), config.blog.whatsappLink].find((d) => /^https:\/\/chat\.whatsapp\.com\//i.test(d ?? '')) ?? '';
}

/** Frases do convite aos grupos de nicho (o grupo só tem ofertas do nicho). Escolhidas pela variante do convite. */
const FRASES_DO_NICHO = [
  (nome: string) => `Só quer promoção de ${nome}? Tem um grupo só disso, sem o resto:`,
  (nome: string) => `Aqui as ofertas são de todos os assuntos. Se você quer só ${nome}, entra no grupo de ${nome}:`,
  (nome: string) => `Quer receber só as promoções de ${nome}? Entra no grupo de ${nome}:`,
  (nome: string) => `Prefere ver só ${nome}? O grupo de ${nome} tem só promoção de ${nome}:`,
];

/**
 * Os grupos de nicho para onde o convite pode levar (WHATSAPP_ROTAS, só os links de grupo ou canal do WhatsApp). Cada um recebe o seu
 * nome e uma frase. Quem já está no grupo de nicho não recebe convite: ele só é enviado ao canal e aos grupos gerais.
 */
export function linhasDosNichos(config: Config, variante: number): string[] {
  const vistos = new Set<string>();
  const linhas: string[] = [];
  for (const r of config.whatsapp.rotas) {
    const link = String(r.link ?? '');
    if (!/^https:\/\//.test(link) || vistos.has(link) || config.whatsapp.cheios?.includes(link)) continue;
    vistos.add(link);
    const info = NICHOS[r.nicho];
    if (!info) continue;
    const nome = info.nome.toLowerCase();
    const frase = FRASES_DO_NICHO[((variante % FRASES_DO_NICHO.length) + FRASES_DO_NICHO.length) % FRASES_DO_NICHO.length]!;
    linhas.push(frase(nome), `${info.emoji} Grupo de ${info.nome}: ${link}`);
  }
  return linhas;
}

/** No misto: o convite nº `numero` (de `total` no dia) é dos que chamam para os canais? Os `canal` ficam espalhados, nunca no 1º. */
export function ehConviteDeCanal(numero: number, total: number, canal: number): boolean {
  const c = Math.min(canal, Math.max(0, total - 1));
  return Array.from({ length: c }, (_, k) => Math.floor(((k + 1) * total) / (c + 1))).includes(numero);
}

/** Quantos minutos depois da hora cheia o convite de horário fixo pode cair (sorteado por dia, para não ter cara de robô). */
export const MINUTOS_DE_FOLGA_DA_HORA_FIXA = 40;

/**
 * A agenda do dia: hora (ms) e tipo de cada convite, em ordem. Com CONVITES_BIO_HORAS, a agenda é FIXA: um convite da página da bio em cada
 * hora da lista e um convite aos canais em cada hora de CONVITES_CANAL_HORAS (no tipo canal, todos chamam para os canais), cada um num
 * minuto sorteado entre a hora cheia e MINUTOS_DE_FOLGA_DA_HORA_FIXA. Sem a lista, o jeito antigo: CONVITES_POR_DIA em faixas iguais.
 */
export function agendaDosConvites(config: Config, dia: string): Array<{ criadoEm: number; tipo: 'blog' | 'canal' }> {
  const meiaNoite = Date.parse(`${dia}T00:00:00-03:00`);
  const { horasBio, horasCanal, tipo } = config.convite;
  if (horasBio.length && tipo !== 'canal') {
    const aleatorio = sorteio(`convite-fixo:${dia}`);
    const canal = tipo === 'misto' ? horasCanal.filter((h) => !horasBio.includes(h)) : [];
    return [...horasBio.map((h) => ({ h, tipo: 'blog' as const })), ...canal.map((h) => ({ h, tipo: 'canal' as const }))]
      .sort((a, b) => a.h - b.h)
      .slice(0, MAXIMO_DE_CONVITES_POR_DIA)
      .map(({ h, tipo }) => ({ criadoEm: meiaNoite + (h * 60 + Math.floor(aleatorio() * MINUTOS_DE_FOLGA_DA_HORA_FIXA)) * 60_000, tipo }));
  }
  const horarios = horariosDosConvites(config, dia);
  return horarios.map((criadoEm, numero) => ({
    criadoEm,
    tipo: tipo === 'misto' ? (ehConviteDeCanal(numero, horarios.length, config.convite.canalPorDia) ? 'canal' : 'blog') : tipo === 'blog' ? 'blog' : 'canal',
  }));
}

/** Os horários sorteados do dia (ms), um em cada faixa igual do horário de postagem, com pelo menos 1 hora de folga nas pontas. */
export function horariosDosConvites(config: Config, dia: string): number[] {
  const n = Math.min(MAXIMO_DE_CONVITES_POR_DIA, Math.max(0, config.convite.porDia));
  if (n === 0) return [];
  const inicio = Math.min(config.ritmo.horaFim - 2, config.ritmo.horaInicio + 1) * 60;
  const fim = Math.max(inicio + 60, (config.ritmo.horaFim - 1) * 60);
  const faixa = (fim - inicio) / n;
  const aleatorio = sorteio(`convite:${dia}`);
  const meiaNoite = Date.parse(`${dia}T00:00:00-03:00`);
  return Array.from({ length: n }, (_, i) => meiaNoite + Math.round(inicio + faixa * i + aleatorio() * faixa) * 60_000);
}

/** Os convites de hoje que já estão na hora (e ainda dentro da validade). Cada um com uma variante diferente. */
export function convitesDeHoje(config: Config, agora: Date): Convite[] {
  if (!config.convite.ativo) return [];
  const dia = diaDe(agora);
  const agenda = agendaDosConvites(config, dia);
  // Embaralha as variantes do dia para as de hoje não repetirem entre si.
  const aleatorio = sorteio(`variantes:${dia}`);
  const ordem = VARIANTES.map((_, i) => i);
  for (let i = ordem.length - 1; i > 0; i--) {
    const j = Math.floor(aleatorio() * (i + 1));
    [ordem[i], ordem[j]] = [ordem[j]!, ordem[i]!];
  }
  const lista: Convite[] = [];
  agenda.forEach(({ criadoEm, tipo }, numero) => {
    if (agora.getTime() < criadoEm || agora.getTime() >= criadoEm + HORAS_DE_VALIDADE_DO_CONVITE * 3_600_000) return;
    const hora = Number(new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', hour: '2-digit', hourCycle: 'h23' }).format(new Date(criadoEm)));
    const variante = ordem[numero % ordem.length]!;
    // No Telegram e no WhatsApp a mensagem leva à página do link da bio (todas as ofertas das últimas 24 horas, em páginas).
    // misto: CONVITES_CANAL_POR_DIA dos convites chamam para os outros canais, espalhados no dia; os outros levam à página da bio.
    const doBlog = tipo === 'blog' ? textoDoBlog(config, variante, hora, 'bio') : '';
    const textos = doBlog
      ? { telegram: doBlog, whatsappCanal: doBlog, whatsappGrupo: doBlog }
      : {
          telegram: textoDoConvite(config, variante, hora, 'telegram'),
          whatsappCanal: textoDoConvite(config, variante, hora, 'whatsapp-canal'),
          whatsappGrupo: textoDoConvite(config, variante, hora, 'whatsapp-grupo'),
        };
    if (!textos.telegram && !textos.whatsappCanal) return;
    lista.push({ id: `convite:${dia}:${numero}`, dia, numero, criadoEm, textos, ...(doBlog ? { imagem: urlDoBannerDaBio(config, criadoEm), blogUrl: linkDaBio(config) } : {}) });
  });
  return lista;
}
