// Menu do robô no Telegram, respondido NA HORA pela VPS (o robô no GitHub só lê o Telegram a cada rodada, de 30 em 30 minutos).
//
// Divisão de trabalho (para nunca haver duas respostas à mesma coisa):
//  - VPS (este arquivo): responde na hora o que só navega (menu, lista de temas, status, ajuda, "criar tema") e, quando você pede uma
//    MUDANÇA (ligar/desligar/criar/apagar tema), responde "⏳ Recebi" na hora.
//  - Robô (src/comandos.ts): aplica as mudanças na próxima rodada e confirma no mesmo chat. Com TELEGRAM_MENU_NA_VPS=1 no ajustes.env,
//    o robô deixa a navegação para a VPS.
// A VPS só LÊ o Telegram sem confirmar as mensagens (getUpdates sem offset): quem confirma, e por isso quem aplica, é o robô.
// Segurança: só o chat privado do dono (config.json → telegram.chat) é obedecido. Qualquer erro é engolido: o enviador do WhatsApp
// nunca é afetado.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { convitesEnviadosHoje } from './logica.mjs';

const botao = (text, data) => ({ text, callback_data: data });
const VOLTAR = botao('⬅️ Menu', 'menu');
const EMOJI = { vestidos: '👗', tecnologia: '📱', cozinha: '🍳', games: '🎮' };
const TEMAS_PADRAO = [
  { chave: 'vestidos', nome: 'Dia dos vestidos, blusinhas e calças femininas' },
  { chave: 'tecnologia', nome: 'Dia da tecnologia' },
  { chave: 'cozinha', nome: 'Dia da casa e cozinha' },
  { chave: 'games', nome: 'Dia dos games' },
];

/** Os comandos do menu azul do Telegram. */
export const COMANDOS_DO_MENU = [
  { command: 'menu', description: 'Abrir o menu com botões' },
  { command: 'temas', description: 'Ver os temas' },
  { command: 'status', description: 'Como o robô está' },
  { command: 'corrigir', description: 'Atualizar e reiniciar o enviador do WhatsApp' },
  { command: 'testar', description: 'Testar o envio aos grupos de um nicho (ex.: /testar impressao3d)' },
  { command: 'codigo', description: 'Gerar código para reconectar o WhatsApp' },
  { command: 'ajuda', description: 'Lista de comandos' },
];

export function menuPrincipal() {
  return {
    texto: '🤖 Robô Mata Preço\nO que você quer fazer?',
    teclado: [[botao('📅 Tema do dia', 'temas'), botao('📊 Status', 'status')], [botao('🛑 Desligar tema', 'desligar'), botao('✍️ Criar tema', 'criar')], [botao('🔌 WhatsApp', 'whatsapp'), botao('❓ Ajuda', 'ajuda')]],
  };
}

const AJUDA = ['Comandos do robô:', '/menu — abre o menu com botões', '/temas — lista os temas', '/tema vestidos — liga o tema HOJE', '/tema vestidos sexta — liga TODA sexta', '/tema desligar — desliga o tema', '/novotema calcas calça, jeans, legging — cria um tema', '/apagartema calcas — apaga um tema criado', '/status — como o robô está', '/whatsapp — estado do WhatsApp', '/corrigir — atualiza e reinicia o enviador (pede confirmação)', '/testar impressao3d — manda uma frase de teste aos grupos e canais do nicho e diz se o WhatsApp aceitou', '/codigo — gera um código para reconectar o WhatsApp (pede confirmação)', '', 'O menu responde na hora; mudanças de tema valem na rodada seguinte do robô (até 30 min).'].join('\n');

/** O estado que o robô publica no site (comandos.json): temas disponíveis e o tema de hoje. Sem ele, vale a lista de fábrica. */
export function estadoOuPadrao(estado) {
  const temas = Array.isArray(estado?.temas) && estado.temas.length ? estado.temas.filter((t) => t && typeof t.chave === 'string') : TEMAS_PADRAO;
  return { temas, temaAtivo: typeof estado?.temaAtivo === 'string' ? estado.temaAtivo : undefined, atualizadoEm: estado?.atualizadoEm };
}

const minutosAtras = (iso) => {
  const t = Date.parse(iso ?? '');
  return Number.isFinite(t) ? Math.max(0, Math.round((Date.now() - t) / 60_000)) : undefined;
};

/** Último envio a um destino desde que o enviador ligou: a hora, ou a hora e o erro. */
function ultimoDoDestino(zap, jid, hora) {
  const u = jid ? zap.ultimoPorDestino?.[jid] : undefined;
  if (!jid) return '';
  if (!u) return '\n   ainda sem envio desde que o enviador ligou';
  return u.erro ? `\n   último envio às ${hora(u.em)} FALHOU: ${u.erro}` : `\n   último envio às ${hora(u.em)}`;
}

/** O estado do WhatsApp em texto: conectado (com a hora da última mensagem) ou desconectado (com o código de conexão, se houver). */
export function textoDoWhatsapp(zap) {
  if (!zap) return '🔌 WhatsApp: estado indisponível agora.';
  const hora = (t) => new Date(t).toLocaleTimeString('pt-BR', { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit' });
  const ultima = zap.ultimoEnvioEm ? `Última mensagem enviada às ${hora(zap.ultimoEnvioEm)}.` : 'Ainda sem mensagem enviada desde que o enviador ligou.';
  const convites = convitesEnviadosHoje(zap.enviados, Date.now());
  const linhaConvites = `\n📣 Convites enviados hoje no WhatsApp: ${convites.length}${convites.length ? ` (${convites.map((c) => hora(c.em)).join(', ')})` : ''}.`;
  // Cada grupo e canal: ✅ pronto, ⚠️ com problema (o motivo vem junto). Mostra por que um grupo não está recebendo.
  const linhasDestinos = (zap.destinos ?? []).length
    ? `\n\nDestinos:\n${zap.destinos.map((d) => `${d.problema ? '⚠️' : '✅'} ${d.nome}${d.nichos ? ` (${d.nichos.join(', ')})` : ''}${d.problema ? `: ${d.problema}` : ''}${ultimoDoDestino(zap, d.jid, hora)}`).join('\n')}`
    : '';
  if (zap.aberto) return `✅ WhatsApp conectado.\n${ultima}${linhaConvites}${linhasDestinos}`;
  const codigo = zap.codigo && Date.now() - zap.codigoEm < 5 * 60_000 ? `\n\nDigite este código no celular do robô:\nWhatsApp → Aparelhos conectados → Conectar um aparelho → Conectar com número de telefone\n👉 ${zap.codigo}` : '\n\nO código de conexão chega aqui sozinho. Se já passou, toque em 🔄 Atualizar.';
  return `❌ WhatsApp desconectado.\n${ultima}${linhaConvites}${codigo}`;
}

/** Resposta de quem só navega (nada é mudado). Devolve undefined se o dado não é de navegação. */
export function respostaDeNavegacao(dado, estadoBruto, zap) {
  const estado = estadoOuPadrao(estadoBruto);
  const [acao = '', a = ''] = String(dado).split(':');
  if (acao === 'menu') return menuPrincipal();
  if (acao === 'ajuda') return { texto: AJUDA, teclado: [[VOLTAR]] };
  if (acao === 'whatsapp') return { texto: textoDoWhatsapp(zap), teclado: [[botao('🔄 Atualizar', 'whatsapp'), botao('🔧 Corrigir', 'corrigir')], [botao('🔗 Gerar código de conexão', 'codigo')], [VOLTAR]] };
  // Código de conexão: o WhatsApp do robô precisa estar DESCONECTADO (se estiver conectado, o enviador recusa e avisa).
  if (acao === 'codigo') return { texto: '🔗 Gerar código de conexão\n\nUse só se o WhatsApp do robô estiver desconectado (🔌 WhatsApp mostra ❌). Vou guardar a sessão atual, reiniciar e mandar aqui um código de 8 letras (cerca de 1 minuto). No celular do robô: WhatsApp → Aparelhos conectados → Conectar um aparelho → Conectar com número de telefone, e digite o código.\n\nConfirma?', teclado: [[botao('✅ Sim, gerar o código', 'codigo:sim')], [VOLTAR]] };
  // Pede confirmação antes: reiniciar derruba o WhatsApp por cerca de 1 minuto.
  if (acao === 'corrigir') return { texto: '🔧 Corrigir o WhatsApp\n\nVou buscar a versão mais nova do enviador no GitHub e reiniciar (leva cerca de 1 minuto; o WhatsApp fica fora do ar nesse tempo). Quando voltar, aviso aqui.\n\nConfirma?', teclado: [[botao('✅ Sim, corrigir agora', 'corrigir:sim')], [VOLTAR]] };
  if (acao === 'criar') {
    return { texto: '✍️ Para criar um tema, escreva no chat:\n\n/novotema NOME palavra1, palavra2, palavra3\n\nExemplo:\n/novotema calcas calça, jeans, legging\n\nDepois ele aparece aqui em "Tema do dia".', teclado: [[VOLTAR]] };
  }
  if (acao === 'status') {
    const idade = minutosAtras(estado.atualizadoEm);
    return { texto: [`Tema de hoje: ${estado.temaAtivo ?? 'nenhum'}`, idade === undefined ? 'Estado do robô: ainda sem leitura.' : `Estado lido do robô (há ${idade} min).`].join('\n'), teclado: [[VOLTAR]] };
  }
  if (acao === 'temas') {
    return { texto: '📅 Qual tema?', teclado: [...estado.temas.map((t) => [botao(`${EMOJI[t.chave] ?? '🏷️'} ${t.chave}`, `t:${t.chave}`)]), [VOLTAR]] };
  }
  if (acao === 't' && a) {
    const nome = estado.temas.find((t) => t.chave === a)?.nome ?? a;
    return { texto: `${nome}\nQuando?`, teclado: [[botao('Só hoje', `h:${a}`), botao('Toda sexta', `d:${a}:sexta`)], [botao('Todo sábado', `d:${a}:sabado`), botao('Todo domingo', `d:${a}:domingo`)], [botao('⬅️ Temas', 'temas')]] };
  }
  return undefined;
}

/** O toque que confirma a correção do enviador (atualizar e reiniciar a VPS). */
export const ehToqueQueCorrige = (dado) => String(dado) === 'corrigir:sim';
/** O toque que confirma gerar um código novo de conexão. */
export const ehToqueQueGeraCodigo = (dado) => String(dado) === 'codigo:sim';

/** Toque que MUDA algo (o robô aplica na próxima rodada): a VPS só confirma o recebimento. */
export function ehToqueQueMuda(dado) {
  const acao = String(dado).split(':')[0];
  return acao === 'h' || acao === 'd' || acao === 'desligar' || acao === 'cp';
}

export function respostaDeRecebido(dado) {
  const [acao, a = '', b = ''] = String(dado).split(':');
  // Cupom achado pelo garimpo (Postar/Ignorar): a VPS só confirma na hora; o robô grava a decisão (e posta, se aprovada) na próxima rodada.
  if (acao === 'cp') {
    return { texto: a === 'ok' ? '⏳ Recebi: POSTAR este cupom.\nO robô registra na próxima rodada (até 30 min), posta no canal e no WhatsApp e confirma aqui.' : '⏳ Recebi: IGNORAR este cupom.\nO robô registra na próxima rodada e não posta.', teclado: [] };
  }
  const o = acao === 'desligar' ? 'desligar o tema' : acao === 'h' ? `ligar o tema ${a} hoje` : `ligar o tema ${a} toda ${b}`;
  return { texto: `⏳ Recebi: ${o}.\nO robô aplica na próxima rodada (até 30 min) e confirma aqui.`, teclado: [[VOLTAR]] };
}

/** Comando de texto: navegação (responde na hora), mudança (confirma o recebimento) ou outro (deixa para o robô). */
export function respostaDeTexto(texto, estadoBruto, zap) {
  const comando = String(texto).trim().split(/\s+/)[0].replace(/@\S+$/, '').toLowerCase();
  if (comando === '/menu' || comando === '/start') return { tipo: 'navega', ...menuPrincipal() };
  if (comando === '/ajuda') return { tipo: 'navega', texto: AJUDA, teclado: [[VOLTAR]] };
  if (comando === '/status') return { tipo: 'navega', ...respostaDeNavegacao('status', estadoBruto) };
  if (comando === '/whatsapp') return { tipo: 'navega', ...respostaDeNavegacao('whatsapp', estadoBruto, zap) };
  if (comando === '/codigo') return { tipo: 'navega', ...respostaDeNavegacao('codigo', estadoBruto, zap) };
  if (comando === '/corrigir') return { tipo: 'navega', ...respostaDeNavegacao('corrigir', estadoBruto, zap) };
  if (comando === '/temas') {
    const estado = estadoOuPadrao(estadoBruto);
    return { tipo: 'navega', texto: ['Temas:', ...estado.temas.map((t) => `• ${t.chave} — ${t.nome}`), '', 'Ligar: /tema NOME   ou   /tema NOME sexta', 'Criar: /novotema NOME palavra1, palavra2, palavra3'].join('\n'), teclado: [[VOLTAR]] };
  }
  if (comando === '/tema' || comando === '/novotema' || comando === '/apagartema') {
    return { tipo: 'muda', texto: '⏳ Recebi o comando.\nO robô aplica na próxima rodada (até 30 min) e confirma aqui.', teclado: [[VOLTAR]] };
  }
  return undefined;
}

/**
 * Liga o menu: de poucos em poucos segundos, lê o Telegram (sem confirmar) e responde o que é do dono. `vistosPath` guarda o último
 * update já respondido (para não responder duas vezes, mesmo depois de reiniciar). Nunca lança erro.
 */
export function iniciar({ token, chat, urlDoSite, estadoDoWhatsapp, corrigir, testar, gerarCodigo, vistosPath, log, fetchFn = fetch, intervaloMs = 4000 }) {
  if (!token || !/^-?\d{5,}$/.test(String(chat))) return () => undefined;
  const dono = String(chat);
  const base = `https://api.telegram.org/bot${token}`;
  let ultimo = 0;
  try {
    if (existsSync(vistosPath)) ultimo = Number(JSON.parse(readFileSync(vistosPath, 'utf8')).ultimo) || 0;
  } catch {
    ultimo = 0;
  }
  const chamar = (metodo, corpo) => fetchFn(`${base}/${metodo}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(corpo), signal: AbortSignal.timeout(15_000) }).catch(() => undefined);
  let estado;
  let estadoEm = 0;
  const lerEstado = async () => {
    if (Date.now() - estadoEm < 60_000) return estado;
    estadoEm = Date.now();
    try {
      const r = await fetchFn(`${String(urlDoSite).replace(/\/+$/, '')}/comandos.json?t=${Date.now()}`, { signal: AbortSignal.timeout(10_000) });
      if (r.ok) estado = await r.json();
    } catch {
      // sem o arquivo, vale a lista de fábrica
    }
    return estado;
  };
  let ocupado = false;
  let ultimoErroEm = 0;
  const rodada = async () => {
    if (ocupado) return;
    ocupado = true;
    try {
      const r = await fetchFn(`${base}/getUpdates?timeout=0&limit=50&allowed_updates=${encodeURIComponent('["message","callback_query"]')}`, { signal: AbortSignal.timeout(15_000) });
      const dados = await r.json().catch(() => ({}));
      for (const u of (dados.ok ? dados.result ?? [] : []).sort((a, b) => a.update_id - b.update_id)) {
        if (u.update_id <= ultimo) continue;
        ultimo = u.update_id;
        writeFileSync(vistosPath, JSON.stringify({ ultimo }));
        const cb = u.callback_query;
        if (cb) {
          const doDono = cb.message?.chat?.type === 'private' && String(cb.message.chat.id) === dono && String(cb.from?.id) === dono;
          if (!doDono || !cb.data) continue;
          await chamar('answerCallbackQuery', { callback_query_id: cb.id });
          if (ehToqueQueCorrige(cb.data) || ehToqueQueGeraCodigo(cb.data)) {
            const acao = ehToqueQueCorrige(cb.data) ? corrigir : gerarCodigo;
            // Só o dono chega aqui. A resposta vai antes de reiniciar; "corrigir" devolve o texto e agenda o reinício.
            let texto = '🔧 Corrigindo… (isto só funciona na VPS)';
            try {
              texto = (await acao?.()) ?? texto;
            } catch (e) {
              texto = '❌ Não consegui corrigir: ' + String(e?.message ?? e).slice(0, 120);
            }
            await chamar('sendMessage', { chat_id: dono, text: texto, reply_markup: { inline_keyboard: [[VOLTAR]] } });
            continue;
          }
          const res = ehToqueQueMuda(cb.data) ? respostaDeRecebido(cb.data) : respostaDeNavegacao(cb.data, await lerEstado(), estadoDoWhatsapp?.());
          if (!res) continue;
          const editou = await chamar('editMessageText', { chat_id: dono, message_id: cb.message.message_id, text: res.texto, reply_markup: { inline_keyboard: res.teclado } });
          const ok = editou ? (await editou.json().catch(() => ({}))).ok : false;
          if (!ok) await chamar('sendMessage', { chat_id: dono, text: res.texto, reply_markup: { inline_keyboard: res.teclado } });
          continue;
        }
        const m = u.message;
        if (!m?.text || m.chat?.type !== 'private' || String(m.chat.id) !== dono || !m.text.startsWith('/')) continue;
        const pedidoDeTeste = /^\/testar(?:@\w+)?(?:\s+(\S+))?/i.exec(m.text.trim());
        if (pedidoDeTeste) {
          const nicho = (pedidoDeTeste[1] ?? '').toLowerCase();
          let texto = 'Use assim: /testar impressao3d (ou /testar pet). Manda uma frase de teste aos grupos e canais do nicho.';
          if (nicho) {
            try {
              texto = (await testar?.(nicho)) ?? '🧪 O teste só funciona na VPS.';
            } catch (e) {
              texto = '❌ O teste falhou: ' + String(e?.message ?? e).slice(0, 120);
            }
          }
          await chamar('sendMessage', { chat_id: dono, text: texto, reply_markup: { inline_keyboard: [[VOLTAR]] } });
          continue;
        }
        const res = respostaDeTexto(m.text, await lerEstado(), estadoDoWhatsapp?.());
        if (res) await chamar('sendMessage', { chat_id: dono, text: res.texto, reply_markup: { inline_keyboard: res.teclado } });
      }
    } catch (e) {
      if (Date.now() - ultimoErroEm > 10 * 60_000) {
        ultimoErroEm = Date.now();
        log?.(`Menu do Telegram: erro passageiro (${String(e?.message ?? e).slice(0, 80)}). Sigo tentando.`);
      }
    } finally {
      ocupado = false;
    }
  };
  chamar('setMyCommands', { commands: COMANDOS_DO_MENU });
  const timer = setInterval(rodada, intervaloMs);
  timer.unref?.();
  log?.('Menu do Telegram ligado: responde na hora (só ao seu chat).');
  return () => clearInterval(timer);
}
