import { normalizar } from './categoria.ts';
import type { Banco } from './db.ts';
import { analisarPreco, type AnaliseDoPreco, type DiaDePreco } from './dados.ts';
import { TIPOS_DE_GUIA, type TipoDeGuia } from './guias.ts';
import { formatarPreco } from './mensagem.ts';
import { tituloParaArte } from './social.ts';
import type { Oferta } from './types.ts';

/**
 * Páginas fixas de preço ("Air Fryer Mondial AF-30: preço hoje e histórico"): o endereço nunca muda e os números vêm do histórico que
 * o robô registra todo dia. É o conteúdo que só este site tem, e responde ao que a pessoa pesquisa antes de comprar.
 * Entra todo produto bem avaliado com histórico, com ou sem marca: quem pesquisa pela palavra-chave também acha. Marca e modelo só vêm antes.
 */
export interface PaginaDePreco {
  arquivo: string;
  tipo: TipoDeGuia;
  nome: string;
  oferta: Oferta;
  /** Quando o preço (ou a página) mudou pela última vez. */
  atualizadoEm: number;
  serie: DiaDePreco[];
  /** O resumo até o último dia visto. Sem ele (preço de variação trocada, por exemplo) a página não vai para a busca. */
  analise?: AnaliseDoPreco;
  /** O último dia em que o robô viu o produto. */
  vistoEm: string;
}

/** Dias de preço registrados para um produto ganhar página. */
export const DIAS_PARA_TER_PAGINA = 15;
/** Produto sem preço novo há mais que isso sai da busca (a página continua no ar para quem tem o link). */
export const DIAS_SEM_VER = 21;

const MARCAS = new Set(
  ('mondial philco britania electrolux arno oster walita philips cadence multilaser intelbras positivo samsung motorola xiaomi redmi realme lg aoc tcl semp toshiba hisense tronos ' +
    'jbl sony edifier qcy baseus haylou amazfit anker ugreen lenovo dell acer asus logitech redragon havit fortrek kingston sandisk hyperx razer warrior tgt nintendo playstation xbox 8bitdo gamesir dualshock dualsense ' +
    'bosch makita dewalt wap vonder tramontina nakasaki stanley karcher schulz ventisol britânia lorenzetti fischer consul brastemp midea elgin gaabor ' +
    'growth titanium dux integralmedica probiotica soldiers nutrata olympikus mizuno asics nike adidas puma fila vans kenner ' +
    'loreal wella truss cicatricure principia creamy cerave nivea eudora natura boticario taiff gama babyliss premier itatiaia hq huawei fmaxx inova ftw lizze havaianas vizzano moleca hp gigabyte whiskas friskies pedigree royal furminator tapo tp-link ezviz roku creality bambu elegoo anycubic flashforge').split(' ').map(normalizar),
);
/** Palavras de modelo: letra e número juntos ("AF-30", "32S5155"), menos as medidas ("220v", "30w", "5l"). */
const MODELO = /^(?=.*\d)(?=.*[a-z])[a-z0-9/-]{3,}$/;
const MEDIDA = /^\d+([.,]\d+)?(v|w|l|kg|g|ml|mm|cm|m|mah|hz|gb|tb|p|k|x|fps|dpi|em\d+|in\d+|un|pol|btus?|rpm|leds?|em\d+)$|^ip\d+$|^usb|^\d+-/;

/** A palavra (sem acento, em minúsculas) é uma marca conhecida? */
export function ehMarca(palavra: string): boolean {
  return MARCAS.has(palavra);
}

/** Quanto o título identifica o produto: 0 = genérico (sem marca), 1 = tem marca, 2 = tem marca e modelo. */
export function identidadeDoTitulo(titulo: string): 0 | 1 | 2 {
  const palavras = normalizar(titulo).split(/[\s,()|]+/);
  // "Fone para iPhone", "compatível com Xiaomi": a marca é do aparelho, não do produto.
  if (/\b(para|compativel|tipo|estilo|similar)\b/.test(normalizar(titulo))) return 0;
  if (!palavras.some((p) => MARCAS.has(p))) return 0;
  return palavras.some((p) => MODELO.test(p) && !MEDIDA.test(p)) ? 2 : 1;
}

export function nomeDaPagina(titulo: string): string {
  // O corte pode parar no meio da frase ("... Bluetooth 5.3 Sem"): tira a palavrinha solta do fim.
  return tituloParaArte(titulo, 50, 1).join(' ').replace(/[\s.,…–-]+$/u, '').replace(/(\s+(de|do|da|dos|das|com|sem|e|ou|para|por|em|a|o|à|ao|no|na))+$/iu, '');
}

export function arquivoDaPagina(nome: string, idProduto: string): string {
  const slug = normalizar(nome).replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60).replace(/-+$/, '');
  const id = idProduto.toLowerCase().replace(/[^a-z0-9]/g, '').slice(-6);
  return `preco-${slug}-${id}.html`;
}

const diasEntre = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000);
/** A página pode aparecer no Google: tem análise e preço recente. */
export function vaiParaABusca(p: PaginaDePreco, hoje: string): boolean {
  return Boolean(p.analise) && diasEntre(p.vistoEm, hoje) <= DIAS_SEM_VER;
}

/** Duas ordens das mesmas palavras são o mesmo nome. */
const chaveDoNome = (nome: string) => normalizar(nome).split(/[^a-z0-9]+/).filter((p) => p.length > 1).sort().join(' ');
/** Imitação que usa o nome do original no título ("Airpods" de R$ 20): não ganha página. */
const USA_NOME_DO_ORIGINAL = /\b(air ?pods?|apple watch|replica|1 ?linha|primeira linha)\b/;

function resumir(serie: DiaDePreco[]): AnaliseDoPreco | undefined {
  const fim = serie[serie.length - 1];
  return fim ? analisarPreco(serie, { preco: fim.preco }, fim.dia) : undefined;
}

/**
 * Completa a lista até `limite` com os melhores candidatos (marca e modelo, mais dias de preço, mais vendas), renova os dados das que já
 * existem e devolve todas. Quem ganhou página fica: endereço que some é o que mais prejudica nas buscas. Só sai quem não tem mais histórico.
 */
export function atualizarPaginasDePreco(banco: Banco, limite: number, agora: Date): PaginaDePreco[] {
  if (limite <= 0) return [];
  const historico = (o: Oferta) => banco.historicoDiario(o.loja, o.idProduto, 90, agora);
  const salvas = banco.paginasDePreco();
  const donos = new Set(salvas.map((s) => `${s.loja}:${s.idProduto}`));
  const vistos = new Map<string, { oferta: Oferta; tipo: TipoDeGuia }>();
  for (const tipo of TIPOS_DE_GUIA) for (const { oferta } of banco.produtosDoGuia(tipo.slug, 30, 200, agora)) {
    const chave = `${oferta.loja}:${oferta.idProduto}`;
    if (!vistos.has(chave)) vistos.set(chave, { oferta, tipo });
  }

  if (salvas.length < limite) {
    const candidatos = [...vistos.entries()]
      .filter(([chave, { oferta: o }]) => !donos.has(chave) && /^https:\/\//i.test(o.link) && /^https:\/\//i.test(o.imagem ?? '') && (o.nota ?? 0) >= 4.5 && (o.vendas ?? 0) >= 100)
      .map(([, c]) => ({ ...c, identidade: identidadeDoTitulo(nomeDaPagina(c.oferta.titulo)) }))
      .filter((c) => !USA_NOME_DO_ORIGINAL.test(normalizar(c.oferta.titulo)))
      .map((c) => ({ ...c, serie: historico(c.oferta) }))
      .filter((c) => c.serie.length >= DIAS_PARA_TER_PAGINA && resumir(c.serie))
      .sort((a, b) => b.identidade - a.identidade || b.serie.length - a.serie.length || (b.oferta.vendas ?? 0) - (a.oferta.vendas ?? 0));
    const nomes = new Set(salvas.map((s) => chaveDoNome(nomeDaPagina((JSON.parse(s.dados) as Oferta).titulo))));
    let vagas = limite - salvas.length;
    for (const c of candidatos) {
      if (vagas === 0) break;
      const nome = nomeDaPagina(c.oferta.titulo);
      // Dois anúncios com o mesmo nome dariam duas páginas iguais disputando a mesma busca.
      if (nomes.has(chaveDoNome(nome))) continue;
      nomes.add(chaveDoNome(nome));
      banco.salvarPaginaDePreco({ arquivo: arquivoDaPagina(nome, c.oferta.idProduto), tipo: c.tipo.slug, loja: c.oferta.loja, idProduto: c.oferta.idProduto, dados: JSON.stringify(c.oferta), atualizadoEm: agora.getTime() });
      vagas--;
    }
  }

  const paginas: PaginaDePreco[] = [];
  for (const s of banco.paginasDePreco()) {
    const tipo = TIPOS_DE_GUIA.find((t) => t.slug === s.tipo);
    const antiga = JSON.parse(s.dados) as Oferta;
    const oferta = vistos.get(`${s.loja}:${s.idProduto}`)?.oferta ?? antiga;
    const serie = historico(oferta);
    const fim = serie[serie.length - 1];
    if (!tipo || !fim) continue;
    // O nome da página é o do dia em que ela nasceu, para o título não ficar trocando.
    const nova: Oferta = { ...oferta, titulo: antiga.titulo, preco: fim.preco };
    const mudou = Math.abs(nova.preco - antiga.preco) >= 0.01;
    const atualizadoEm = mudou ? agora.getTime() : s.atualizadoEm;
    if (mudou || nova.link !== antiga.link || nova.imagem !== antiga.imagem || nova.vendas !== antiga.vendas || nova.nota !== antiga.nota)
      banco.salvarPaginaDePreco({ arquivo: s.arquivo, tipo: s.tipo, loja: s.loja, idProduto: s.idProduto, dados: JSON.stringify(nova), atualizadoEm });
    paginas.push({ arquivo: s.arquivo, tipo, nome: nomeDaPagina(antiga.titulo), oferta: nova, atualizadoEm, serie, analise: resumir(serie), vistoEm: fim.dia });
  }
  return paginas.sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
}

const pct = (n: number) => `${Math.round(Math.abs(n) * 100)}%`;
const diaBr = (d: string) => d.split('-').reverse().join('/');

export interface RespostaDePreco {
  tom: 'bom' | 'neutro' | 'ruim';
  curta: string;
  texto: string;
}

/** "Está barato?": a resposta direta, só com números registrados e sempre com o período. */
export function respostaDoPreco(p: PaginaDePreco, hoje: string): RespostaDePreco | undefined {
  const a = p.analise;
  if (!a) return undefined;
  const quando = p.vistoEm === hoje ? 'Hoje' : `Em ${diaBr(p.vistoEm)}, última vez que vimos o produto,`;
  const verbo = p.vistoEm === hoje ? 'está' : 'estava';
  const base = `nos ${a.dias} dias de preço que registramos desde ${diaBr(a.desde)}`;
  if (a.variacao <= -0.05) {
    const noMenor = a.atual <= a.menor * 1.02;
    return { tom: 'bom', curta: noMenor ? 'Sim, no menor preço registrado' : 'Sim, abaixo do normal', texto: `${quando} ${verbo} ${pct(a.variacao)} abaixo do preço normal (${formatarPreco(a.normal)}) ${base}.${noMenor ? ' É o menor valor do período ou muito perto dele.' : ` Já esteve mais barato: ${formatarPreco(a.menor)}.`}` };
  }
  if (a.variacao >= 0.05) return { tom: 'ruim', curta: 'Não, acima do normal', texto: `${quando} ${verbo} ${pct(a.variacao)} acima do preço normal (${formatarPreco(a.normal)}) ${base}. Se não tiver pressa, vale esperar.` };
  return { tom: 'neutro', curta: 'É o preço de sempre', texto: `${quando} ${verbo} praticamente no preço normal (${formatarPreco(a.normal)}) ${base}. ${a.maior <= a.menor * 1.05 ? 'O valor quase não muda, então esperar tende a fazer pouca diferença.' : `Nesse período ele foi de ${formatarPreco(a.menor)} a ${formatarPreco(a.maior)}.`}` };
}

/** Perguntas que as pessoas fazem na busca, respondidas com o histórico do próprio produto. */
export function perguntasDoPreco(p: PaginaDePreco, hoje: string, loja: string): Array<{ pergunta: string; resposta: string }> {
  const a = p.analise;
  const r = respostaDoPreco(p, hoje);
  if (!a || !r) return [];
  const menorDia = [...p.serie].reverse().find((d) => d.preco <= a.menor * 1.001)?.dia ?? p.vistoEm;
  return [
    { pergunta: `Quanto custa: ${p.nome}?`, resposta: `${formatarPreco(a.atual)} na ${loja}, no preço visto em ${diaBr(p.vistoEm)}. O valor pode mudar a qualquer momento e variar conforme a cor, a voltagem ou o frete.` },
    { pergunta: 'O preço está bom agora?', resposta: `${r.curta}. ${r.texto}` },
    { pergunta: 'Qual foi o menor preço registrado?', resposta: `${formatarPreco(a.menor)}, visto pela última vez em ${diaBr(menorDia)}. O maior no mesmo período foi ${formatarPreco(a.maior)}.` },
  ];
}
