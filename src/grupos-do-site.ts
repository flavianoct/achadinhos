import { NICHOS } from './categoria.ts';
import type { Config } from './config.ts';
import { destinosAbertos } from './config.ts';

/**
 * "Escolha o seu grupo": cada assunto que tem grupo ou canal aberto vira um cartão no site. Sai tudo do ajustes.env (o que a página
 * Configurar salva): nicho novo com grupo aparece sozinho, grupo cheio dá lugar ao próximo e grupo pausado some.
 */
export interface OpcaoDeGrupo {
  nicho: string;
  nome: string;
  emoji: string;
  frase: string;
  links: Array<{ tipo: 'grupo' | 'canal' | 'telegram'; rotulo: string; link: string }>;
}

const FRASES: Record<string, string> = {
  geral: 'De tudo um pouco: os melhores achados de todos os assuntos.',
  tech: 'Celular, fone, caixa de som, TV, relógio, informática e videogame.',
  games: 'Jogos, consoles, controles e periféricos.',
  moda: 'Roupa, calçado, bolsa e acessórios.',
  casa: 'Cozinha, organização, decoração e eletrodomésticos.',
  esporte: 'Treino, bike, camping e vida ao ar livre.',
  beleza: 'Cabelo, pele, maquiagem e perfume.',
  bebe: 'Enxoval, brinquedos e tudo para as crianças.',
  pet: 'Ração, cama, brinquedo e cuidados para cães e gatos.',
  ferramentas: 'Ferramentas, reparos e itens para a oficina.',
  impressao3d: 'Filamento, resina, impressoras e peças.',
};

const ROTULOS = { grupo: 'Entrar no grupo', canal: 'Seguir o canal', telegram: 'Canal no Telegram' } as const;

/** O primeiro grupo e o primeiro canal da lista (os outros são reserva, para quando o primeiro encher). */
function linksDe(whatsapp: string[], telegram: string): OpcaoDeGrupo['links'] {
  const links: OpcaoDeGrupo['links'] = [];
  const grupo = whatsapp.find((l) => /^https:\/\/chat\.whatsapp\.com\//i.test(l));
  const canal = whatsapp.find((l) => /^https:\/\/whatsapp\.com\/channel\//i.test(l));
  if (grupo) links.push({ tipo: 'grupo', rotulo: ROTULOS.grupo, link: grupo });
  if (canal) links.push({ tipo: 'canal', rotulo: ROTULOS.canal, link: canal });
  if (/^https:\/\/t\.me\//.test(telegram)) links.push({ tipo: 'telegram', rotulo: ROTULOS.telegram, link: telegram });
  return links;
}

/** O geral primeiro, depois os nichos na ordem do ajustes.env. Assunto sem nenhum grupo ou canal aberto não aparece. */
export function opcoesDeGrupo(config: Config): OpcaoDeGrupo[] {
  const abertas = config.whatsapp.rotas.filter((r) => !config.whatsapp.cheios?.includes(r.link));
  const nichos = [...new Set([...config.whatsapp.rotas.map((r) => r.nicho), ...Object.keys(config.rotas.porCategoria)])].filter((n) => n !== 'geral' && NICHOS[n]);
  const doTelegram = (nicho: string) => {
    const canal = config.rotas.porCategoria[nicho] ?? '';
    return canal.startsWith('@') ? `https://t.me/${canal.slice(1)}` : '';
  };
  return [
    { nicho: 'geral', nome: 'Todas as ofertas', emoji: '🔥', frase: FRASES.geral!, links: linksDe([...destinosAbertos(config), config.blog.whatsappLink], config.blog.telegramLink) },
    ...nichos.map((n) => ({
      nicho: n,
      nome: NICHOS[n]!.nome,
      emoji: NICHOS[n]!.emoji,
      frase: FRASES[n] ?? `Só ofertas de ${NICHOS[n]!.nome}, sem o resto.`,
      links: linksDe(abertas.filter((r) => r.nicho === n).map((r) => r.link), doTelegram(n)),
    })),
  ].filter((o) => o.links.length > 0);
}
