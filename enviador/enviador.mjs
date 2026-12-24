// Enviador de WhatsApp do robô de achadinhos.
// Lê https://SEU-SITE/whatsapp.json (a fila que o robô publica) e posta nos seus grupos e canal.
// Uso: node enviador.mjs            (fica rodando e enviando)
//      node enviador.mjs listar     (mostra seus grupos e os códigos deles)
import { execFile } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import makeWASocket, { Browsers, DisconnectReason, downloadMediaMessage, fetchLatestBaileysVersion, useMultiFileAuthState } from '@whiskeysockets/baileys';
import pino from 'pino';
import qrcode from 'qrcode-terminal';
import { itemDaMensagem, podarItens, PublicadorGitHub, temFoto, textoDaMensagem } from './espelho.mjs';
import { avisoDeGrupoEnchendo, comLimiteDeTempo, convitesEnviadosHoje, destinoAceita, ehConvite, enderecoDoWhatsappNaBranch, escolherMaisRecente, enderecosDaFoto, esperaAleatoria, podarEstado, podeEnviarAgora, ritmoDoEnvio, selecionarPendentes, textoParaDestino, tipoDeDestino } from './logica.mjs';

const aqui = dirname(fileURLToPath(import.meta.url));
const CAMINHO_CONFIG = join(aqui, 'config.json');
// O login do WhatsApp fica na sua pasta de usuário, fora do projeto: assim ele nunca vai parar no GitHub por engano.
const PASTA_DE_DADOS = join(homedir(), '.achadinhos-enviador');
mkdirSync(PASTA_DE_DADOS, { recursive: true });
const CAMINHO_ESTADO = join(PASTA_DE_DADOS, 'estado.json');
const PASTA_LOGIN = join(PASTA_DE_DADOS, 'login-whatsapp');
const pausa = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (m) => console.log(`[${new Date().toLocaleTimeString('pt-BR', { timeZone: 'America/Sao_Paulo' })}] ${m}`);

/** Roda um comando e devolve a saída (sem shell: os argumentos vão separados). */
function executar(cmd, args, cwd) {
  return new Promise((resolve, reject) => {
    execFile(cmd, args, { cwd, timeout: 180_000 }, (erro, saida, falha) => (erro ? reject(new Error((falha || erro.message).trim())) : resolve(String(saida).trim())));
  });
}

/**
 * Atualização automática (só na VPS, quando roda como serviço do systemd): busca a main no GitHub e, se houver versão
 * nova, avança a pasta (só avanço simples, nunca apaga mudanças locais), reinstala as dependências se o package.json
 * mudou e encerra; o systemd religa em 30 segundos já com o código novo. Desliga com "atualizarSozinho": false.
 */
async function procurarAtualizacao() {
  const raiz = join(aqui, '..');
  if (!process.env.INVOCATION_ID || !existsSync(join(raiz, '.git'))) return;
  try {
    await executar('git', ['fetch', '--depth=1', 'origin', 'main'], raiz);
    const atual = await executar('git', ['rev-parse', 'HEAD'], raiz);
    const nova = await executar('git', ['rev-parse', 'FETCH_HEAD'], raiz);
    if (atual === nova) return;
    const pacoteMudou = (await executar('git', ['diff', '--name-only', atual, nova], raiz)).split('\n').includes('enviador/package.json');
    // O clone da VPS é raso (--depth=1): não dá para "avançar" com merge. reset --keep troca para a versão nova e recusa
    // (sem mexer em nada) se algum arquivo mudado no GitHub também tiver mudança local.
    await executar('git', ['reset', '--keep', 'FETCH_HEAD'], raiz);
    if (pacoteMudou) await executar('npm', ['install', '--omit=dev', '--no-audit', '--no-fund'], aqui);
    log(`Atualizado para a versão ${nova.slice(0, 7)} do GitHub. Reiniciando para usar o código novo…`);
    process.exit(0);
  } catch (e) {
    log(`Não consegui atualizar sozinho (${e.message.split('\n')[0]}). Sigo com a versão atual; tento de novo mais tarde.`);
  }
}

/**
 * "Corrigir" pelo Telegram (menu da VPS, só o dono): busca a main no GitHub, avança a pasta, reinstala as dependências se o package.json
 * mudou e agenda o reinício (o systemd religa em 30 s). Devolve o texto que o menu manda ao dono antes de reiniciar.
 */
async function corrigirAgora() {
  const raiz = join(aqui, '..');
  if (!process.env.INVOCATION_ID || !existsSync(join(raiz, '.git'))) return 'Isto só funciona na VPS (serviço do systemd).';
  let versao = '';
  let detalhe = '';
  try {
    await executar('git', ['fetch', '--depth=1', 'origin', 'main'], raiz);
    const atual = await executar('git', ['rev-parse', 'HEAD'], raiz);
    const nova = await executar('git', ['rev-parse', 'FETCH_HEAD'], raiz);
    versao = nova.slice(0, 7);
    if (atual !== nova) {
      const pacoteMudou = (await executar('git', ['diff', '--name-only', atual, nova], raiz)).split('\n').includes('enviador/package.json');
      await executar('git', ['reset', '--keep', 'FETCH_HEAD'], raiz);
      if (pacoteMudou) await executar('npm', ['install', '--omit=dev', '--no-audit', '--no-fund'], aqui);
      detalhe = 'Atualizei para a versão ' + versao + ' do GitHub.';
    } else {
      detalhe = 'Já estava na versão mais nova (' + versao + ').';
    }
  } catch (err) {
    detalhe = 'Não consegui atualizar (' + String(err.message).split('\n')[0].slice(0, 100) + '); reinicio mesmo assim.';
  }
  try {
    writeFileSync(join(PASTA_DE_DADOS, 'corrigido.json'), JSON.stringify({ em: Date.now(), versao }));
  } catch {
    // sem o marcador, só não vem o aviso de "voltei"
  }
  log('Correção pedida pelo Telegram: ' + detalhe + ' Reiniciando…');
  setTimeout(() => process.exit(0), 5000);
  return '🔧 ' + detalhe + '\nEstou reiniciando agora (cerca de 1 minuto). Quando o WhatsApp conectar, aviso aqui.';
}

/**
 * "Gerar código de conexão" pelo Telegram (só o dono): guarda a sessão atual numa pasta de reserva e reinicia. Sem sessão, o enviador
 * pede o código de 8 letras ao WhatsApp e manda no Telegram (conexão por número). Recusa se o WhatsApp já está conectado.
 */
async function gerarCodigoAgora(config) {
  if (!process.env.INVOCATION_ID) return 'Isto só funciona na VPS (serviço do systemd).';
  if (sockAtual.aberto) return 'O WhatsApp já está conectado ✅. Não precisa de código. (Se o envio estiver travado, use 🔧 Corrigir.)';
  if (!String(config.numero ?? '').replace(/\D/g, '')) return 'Falta o "numero" do robô no config.json da VPS: sem ele não dá para gerar o código.';
  try {
    if (existsSync(PASTA_LOGIN)) renameSync(PASTA_LOGIN, PASTA_LOGIN + '.reserva-' + Date.now());
  } catch (err) {
    return '❌ Não consegui guardar a sessão atual (' + String(err.message).slice(0, 80) + '). Nada foi mudado.';
  }
  log('Código de conexão pedido pelo Telegram: sessão guardada, reiniciando…');
  setTimeout(() => process.exit(0), 5000);
  return '🔗 Guardei a sessão antiga e estou reiniciando (cerca de 1 minuto). O código de 8 letras chega aqui; digite no celular do robô: WhatsApp → Aparelhos conectados → Conectar um aparelho → Conectar com número de telefone.';
}

function lerConfig() {
  if (!existsSync(CAMINHO_CONFIG)) {
    writeFileSync(
      CAMINHO_CONFIG,
      JSON.stringify(
        {
          urlDoSite: 'https://matapreco.com.br',
          repositorio: 'flavianoct/achadinhos',
          destinos: [],
          maximoPorHora: 6,
          esperaMinSeg: 90,
          esperaMaxSeg: 240,
          idadeMaximaMin: 180,
          horaInicio: 8,
          horaFim: 22,
        },
        null,
        2,
      ),
    );
    log('Criei o arquivo config.json. Rode "listar" para ver seus grupos e preencha "destinos".');
  }
  return JSON.parse(readFileSync(CAMINHO_CONFIG, 'utf8'));
}

function lerEstado() {
  try {
    return { enviados: {}, envios: [], ...JSON.parse(readFileSync(CAMINHO_ESTADO, 'utf8')) };
  } catch {
    return { enviados: {}, envios: [] };
  }
}
const salvarEstado = (e) => writeFileSync(CAMINHO_ESTADO, JSON.stringify(e, null, 2));

/** Manda um aviso no seu Telegram privado (config.json → "telegram": { "token": "...", "chat": "..." }). Sem isso, só vai para o log. */
async function avisarNoTelegram(config, texto) {
  const t = config?.telegram;
  if (!t?.token || !t?.chat) return;
  try {
    await fetch(`https://api.telegram.org/bot${t.token}/sendMessage`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ chat_id: t.chat, text: texto }),
      signal: AbortSignal.timeout(20_000),
    });
  } catch (e) {
    log(`Não consegui avisar no Telegram (${e.message}).`);
  }
}

/** Código de pareamento no formato que o WhatsApp mostra (ABCD-1234). */
const formatarCodigo = (c) => String(c).replace(/[^A-Z0-9]/gi, '').toUpperCase().replace(/^(.{4})(.{4})$/, '$1-$2');

/**
 * Conecta ao WhatsApp e se mantém conectado.
 * - Com "numero" no config.json (o número do robô, com 55 e DDD: "5511999998888"), a conexão é por CÓDIGO: o enviador pede um código de
 *   8 letras ao WhatsApp, escreve no log e manda no seu Telegram (se "telegram" estiver no config.json). Você digita o código no celular do
 *   robô: Aparelhos conectados → Conectar um aparelho → Conectar com número de telefone. Sem número, vale o QR code no terminal, como antes.
 * - Se o WhatsApp desconectar o aparelho (atualização do app, aparelho removido), a sessão morta é apagada sozinha e um código novo é
 *   pedido: não precisa entrar na VPS, apagar pasta nem reiniciar o serviço.
 */
async function conectar(config = {}) {
  const { version } = await fetchLatestBaileysVersion();
  const numero = String(config.numero ?? '').replace(/\D/g, '');
  let ultimoCodigoEm = 0;
  // Falhas seguidas ao conectar: se o WhatsApp recusa a conexão por muito tempo (ex.: erro 405, biblioteca desatualizada), avisa no Telegram
  // (uma vez a cada 6 h) e espera cada vez mais entre as tentativas, para não martelar o WhatsApp (isso pode levar ao banimento do número).
  let falhasSeguidas = 0;
  let falhaDesde = 0;
  let avisoDeFalhaEm = 0;
  return new Promise((resolve) => {
    let pronto = false;
    const abrir = async () => {
      mkdirSync(PASTA_LOGIN, { recursive: true });
      const { state, saveCreds } = await useMultiFileAuthState(PASTA_LOGIN);
      // A conexão por código só é aceita com um navegador (Chrome); "Desktop" faz o WhatsApp recusar o código. O QR aceita os dois.
      // qrTimeout maior: o código precisa de tempo para ser digitado no celular antes de este socket expirar.
      let codigoPedido = false;
      const sock = makeWASocket({ version, auth: state, logger: pino({ level: process.env.LOG_NIVEL || 'silent' }), browser: numero ? Browsers.macOS('Chrome') : Browsers.macOS('Desktop'), markOnlineOnConnect: false, generateHighQualityLinkPreview: false, syncFullHistory: false, ...(numero ? { qrTimeout: 180_000 } : {}) });
      sock.ev.on('creds.update', saveCreds);
      sock.ev.on('messages.upsert', (u) => {
        try {
          ganchoDoEspelho?.(sock, u);
        } catch (e) {
          log(`Espelho: erro ao ler mensagem (${e.message}).`);
        }
      });
      sock.ev.on('connection.update', async ({ connection, lastDisconnect, qr }) => {
        if (qr) {
          if (numero && !state.creds.registered) {
            // Um código por conexão: ele só vale para este socket. Se o socket expirar, a reconexão pede outro.
            if (codigoPedido) return;
            codigoPedido = true;
            ultimoCodigoEm = Date.now();
            try {
              const codigo = formatarCodigo(await sock.requestPairingCode(numero));
              const aviso = `WhatsApp do robô desconectado. Para conectar de novo, no celular do robô: WhatsApp → Aparelhos conectados → Conectar um aparelho → Conectar com número de telefone, e digite o código ${codigo}`;
              log(aviso);
              estadoZap.codigo = codigo;
              estadoZap.codigoEm = Date.now();
              await avisarNoTelegram(config, aviso);
            } catch (e) {
              log(`Não consegui pedir o código de conexão (${e.message}). Vai o QR code:`);
              qrcode.generate(qr, { small: true });
            }
          } else {
            log('Escaneie este QR no WhatsApp do número dedicado: Configurações → Aparelhos conectados → Conectar um aparelho.');
            qrcode.generate(qr, { small: true });
          }
        }
        if (connection === 'open') {
          log('WhatsApp conectado.');
          estadoZap.codigo = undefined;
          if (ultimoCodigoEm) await avisarNoTelegram(config, 'WhatsApp do robô conectado de novo. ✅');
          ultimoCodigoEm = 0;
          if (avisoDeFalhaEm) await avisarNoTelegram(config, 'WhatsApp do robô voltou a conectar. ✅');
          // Depois de uma correção pedida pelo Telegram: avisa que o enviador voltou.
          try {
            const marcador = join(PASTA_DE_DADOS, 'corrigido.json');
            if (existsSync(marcador)) {
              const c = JSON.parse(readFileSync(marcador, 'utf8'));
              rmSync(marcador, { force: true });
              if (Date.now() - Number(c.em) < 15 * 60_000) await avisarNoTelegram(config, '✅ Enviador reiniciado' + (c.versao ? ' (versão ' + c.versao + ')' : '') + ' e WhatsApp conectado.');
            }
          } catch {
            // o aviso é só um extra
          }
          falhasSeguidas = 0;
          falhaDesde = 0;
          avisoDeFalhaEm = 0;
          sockAtual.sock = sock;
          sockAtual.aberto = true;
          if (!pronto) {
            pronto = true;
            resolve(sock);
          }
        }
        if (connection === 'close') {
          if (sockAtual.sock === sock) sockAtual.aberto = false;
          const codigo = lastDisconnect?.error?.output?.statusCode;
          if (codigo === DisconnectReason.loggedOut) {
            // Sessão morta: apaga e começa uma nova (o pedido de código ou o QR aparece na sequência).
            log('O WhatsApp desconectou este aparelho. Apagando a sessão antiga e pedindo uma conexão nova…');
            rmSync(PASTA_LOGIN, { recursive: true, force: true });
            setTimeout(abrir, 3000);
          } else {
            falhasSeguidas++;
            if (!falhaDesde) falhaDesde = Date.now();
            // Até 10 falhas seguidas: 5 s. Depois a espera dobra a cada 10 falhas, até 5 minutos.
            const espera = falhasSeguidas <= 10 ? 5 : Math.min(300, 5 * 2 ** Math.floor(falhasSeguidas / 10));
            log(`Conexão caiu (código ${codigo ?? '?'}). Reconectando em ${espera} s…`);
            if (falhasSeguidas >= 10 && Date.now() - avisoDeFalhaEm > 6 * 3_600_000) {
              avisoDeFalhaEm = Date.now();
              const minutos = Math.round((Date.now() - falhaDesde) / 60_000);
              await avisarNoTelegram(config, `⚠️ O WhatsApp do robô não conecta há ${minutos} min (erro ${codigo ?? '?'}, ${falhasSeguidas} tentativas). As ofertas não estão indo para o WhatsApp. Se for erro 405, a biblioteca do WhatsApp (baileys) precisa de atualização.`);
            }
            setTimeout(abrir, espera * 1000);
          }
        }
      });
      sockAtual.sock = sock;
    };
    abrir();
  });
}
/** Função do espelho que recebe as mensagens novas (definida em rodar, só com "espelho" ligado no config.json). */
let ganchoDoEspelho = null;

/** O que o menu do Telegram mostra do WhatsApp: se há código de conexão esperando e quando saiu a última mensagem. */
const estadoZap = { codigo: undefined, codigoEm: 0, ultimoEnvioEm: 0, enviados: {}, destinos: [], ultimoPorDestino: {} };

/** O socket que está valendo agora. Muda a cada reconexão, por isso o envio sempre lê daqui (e não guarda o primeiro). */
const sockAtual = { sock: null, aberto: false };

/** Derruba a conexão atual de propósito: o evento "close" dispara e a reconexão automática abre uma nova. */
function reiniciarConexao(motivo) {
  log(`Reiniciando a conexão com o WhatsApp (${motivo}).`);
  sockAtual.aberto = false;
  try {
    sockAtual.sock?.end?.(new Error(motivo));
  } catch {
    // se já estava morta, a reconexão já está em andamento
  }
}

/** Erros que indicam queda da conexão (a mensagem não foi o problema): não vale descartá-la. */
const ehQuedaDeConexao = (e) => /connection (closed|lost|failure)|timed out|socket|stream errored|not open/i.test(String(e?.message ?? e));

async function listar() {
  const sock = await conectar(lerConfig());
  const grupos = await sock.groupFetchAllParticipating();
  log('Seus grupos (copie o "código" do que quiser usar para config.json → destinos):');
  for (const g of Object.values(grupos)) console.log(`  ${g.subject}\n    código: ${g.id}`);
  if (!Object.keys(grupos).length) console.log('  (nenhum grupo encontrado)');
  console.log('\nCanal: cole o link do seu canal (https://whatsapp.com/channel/...) em "destinos" que eu descubro o código sozinho.');
  process.exit(0);
}

/**
 * Resolve os destinos em códigos (JID), guardando os nichos de cada um: { jid, nichos }. Links de canal viram o código do canal.
 * Destino sem nichos é geral (recebe o que o filtro do geral aceita).
 */
async function resolverDestinos(sock, config, situacao = []) {
  const prontos = [];
  for (const d of config.destinos ?? []) {
    const nichos = typeof d === 'string' ? undefined : d.nichos;
    // "semFoto" (WHATSAPP_SEM_FOTO no robô): o grupo recebe só o texto com a prévia do link, para as fotos não irem para a galeria dos membros.
    const semFoto = typeof d === 'object' && d?.semFoto === true;
    // Situação de cada destino, para o /whatsapp do Telegram e para o aviso ao dono quando um grupo não serve.
    const anotar = (nome, jid, problema) => situacao.push({ nome, jid, nichos, problema });
    const add = (jid) => {
      const ja = prontos.find((p) => p.jid === jid);
      // O mesmo grupo listado como geral e como de nicho fica geral (recebe mais, não menos).
      if (!ja) prontos.push(semFoto ? { jid, nichos, semFoto } : { jid, nichos });
      else if (!nichos || !ja.nichos) ja.nichos = undefined;
      else ja.nichos = [...new Set([...ja.nichos, ...nichos])];
    };
    const t = tipoDeDestino(typeof d === 'string' ? d : d.jid ?? d.link);
    if (t.tipo === 'grupo' || t.tipo === 'canal') add(t.jid);
    else if (t.tipo === 'canal-por-link') {
      try {
        const meta = await sock.newsletterMetadata('invite', t.codigo);
        add(meta.id);
        // A consulta pelo link não traz o papel da conta; pelo código do canal ela traz.
        let completo = meta;
        try {
          completo = await sock.newsletterMetadata('jid', meta.id);
        } catch {
          // fica com o que a consulta pelo link trouxe
        }
        const papel = completo.viewer_metadata?.role ?? meta.viewer_metadata?.role ?? 'não informado';
        log(`  dados do canal: campos da conta = ${Object.keys(completo.viewer_metadata ?? {}).join(',') || 'nenhum'}; estado = ${completo.state?.type ?? '?'}`);
        log(`Canal encontrado: ${meta.thread_metadata?.name?.text ?? meta.id} (papel desta conta: ${papel}; seguidores: ${meta.thread_metadata?.subscribers_count ?? '?'})`);
        const admin = papel === 'OWNER' || papel === 'ADMIN';
        if (!admin) log('  ATENÇÃO: esta conta não é dona nem administradora do canal. O WhatsApp aceita o envio e não publica. Escaneie o QR com a conta que criou o canal.');
        anotar(`canal ${meta.thread_metadata?.name?.text ?? meta.id}`, meta.id, admin || papel === 'não informado' ? undefined : 'esta conta não é dona nem admin do canal');
      } catch (e) {
        log(`Não consegui abrir o canal pelo link (${e.message}). Confira o link e se a conta é dona do canal.`);
        anotar(`canal ${t.codigo}`, undefined, `o link não abriu (${e.message})`);
      }
    } else if (t.tipo === 'grupo-por-link') {
      try {
        let info = await sock.groupGetInviteInfo(t.codigo);
        const comunidade = Boolean(info.isCommunity);
        // Link de uma COMUNIDADE: a comunidade em si não recebe mensagens. O lugar onde todos leem é o grupo de avisos dela.
        if (info.isCommunity) {
          const avisos = await grupoDeAvisosDaComunidade(sock, info.id);
          log(`O link é da comunidade "${info.subject ?? info.id}". ${avisos ? `Vou postar no grupo de avisos dela ("${avisos.subject ?? avisos.id}").` : 'Não achei o grupo de avisos dela entre os grupos deste número.'}`);
          if (!avisos) {
            anotar(`comunidade ${info.subject ?? info.id}`, undefined, 'o link é de uma comunidade e não achei o grupo de avisos dela');
            continue;
          }
          info = avisos;
        }
        // Só dá para postar em grupo do qual o número é membro: confere (e avisa o que fazer se não for).
        let membro = true;
        let detalhes;
        try {
          detalhes = await sock.groupMetadata(info.id);
        } catch (e) {
          membro = false;
          log(`  conferência do grupo falhou: ${e.message}`);
        }
        log(`Grupo encontrado: ${info.subject ?? info.id} (${info.size ?? '?'} membros; este número ${membro ? 'é membro' : 'NÃO é membro'}).`);
        if (membro) {
          add(info.id);
          // Grupo comum enchendo: avisa o dono (o grupo de avisos de uma comunidade tem outro limite).
          const enchendo = comunidade ? undefined : avisoDeGrupoEnchendo(`"${info.subject ?? info.id}"`, info.size, d?.cheio === true);
          if (enchendo) avisarProblemaDeDestino(config, `cheio:${info.id}`, enchendo, 24);
          // Grupo com "só admins enviam" e este número sem ser admin: o WhatsApp recusa o envio.
          const eu = String(sock.user?.id ?? '').split(':')[0].split('@')[0];
          const participante = detalhes?.participants?.find((p) => [p.id, p.phoneNumber, p.jid].some((x) => String(x ?? '').split('@')[0] === eu));
          const naoAdmin = detalhes?.announce === true && participante && !participante.admin;
          anotar(`grupo ${info.subject ?? info.id}`, info.id, naoAdmin ? 'o grupo está em "só admins enviam" e este número não é admin' : undefined);
        } else {
          log('  ATENÇÃO: o número do enviador não está nesse grupo. Entre no grupo com ele (abra o link de convite no WhatsApp desse número) ou peça a um administrador para adicioná-lo. Enquanto isso, o grupo é pulado.');
          anotar(`grupo ${info.subject ?? info.id}`, undefined, 'não consegui confirmar que este número está no grupo, e o grupo foi pulado');
        }
      } catch (e) {
        log(`Não consegui abrir o grupo pelo link (${e.message}). Confira se o convite ainda vale.`);
        anotar(`grupo ${t.codigo}`, undefined, `o link de convite não abriu (${e.message})`);
      }
    } else log(`Destino ignorado (não entendi): ${JSON.stringify(d)}`);
  }
  return prontos;
}

/**
 * "/testar NICHO" no Telegram (só o dono): manda uma frase curta de teste para cada grupo e canal desse nicho e devolve, por destino,
 * se o WhatsApp aceitou (com o id da mensagem) ou o erro. Serve para descobrir pelo celular por que um grupo não recebe.
 */
async function testarDestinosDoNicho(nicho, destinos) {
  const alvos = destinos.filter((d) => Array.isArray(d.nichos) && d.nichos.includes(nicho));
  if (!alvos.length) return `🧪 Nenhum grupo ou canal do nicho "${nicho}" está pronto agora. Veja o /whatsapp.`;
  if (!sockAtual.aberto) return '🧪 O WhatsApp está desconectado agora. Veja o /whatsapp.';
  const linhas = [];
  for (const d of alvos) {
    const nome = estadoZap.destinos.find((s) => s.jid === d.jid)?.nome ?? d.jid;
    try {
      const r = await enviarMsg(sockAtual.sock, d.jid, { text: `🧪 Teste do robô (${nicho}): se você está lendo isto, o envio para cá funciona.` });
      linhas.push(`✅ ${nome}: aceito pelo WhatsApp (id ${r?.key?.id ?? '?'})`);
      log(`Teste /testar ${nicho}: ${nome} aceito (id ${r?.key?.id ?? '?'}).`);
    } catch (e) {
      linhas.push(`❌ ${nome}: ${String(e.message).slice(0, 150)}`);
      log(`Teste /testar ${nicho}: ${nome} falhou (${e.message}).`);
    }
  }
  return `🧪 Teste do nicho ${nicho}:\n${linhas.join('\n')}\n\nConfira se a frase de teste apareceu em cada um.`;
}

/** O grupo de avisos de uma comunidade (onde os membros leem), entre os grupos de que este número participa. */
async function grupoDeAvisosDaComunidade(sock, idDaComunidade) {
  try {
    const grupos = Object.values(await sock.groupFetchAllParticipating());
    return grupos.find((g) => g.linkedParent === idDaComunidade && g.isCommunityAnnounce) ?? grupos.find((g) => g.linkedParent === idDaComunidade);
  } catch {
    return undefined;
  }
}

/** Avisa o dono no Telegram, no máximo uma vez a cada 6 horas por problema, quando um destino não serve ou recusa o envio. */
const avisosDeDestino = new Map();
function avisarProblemaDeDestino(config, chave, texto, horas = 6) {
  if (Date.now() - (avisosDeDestino.get(chave) ?? 0) < horas * 3_600_000) return;
  avisosDeDestino.set(chave, Date.now());
  log(texto);
  avisarNoTelegram(config, texto);
}

/** Filtro do canal geral publicado pelo robô (GERAL_NICHOS e GERAL_SEM_NICHOS). */
let filtroGeral = {};

/**
 * Destinos publicados pelo robô em whatsapp.json (WHATSAPP_DESTINOS e WHATSAPP_ROTAS do ajustes.env) + os do config.json
 * local (gerais). Cada um: { link, nichos? }.
 */
async function destinosCompletos(config) {
  let remotos = [];
  try {
    const dados = await lerWhatsappJson(config);
    remotos = (dados.destinos ?? []).filter((d) => d.link).map((d) => ({ link: d.link, nichos: d.nichos, semFoto: d.semFoto === true, cheio: d.cheio === true }));
    filtroGeral = dados.geral ?? {};
  } catch {
    // sem o site agora: segue só com os destinos locais
  }
  const locais = (config.destinos ?? []).map((d) => (typeof d === 'string' ? d : d.jid ?? d.link)).filter(Boolean).map((link) => ({ link }));
  return [...locais, ...remotos];
}

/** Mostra o recibo que o WhatsApp devolveu (id e id do servidor): é a prova de que a mensagem foi aceita. */
function recibo(r, tipo) {
  estadoZap.ultimoEnvioEm = Date.now();
  log(`  ${tipo} aceito pelo WhatsApp (id ${r?.key?.id ?? '?'}, servidor ${r?.key?.server_id ?? r?.key?.serverId ?? 'sem id de servidor'}).`);
}

// Em canal, a mensagem com imagem do Mercado Livre (WebP) foi aceita pelo WhatsApp mas não apareceu para ninguém; o texto chega.
// Por padrão vai só texto (o link já leva à oferta). Para tentar imagem de novo, ponha "enviarImagem": true no config.json.
let enviarImagem = false;
let usarPrevia = true;
// Imagem enviada nos grupos: "foto" (a mesma foto do produto que vai no Telegram) ou "arte" (a arte do Instagram).
let imagemDoGrupo = 'foto';

let urlDoSiteAtual = '';

/**
 * A arte PNG da oferta (a mesma do Instagram), que o robô publica no blog em /social/. Baixa como arquivo e manda como
 * imagem de verdade: o link da foto do Mercado Livre (WebP) era aceito pelo WhatsApp, mas o canal não publicava.
 */
async function baixarArte(id) {
  const nome = `${id.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}-feed.png`;
  try {
    const r = await fetch(`${urlDoSiteAtual.replace(/\/+$/, '')}/social/${nome}`, { signal: AbortSignal.timeout(30_000) });
    if (!r.ok) return undefined;
    const png = Buffer.from(await r.arrayBuffer());
    // JPEG é o formato mais aceito em canais (e mais leve). Sem o sharp instalado, segue com o PNG.
    try {
      const { default: sharp } = await import('sharp');
      return { buffer: await sharp(png).jpeg({ quality: 85 }).toBuffer(), mimetype: 'image/jpeg' };
    } catch {
      return { buffer: png, mimetype: 'image/png' };
    }
  } catch {
    return undefined;
  }
}

/** A foto do produto, a mesma que o robô manda no Telegram, em JPEG ou PNG (o que o WhatsApp aceita em grupo). */
async function baixarFoto(url) {
  for (const endereco of enderecosDaFoto(url)) {
    try {
      const r = await fetch(endereco, { signal: AbortSignal.timeout(30_000) });
      if (!r.ok) continue;
      const bruto = Buffer.from(await r.arrayBuffer());
      const tipo = (r.headers.get('content-type') ?? '').split(';')[0];
      if (tipo === 'image/jpeg' || tipo === 'image/png') return { buffer: bruto, mimetype: tipo };
      // Outro formato (WebP): converte com o sharp, se estiver instalado.
      try {
        const { default: sharp } = await import('sharp');
        return { buffer: await sharp(bruto).jpeg({ quality: 88 }).toBuffer(), mimetype: 'image/jpeg' };
      } catch {
        // sem o sharp: tenta o próximo endereço
      }
    } catch {
      // tenta o próximo endereço
    }
  }
  return undefined;
}

/**
 * A imagem do grupo: a foto do produto, igual ao Telegram. A arte do Instagram só entra com "imagemDoGrupo": "arte"
 * no config.json. Se a foto não baixar, a mensagem vai como texto com a prévia do link (nunca a arte no lugar da foto).
 */
async function imagemParaGrupo(m) {
  if (imagemDoGrupo === 'arte') return (await baixarArte(m.id)) ?? (await baixarFoto(m.imagem));
  return baixarFoto(m.imagem);
}

/**
 * Prévia do link montada por nós: quem envia é que prepara a prévia (título, descrição e miniatura vão junto com a mensagem),
 * e a biblioteca falha em buscar a página do Mercado Livre (que barra acesso automático). Aqui o título e o preço vêm do
 * texto da oferta e a miniatura vem da foto do produto (reduzida e em JPEG).
 */
async function montarPrevia(m) {
  const link = /https:\/\/\S+/.exec(m.texto)?.[0];
  if (!link) return undefined;
  const linhas = m.texto.split('\n').map((l) => l.trim()).filter(Boolean);
  const titulo = (linhas[0] ?? '').replace(/[*🔥_~]/g, '').trim().slice(0, 100);
  const descricao = linhas.find((l) => /^💰/.test(l))?.replace(/[*💰~_]/g, '').trim() ?? '';
  let jpegThumbnail;
  if (m.imagem) {
    try {
      const r = await fetch(m.imagem, { signal: AbortSignal.timeout(20_000) });
      if (r.ok) {
        const { default: sharp } = await import('sharp');
        jpegThumbnail = await sharp(Buffer.from(await r.arrayBuffer())).resize(300, 300, { fit: 'inside' }).jpeg({ quality: 70 }).toBuffer();
      }
    } catch {
      // sem miniatura a prévia sai só com título e descrição
    }
  }
  return { 'canonical-url': link, 'matched-text': link, title: titulo, description: descricao, jpegThumbnail };
}

/**
 * Envia com limite de tempo. Se a conexão morre no meio do envio, o sendMessage do WhatsApp pode ficar esperando para sempre, e o enviador
 * inteiro parava ali (foi o que aconteceu em 06/11 às 14h24: 16 horas sem enviar, com o serviço "ativo"). Estourado o tempo, vira erro de
 * queda de conexão ("timed out"): o enviador reinicia a conexão e tenta a mesma mensagem de novo, sem descartá-la.
 */
const LIMITE_DO_ENVIO_MS = 75_000;
const enviarMsg = (sock, jid, conteudo, limiteMs = LIMITE_DO_ENVIO_MS) => comLimiteDeTempo(sock.sendMessage(jid, conteudo), limiteMs, 'o WhatsApp não respondeu ao envio');

async function enviarUma(sock, jid, m, { semFoto = false } = {}) {
  // O convite aos outros canais é só texto, sem foto e sem cartão de prévia.
  if (String(m.id).startsWith('convite:')) {
    // Convite do blog: no GRUPO vai o banner com o texto (e o link) na legenda; se a foto não baixar, vai só o texto. Canal: só texto.
    if (m.imagem && jid.endsWith('@g.us')) {
      const foto = await baixarFoto(m.imagem);
      if (foto) {
        try {
          recibo(await enviarMsg(sock, jid, { image: foto.buffer, mimetype: foto.mimetype, caption: textoParaDestino(m, jid) }), 'convite com banner');
          return;
        } catch (e) {
          if (ehQuedaDeConexao(e)) throw e;
          log(`  banner do convite falhou (${e.message}); enviando só o texto.`);
        }
      }
    }
    recibo(await enviarMsg(sock, jid, { text: textoParaDestino(m, jid) }), 'convite');
    return;
  }
  // Grupo aceita imagem normalmente (a foto do produto, como no Telegram, com a legenda); canal só aceita texto.
  if (!semFoto && (enviarImagem || jid.endsWith('@g.us'))) {
    const arte = await imagemParaGrupo(m);
    if (arte) {
      try {
        recibo(await enviarMsg(sock, jid, { image: arte.buffer, mimetype: arte.mimetype, caption: m.texto }), imagemDoGrupo === 'arte' ? 'arte com legenda' : 'foto do produto com legenda');
        return;
      } catch (e) {
        // Conexão caída não se resolve mandando texto: deixa o erro subir para o enviador reiniciar a conexão e tentar de novo.
        if (ehQuedaDeConexao(e)) throw e;
        log(`  imagem falhou (${e.message}); enviando só o texto.`);
      }
    } else log(`  a foto do produto não baixou (${m.imagem ?? 'oferta sem foto'}); enviando o texto com a prévia do link.`);
  }
  const linkPreview = usarPrevia ? await montarPrevia(m) : undefined;
  recibo(await enviarMsg(sock, jid, linkPreview ? { text: m.texto, linkPreview } : { text: m.texto }), linkPreview ? 'texto com prévia' : 'texto');
}

/**
 * Lê o whatsapp.json do site e da branch dados e fica com o mais recente. Só falha se NENHUM dos dois responder.
 */
async function lerWhatsappJson(config) {
  const site = `${config.urlDoSite.replace(/\/+$/, '')}/whatsapp.json?t=${Date.now()}`;
  const branch = enderecoDoWhatsappNaBranch(config.urlDoSite, config.repositorio);
  const ler = async (url) => {
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(20_000), cache: 'no-store' });
      return r.ok ? await r.json() : undefined;
    } catch {
      return undefined;
    }
  };
  const [doSite, daBranch] = await Promise.all([ler(site), branch ? ler(`${branch}?t=${Date.now()}`) : undefined]);
  const escolhido = escolherMaisRecente([doSite, daBranch]);
  if (!escolhido) throw new Error('nem o site nem a branch dados responderam');
  if (daBranch && escolhido === daBranch && doSite !== daBranch && Date.parse(daBranch.atualizadoEm ?? '') > Date.parse(doSite?.atualizadoEm ?? '') + 10 * 60_000) {
    if (!lerWhatsappJson.avisou || Date.now() - lerWhatsappJson.avisou > 30 * 60_000) {
      lerWhatsappJson.avisou = Date.now();
      log('O site está atrasado (o GitHub Pages pode estar travado): lendo a fila da branch dados.');
    }
  }
  return escolhido;
}

async function buscarFila(config) {
  const dados = await lerWhatsappJson(config);
  envioRemoto = dados.envio && typeof dados.envio === 'object' ? dados.envio : {};
  return Array.isArray(dados.mensagens) ? dados.mensagens : [];
}

/** O ritmo publicado pelo robô (whatsapp.json, "envio"): limite por hora, espera, idade máxima, horário e ordem. */
let envioRemoto = {};

/**
 * Espelho (veja espelho.mjs). Ligue no config.json:
 *   "espelho": { "ativo": true, "grupos": ["https://chat.whatsapp.com/CONVITE", "123@g.us", "https://whatsapp.com/channel/CODIGO"], "palavrasBloqueadas": [], "simular": false },
 * "grupos" aceita também CANAIS de ofertas (link whatsapp.com/channel/... ou …@newsletter): o enviador segue o canal e liga as
 * atualizações ao vivo dele (renovadas a cada 4 minutos), porque o WhatsApp só entrega mensagem de canal a quem pediu.
 *   "githubToken": "token com Contents: leitura e escrita só neste repositório", "repositorio": "flavianoct/achadinhos"
 * Só LÊ os grupos (nunca responde neles). Com "simular": true, ou sem githubToken, só mostra no log o que pegaria.
 */
async function ligarEspelho(config, sock) {
  const cfg = config.espelho;
  if (!cfg?.ativo) return;
  const lista = cfg.grupos ?? [];
  const ehCanal = (d) => ['canal', 'canal-por-link'].includes(tipoDeDestino(d).tipo);
  const resolvidos = await resolverDestinos(sock, { destinos: lista.filter((d) => !ehCanal(d)) });
  const jids = new Set(resolvidos.map((d) => d.jid).filter((j) => j.endsWith('@g.us')));
  // Canais de ofertas: não usa resolverDestinos (que avisa que é preciso ser dono para POSTAR; aqui só lemos).
  const canais = new Set();
  for (const d of lista.filter(ehCanal)) {
    const t = tipoDeDestino(d);
    try {
      const meta = t.tipo === 'canal' ? await sock.newsletterMetadata('jid', t.jid) : await sock.newsletterMetadata('invite', t.codigo);
      canais.add(meta.id);
      jids.add(meta.id);
      log(`Espelho: canal "${meta.thread_metadata?.name?.text ?? meta.id}" (${meta.id}).`);
    } catch (e) {
      log(`Espelho: não consegui abrir o canal ${d} (${e.message}).`);
    }
  }
  if (!jids.size) {
    log('Espelho ligado, mas nenhum grupo ou canal válido em "espelho.grupos". Nada será lido.');
    return;
  }
  // Segue os canais (só leitura) e pede as atualizações ao vivo, que o WhatsApp corta depois de alguns minutos.
  const ligarCanais = async (primeira) => {
    const s = sockAtual.sock ?? sock;
    for (const jid of canais) {
      try {
        if (primeira) await s.newsletterFollow(jid).catch(() => {});
        await s.subscribeNewsletterUpdates(jid);
      } catch (e) {
        if (primeira) log(`Espelho: não consegui ligar as atualizações do canal ${jid} (${e.message}).`);
      }
    }
  };
  if (canais.size) {
    await ligarCanais(true);
    setInterval(() => ligarCanais(false), 240_000).unref?.();
  }
  const simular = cfg.simular === true || !config.githubToken || !config.repositorio;
  const caminho = join(PASTA_DE_DADOS, 'espelho.json');
  let itens = [];
  try {
    itens = JSON.parse(readFileSync(caminho, 'utf8')).itens ?? [];
  } catch {
    itens = [];
  }
  const fotos = new Map();
  let sujo = false;
  const publicador = simular ? undefined : new PublicadorGitHub({ token: config.githubToken, repo: config.repositorio, log });
  log(`Espelho ligado: lendo ${jids.size - canais.size} grupo(s) e ${canais.size} canal(is)${simular ? ' em modo SIMULAÇÃO (só mostra no log, não publica)' : ''}.`);
  ganchoDoEspelho = (sockDaVez, upsert) => {
    for (const msg of upsert.messages ?? []) {
      const jid = msg.key?.remoteJid;
      if (!jid || !jids.has(jid) || msg.key.fromMe) continue;
      // Mensagem de canal pode chegar como "append" (atualização ao vivo); de grupo, só as novas ("notify").
      if (upsert.type !== 'notify' && !(upsert.type === 'append' && canais.has(jid))) continue;
      // Não pega mensagem velha que o canal reenvia (mais de 1 hora).
      const quando = Number(msg.messageTimestamp ?? 0) * 1000;
      if (quando && Date.now() - quando > 3_600_000) continue;
      const item = itemDaMensagem(textoDaMensagem(msg), { grupo: jid, palavrasBloqueadas: cfg.palavrasBloqueadas });
      if (!item) continue;
      if (itens.some((i) => i.id === item.id)) continue;
      log(`Espelho: pegou "${item.titulo}" por R$ ${item.preco}${item.precoOriginal ? ` (de R$ ${item.precoOriginal})` : ''} ${item.link}`);
      itens.push(item);
      sujo = true;
      if (temFoto(msg)) {
        downloadMediaMessage(msg, 'buffer', {}, { logger: pino({ level: 'silent' }), reuploadRequest: sockDaVez.updateMediaMessage })
          .then(async (bruto) => {
            const { default: sharp } = await import('sharp');
            fotos.set(item.id, await sharp(bruto).resize(900, 900, { fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 80 }).toBuffer());
            sujo = true;
          })
          .catch((e) => log(`  Espelho: não consegui baixar a foto (${e.message}).`));
      }
    }
  };
  // A cada 3 minutos publica o que chegou (espera a foto baixar). Nunca derruba o enviador.
  setInterval(async () => {
    if (!sujo) return;
    itens = podarItens(itens, Date.now());
    writeFileSync(caminho, JSON.stringify({ itens }, null, 2));
    if (!publicador) {
      sujo = false;
      return;
    }
    try {
      const enviadas = new Map(fotos);
      const finais = await publicador.publicar(itens, enviadas);
      itens = finais.map(({ imagem, ...resto }) => resto);
      for (const id of enviadas.keys()) fotos.delete(id);
      sujo = false;
      log(`Espelho: ${finais.length} item(ns) publicados na branch espelho.`);
    } catch (e) {
      log(`Espelho: não consegui publicar agora (${e.message}). Tento de novo em 3 minutos.`);
    }
  }, 180_000).unref?.();
}

async function rodar() {
  const config = lerConfig();
  enviarImagem = config.enviarImagem === true;
  usarPrevia = config.usarPrevia !== false;
  imagemDoGrupo = config.imagemDoGrupo === 'arte' ? 'arte' : 'foto';
  urlDoSiteAtual = config.urlDoSite;
  const sock = await conectar(config);
  // Os destinos vêm de WHATSAPP_DESTINOS (ajustes.env, publicado em whatsapp.json) e do config.json; a lista é recarregada a cada 10 minutos,
  // então trocar de canal ou grupo não exige reiniciar o enviador.
  let destinos = [];
  let destinosEm = 0;
  const recarregarDestinos = async () => {
    const situacao = [];
    const lista = await resolverDestinos(sockAtual.sock ?? sock, { destinos: await destinosCompletos(config) }, situacao);
    if (JSON.stringify(lista) !== JSON.stringify(destinos)) log(`Destinos atuais: ${lista.length}.`);
    estadoZap.destinos = situacao;
    for (const s of situacao.filter((x) => x.problema)) avisarProblemaDeDestino(config, `destino:${s.nome}:${s.problema}`, `⚠️ WhatsApp: ${s.nome}${s.nichos ? ` (${s.nichos.join(', ')})` : ''}: ${s.problema}.`);
    destinos = lista;
    destinosEm = Date.now();
  };
  await recarregarDestinos();
  if (!destinos.length) log('Nenhum destino válido por enquanto: confira WHATSAPP_DESTINOS no ajustes.env. Vou tentar de novo em alguns minutos.');
  log(`Pronto. Deixe este serviço rodando. Ctrl+C para parar.`);
  // Menu do Telegram respondido na hora (só liga com "telegram" no config.json). Isolado: se falhar, o WhatsApp segue normal.
  import('./menu-telegram.mjs')
    .then((m) => m.iniciar({ token: config.telegram?.token, chat: config.telegram?.chat, urlDoSite: config.urlDoSite, estadoDoWhatsapp: () => ({ aberto: sockAtual.aberto, ...estadoZap }), corrigir: corrigirAgora, testar: (nicho) => testarDestinosDoNicho(nicho, destinos), gerarCodigo: () => gerarCodigoAgora(config), vistosPath: join(PASTA_DE_DADOS, 'telegram-vistos.json'), log }))
    .catch((e) => log(`Menu do Telegram não ligou (${e.message}). O envio do WhatsApp segue normal.`));

  await ligarEspelho(config, sock);

  let estado = lerEstado();
  const falhasSeguidas = new Map();
  // Vigia: a conexão pode morrer sem avisar (sem evento "close"). A cada 2 minutos confere se o canal de rede ainda está aberto.
  setInterval(() => {
    const ws = sockAtual.sock?.ws;
    if (sockAtual.aberto && ws && (ws.isOpen === false || ws.isClosed === true || ws.isClosing === true)) reiniciarConexao('conexão morta detectada pelo vigia');
  }, 120_000).unref?.();
  // Uma olhada por hora se há versão nova do enviador no GitHub (veja procurarAtualizacao).
  let atualizacaoEm = 0;
  for (;;) {
    try {
      const agora = Date.now();
      if (config.atualizarSozinho !== false && agora - atualizacaoEm > 60 * 60_000) {
        atualizacaoEm = agora;
        await procurarAtualizacao();
      }
      if (sockAtual.aberto && agora - destinosEm > 10 * 60_000) await recarregarDestinos();
      estado = { ...estado, ...podarEstado(estado, agora) };
      estadoZap.enviados = estado.enviados;
      const fila = await buscarFila(config);
      const ritmo = ritmoDoEnvio(config, envioRemoto);
      const pendentes = selecionarPendentes(fila, estado.enviados, agora, ritmo.idadeMaximaMin * 60_000, ritmo.maisNovaPrimeiro);
      const regra = podeEnviarAgora({ agora, envios: estado.envios, maximoPorHora: ritmo.maximoPorHora, horaInicio: ritmo.horaInicio, horaFim: ritmo.horaFim });
      // Sem conexão aberta não adianta tentar (e não gasta a mensagem): espera a reconexão automática.
      if (pendentes.length && regra.pode && !sockAtual.aberto) {
        log(`${pendentes.length} na fila, aguardando a conexão com o WhatsApp voltar…`);
        await pausa(15_000);
        continue;
      }
      if (pendentes.length && regra.pode && !destinos.length) {
        log(`${pendentes.length} na fila, mas não há destino válido (canal ou grupo).`);
        await pausa(60_000);
        continue;
      }
      if (pendentes.length && regra.pode) {
        const m = pendentes[0];
        // Só os destinos do nicho da oferta (e os gerais, se o filtro do geral aceitar o nicho).
        const alvos = destinos.filter((d) => destinoAceita(d, m.categoria, filtroGeral, m.soNicho));
        log(`Enviando${m.categoria ? ` [${m.categoria}]` : ''} para ${alvos.length} destino(s), ${Math.round((Date.now() - m.criadoEm) / 60_000)} min depois de a oferta nascer: ${m.texto.split('\n')[0].slice(0, 70)}`);
        if (!alvos.length) {
          // Nenhum grupo ou canal recebe este nicho: marca como resolvida para não travar a fila.
          estado.enviados[m.id] = Date.now();
          salvarEstado(estado);
          continue;
        }
        let algumOk = false;
        let queda = false;
        for (let i = 0; i < alvos.length; i++) {
          if (i > 0) await pausa(esperaAleatoria(8000, 20_000));
          try {
            await enviarUma(sockAtual.sock, alvos[i].jid, m, { semFoto: alvos[i].semFoto });
            algumOk = true;
            estadoZap.ultimoPorDestino[alvos[i].jid] = { em: Date.now() };
          } catch (e) {
            estadoZap.ultimoPorDestino[alvos[i].jid] = { em: Date.now(), erro: String(e.message).slice(0, 120) };
            log(`  falhou em ${alvos[i].jid}: ${e.message}`);
            if (ehQuedaDeConexao(e)) queda = true;
            else {
              const nome = estadoZap.destinos.find((s) => s.jid === alvos[i].jid)?.nome ?? alvos[i].jid;
              avisarProblemaDeDestino(config, `envio:${alvos[i].jid}`, `⚠️ WhatsApp: o envio para ${nome} falhou: ${e.message}`);
            }
          }
        }
        if (algumOk) {
          estado.enviados[m.id] = Date.now();
          estado.envios.push(Date.now());
          falhasSeguidas.delete(m.id);
          // Convite saiu: avisa o dono no Telegram privado (dá para conferir quantas chamadas saíram no WhatsApp). "avisarConvites": false desliga.
          if (ehConvite(m) && config.avisarConvites !== false) {
            const hoje = convitesEnviadosHoje(estado.enviados, Date.now());
            const tipo = m.imagem ? 'para a página da bio' : 'para os canais';
            const hora = new Date().toLocaleTimeString('pt-BR', { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit' });
            avisarNoTelegram(config, `📣 Convite ${tipo} enviado no WhatsApp às ${hora} (${alvos.length} destino(s): canal e grupo). É o ${hoje.length}º convite de hoje no WhatsApp.`);
          }
        } else if (queda && (falhasSeguidas.get(m.id) ?? 0) < 4) {
          // A conexão caiu: a mensagem está boa. Reinicia a conexão e tenta de novo depois (até 4 vezes), sem descartar.
          falhasSeguidas.set(m.id, (falhasSeguidas.get(m.id) ?? 0) + 1);
          reiniciarConexao('envio falhou por queda de conexão');
          await pausa(20_000);
          continue;
        } else {
          // Falha que não é de conexão (ou já tentou várias vezes): marca como enviada para não travar a fila.
          estado.enviados[m.id] = Date.now();
          falhasSeguidas.delete(m.id);
          log('  nenhum destino recebeu; pulei esta mensagem.');
        }
        salvarEstado(estado);
        const espera = esperaAleatoria(ritmo.esperaMinSeg * 1000, ritmo.esperaMaxSeg * 1000);
        log(`Próxima em ${Math.round(espera / 1000)} s. Faltam ${pendentes.length - 1}.`);
        await pausa(espera);
        continue;
      }
      if (pendentes.length && !regra.pode) log(`${pendentes.length} na fila, aguardando: ${regra.motivo}.`);
    } catch (e) {
      log(`Aviso: ${e.message}`);
    }
    await pausa(60_000);
  }
}

/** Manda uma frase de teste para os destinos do config.json, para conferir a entrega sem esperar uma oferta. */
async function testar() {
  const config = lerConfig();
  urlDoSiteAtual = config.urlDoSite;
  const sock = await conectar(lerConfig());
  let destinos = await resolverDestinos(sock, { destinos: await destinosCompletos(config) });
  // "testar imagem grupo": só nos grupos (o canal não mostra imagem enviada).
  if (process.argv[4] === 'grupo') destinos = destinos.filter((d) => d.jid.endsWith('@g.us'));
  const hora = new Date().toLocaleTimeString('pt-BR', { timeZone: 'America/Sao_Paulo' });
  // "testar imagem": manda a arte da oferta mais recente como imagem, para ver se o canal publica.
  const fila = process.argv[3] === 'imagem' || process.argv[3] === 'previa' ? await buscarFila(config) : [];
  const comArte = [];
  for (const m of [...fila].reverse()) {
    const arte = await baixarArte(m.id);
    if (arte) {
      comArte.push({ arte, m });
      break;
    }
  }
  for (const { jid } of destinos) {
    if (process.argv[3] === 'previa') {
      // Usa a oferta mais recente da fila, com a prévia montada por nós (título, preço e miniatura da foto).
      const m = fila.length ? { ...[...fila].reverse()[0] } : undefined;
      if (m) m.texto = `Teste de prévia do robô (${hora}). Se aparecer a foto do produto no cartão, a prévia funciona.\n\n${m.texto}`;
      const linkPreview = m ? await montarPrevia(m) : undefined;
      recibo(await sock.sendMessage(jid, linkPreview ? { text: m.texto, linkPreview } : { text: 'Teste de prévia sem oferta na fila.' }), 'teste de prévia');
    } else if (comArte[0]) {
      recibo(await sock.sendMessage(jid, { image: comArte[0].arte.buffer, mimetype: comArte[0].arte.mimetype, caption: `Teste de imagem do robô (${hora}). Se você viu a arte acima, o canal publica imagens.` }), 'teste de imagem');
    } else {
      recibo(await sock.sendMessage(jid, { text: `Teste do robô de ofertas (${hora}). Se você leu isto, o canal está recebendo.` }), 'teste');
    }
  }
  await pausa(5000);
  process.exit(0);
}

const comando = process.argv[2];
(comando === 'listar' ? listar() : comando === 'testar' ? testar() : rodar()).catch((e) => {
  console.error(`\nErro: ${e.message}`);
  process.exit(1);
});
