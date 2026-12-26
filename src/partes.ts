/**
 * As partes de cada nicho na página do assunto ("Casa e Cozinha" vira Cozinha, Eletroportáteis, Cama e banho...). Sem isso, o que mais vende
 * toma a página inteira e o resto some: foi o que aconteceu com a roupa masculina. Toda parte daqui precisa ter buscas em BUSCAS_POR_NICHO
 * que a alimentem; test/partes.test.ts barra parte sem busca.
 */
import { normalizar } from './categoria.ts';
import { PARTES_DA_MODA, parteDaModa } from './moda.ts';

export interface Parte {
  chave: string;
  nome: string;
}

/** Nome de cada parte e os produtos dela, sem acento e no singular. Vale o que aparece primeiro no título. */
const REGRAS: Record<string, Array<[chave: string, nome: string, produtos: string]>> = {
  tech: [
    ['celulares', 'Celulares e tablets', 'celular|smartphone|iphone|galaxy a|galaxy s|redmi|poco|moto g|motorola|tablet|ipad'],
    ['audio', 'Fones e caixas de som', 'fone|fones de ouvido|headphone|headset|earbud|airpod|airdot|caixa de som|caixinha|caixa som|soundbar|radio|microfone|amplificador|aparelho de som|karaoke|alexa|echo dot'],
    ['relogios', 'Smartwatches', 'smartwatch|smart watch|relogio|mi band|smartband|pulseira inteligente'],
    ['computador', 'Computador e acessórios', 'notebook|computador|pc gamer|monitor|teclado|mouse|webcam|ssd|hd|pen drive|pendrive|cartao de memoria|cartao memoria|hub|impressora|placa mae|placa de video|processador|placa-mae|memoria ram|roteador|repetidor|amplificador de sinal|modem|water cooler'],
    ['energia', 'Carregadores e power banks', 'carregador|power bank|powerbank|bateria portatil|bateria externa|fonte'],
    ['imagem', 'TVs, projetores e câmeras', 'smart tv|tv|televisao|projetor|camera|baba eletronica|drone|ring light|tv box|fire tv|gimbal'],
    ['casa', 'Casa inteligente', 'lampada|tomada|interruptor|fechadura|sensor|campainha|fita led'],
  ],
  casa: [
    ['eletro', 'Eletrodomésticos', 'air fryer|airfryer|fritadeira|liquidificador|batedeira|mixer|cafeteira|chaleira|sanduicheira|pipoqueira|multiprocessador|processador|triturador|espremedor|cozedor|egg cooker|panela eletrica|forno|micro-ondas|microondas|cooktop|fogao|geladeira|frigobar|freezer|aspirador|robo aspirador|lavadora|ferro|ventilador|climatizador|ar condicionado|umidificador|purificador|chopeira'],
    ['cozinha', 'Cozinha e mesa', 'panela|frigideira|faqueiro|talher|talheres|colher|faca|pote|marmita|tabua|assadeira|forma|escorredor|ralador|tempero|copo|caneca|garrafa|jarra|prato|aparelho de jantar|bowl|taca|cozinha|fondue'],
    ['cama', 'Cama, mesa e banho', 'lencol|jogo de cama|jogo cama|colcha|cobre leito|edredom|cobertor|manta|travesseiro|fronha|toalha|cortina|tapete|colchao|colchonete'],
    ['moveis', 'Móveis e decoração', 'mesa|cadeira|sofa|estante|prateleira|armario|guarda roupa|rack|painel|cabeceira|espelho|quadro|papel de parede|almofada|vaso|puff|enfeite|decoracao|lustre|abajur|luminaria|lampada|luz|box bau'],
    ['organizacao', 'Organização e limpeza', 'organizador|cesto|lixeira|cabide|varal|sapateira|arara|caixa organizadora|mop|vassoura|rodo|balde|escova|esfregador|limpador|alvejante|limpeza|suporte|porta shampoo'],
    ['banheiro', 'Banheiro e área externa', 'chuveiro|torneira|ralo|assento|box|piscina|guarda-sol|guarda sol|churrasqueira|mangueira|jardim'],
  ],
  games: [
    ['consoles', 'Consoles e jogos', 'console|playstation|midia fisica|assassins creed|ps5|xbox series|nintendo switch|video game|videogame|jogo'],
    ['controles', 'Controles', 'controle|joystick|gamepad|manete|dualsense|dualshock|gamesir|8bitdo'],
    ['perifericos', 'Mouse, teclado e headset', 'mouse|teclado|headset|fone|mousepad|mouse pad|mobilador|monitor|soundbar|microfone'],
    ['cadeiras', 'Cadeiras e setup', 'cadeira|mesa gamer|puff|puf|rodizio|rodinha|suporte|cooler|fita led|luminaria'],
  ],
  beleza: [
    ['perfumes', 'Perfumes', 'perfume|parfum|colonia|body splash|body spray|eau de|desodorante|kaiak'],
    ['cabelo', 'Cabelo', 'shampoo|condicionador|mascara capilar|mascara desmaia|cronograma capilar|mascara teia|hidratacao|progressiva|finalizador|leave-in|oleo|chapinha|prancha|modelador|triondas|babyliss|secador|escova|difusor|cacho|cabelo|maquina de cortar'],
    ['pele', 'Pele e skincare', 'skincare|protetor solar|hidratante|serum|clareador|locao|creme|sabonete|mascara facial|retinal|vitamina c|facial|faciais|eye cream'],
    ['maquiagem', 'Maquiagem e unhas', 'maquiagem|batom|gloss|glosslicious|gel solido|base|corretivo|rimel|cilio|paleta|pincel|esmalte|unha|cuticula|delineador|po compacto'],
    ['barba', 'Barba e depilação', 'barbeador|barbear|aparador|depilador|barba|kemei|maquininha|lamina'],
  ],
  esporte: [
    ['suplementos', 'Suplementos', 'whey|creatina|protein|proteina|bcaa|glutamina|beta alanina|pre treino|termogenico|hipercalorico|pasta de amendoim|barra de proteina|barra whey|colageno|suplemento|vitamina|coqueteleira'],
    ['treino', 'Treino em casa', 'halter|kettlebell|anilha|tapete|colchonete|corda|elastico|faixa|barra|luva|esteira|bicicleta ergometrica|caneleira|roda abdominal|step'],
    ['futebol', 'Futebol, bola e corrida', 'bola(?! maluca)|chuteira|futebol|trave|tenis|volei|basquete|corrida'],
    ['arlivre', 'Bike, camping e ar livre', 'bicicleta|bike|capacete|barraca|camping|patins|skate|hoverboard|patinete|garrafa|mochila|saco de dormir|lanterna'],
  ],
  pet: [
    ['alimentacao', 'Ração e petiscos', 'racao|sache|petisco|bifinho|osso|snack|alimento|biscoito'],
    ['comedouros', 'Comedouros e fontes', 'comedouro|bebedouro|fonte|pote|filtro'],
    ['higiene', 'Higiene e saúde', 'tapete higienico|tapete sanitario|areia|caixa de areia|caixa areia|sanitario|shampoo|escova|pente|clorexidina|antipulga|removedor|luva|cortador|fralda|tapetes higienicos|saquinho|jornal'],
    ['conforto', 'Camas, casinhas e transporte', 'cama|caminha|casinha|casa|toca|caixa de transporte|caixa transporte|bolsa|mochila|colchonete|cobertor'],
    ['passeio', 'Coleiras e roupinhas', 'coleira|peitoral|guia|roupa|roupinha|vestido|focinheira|bone|capa'],
    ['brinquedos', 'Brinquedos e arranhadores', 'brinquedo|arranhador|mordedor|bolinha|varinha|pelucia'],
    ['aves', 'Pássaros e aquário', 'gaiola|viveiro|aquario|calopsita|periquito|passaro|peixe'],
  ],
  bebe: [
    ['brinquedos', 'Brinquedos', 'brinquedo|boneca|boneco|carrinho de friccao|carrinhos de friccao|pista|hot wheels|lego|bloco|massinha|lousa|jogo|quebra-cabeca|pelucia|caminhao|cozinha|livro|tapete de atividades|tapete agua|controle remoto|tablet infantil|celular infantil|laptop infantil|camera infantil|mattel|lanca bolhas'],
    ['roupas', 'Roupas e calçados infantis', 'vestido|conjunto|roupa|body|macacao|meia|tenis|sandalia|pijama|camiseta|fantasia|laco|lacinho|luva|manta|enxoval'],
    ['passeio', 'Carrinhos, triciclos e passeio', 'carrinho de bebe|carrinho bebe|carrinho de passeio|carrinho passeio|triciclo|quadriciclo|bicicleta infantil|patinete|cadeirinha|bebe conforto|bolsa maternidade|velotrol|andador'],
    ['cuidados', 'Alimentação e cuidados', 'mamadeira|chupeta|oximetro|garrafa|copo|babador|fralda|banheira|trocador|termometro|baba eletronica|mordedor|toalha|berco|cadeira de alimentacao|lenco umedecido|naninha'],
  ],
  ferramentas: [
    ['eletricas', 'Ferramentas elétricas', 'parafusadeira|furadeira|martelete|esmerilhadeira|lixadeira|serra|chave de impacto|chave impacto|compressor|soprador|misturador|ferro de solda|ferro solda|pistola|pulverizador|lavadora'],
    ['manuais', 'Ferramentas manuais e jogos', 'jogo de chave|jogo chave|jogo de ferramenta|kit ferramenta|kit de ferramenta|jogo de soquete|jogo soquete|jogo de bits|jogo bits|alicate|chave|martelo|ponta|pontas|bits|broca|disco|mandril|ponteira|maleta|estilete'],
    ['medicao', 'Medição e nível', 'nivel|trena|multimetro|paquimetro|detector|medidor'],
    ['iluminacao', 'Lanternas e refletores', 'lanterna|refletor|holofote|farol'],
    ['eletrica', 'Elétrica e segurança', 'extensao|filtro de linha|regua|fechadura|cadeado|disjuntor|fita isolante|auxiliar de partida|auxiliar partida|adaptador|conector|sensor'],
  ],
  impressao3d: [
    ['filamentos', 'Filamentos', 'filamento|pla|petg|tpu|abs'],
    ['impressoras', 'Impressoras', 'impressora 3d creality|impressora 3d bambu|impressora 3d resina|impressora 3d|creality|bambu lab|elegoo|anycubic'],
    ['pecas', 'Peças e acessórios', 'bico|hotend|mesa pei|placa|extrusora|tubo ptfe|agulha|ferramenta|motor|secador|caixa seca|cola|saco a vacuo|saco vacuo|kit bicos'],
    ['resina', 'Resina', 'resina|fep|estacao de cura'],
    ['canetas', 'Canetas 3D', 'caneta'],
  ],
};

const COMPILADAS = Object.fromEntries(
  Object.entries(REGRAS).map(([nicho, partes]) => [nicho, partes.map(([chave, , produtos]) => ({ chave, regra: new RegExp(`(?<![a-z0-9])(?:${produtos.split('|').sort((a, b) => b.length - a.length).join('|')})(?:s|es)?(?![a-z0-9])`) }))]),
);

/** O que não casa com nenhuma parte vai para cá, para nada ficar escondido. */
const OUTROS: Parte = { chave: 'outros', nome: 'Mais ofertas' };

/** As partes do nicho, na ordem da página. Nicho sem divisão (geral ou criado pelo dono) devolve lista vazia. */
export function partesDoNicho(nicho: string): Parte[] {
  if (nicho === 'moda') return PARTES_DA_MODA.map(({ chave, nome }) => ({ chave, nome }));
  const partes = REGRAS[nicho];
  return partes ? [...partes.map(([chave, nome]) => ({ chave, nome })), OUTROS] : [];
}

export function parteDoProduto(nicho: string, titulo: string): string {
  if (nicho === 'moda') return parteDaModa(titulo);
  const t = normalizar(titulo).replace(/\s+/g, ' ');
  const corte = t.search(/ (?:para|pra|p\/|compativel|compativeis) /);
  // Depois de "para" vem quem usa ("Suporte para fone"): só vale se o começo não disser nada.
  for (const trecho of corte > 0 ? [t.slice(0, corte), t] : [t]) {
    let melhor: { chave: string; em: number; tamanho: number } | undefined;
    for (const { chave, regra } of COMPILADAS[nicho] ?? []) {
      const m = regra.exec(trecho);
      if (m && (!melhor || m.index < melhor.em || (m.index === melhor.em && m[0].length > melhor.tamanho))) melhor = { chave, em: m.index, tamanho: m[0].length };
    }
    if (melhor) return melhor.chave;
  }
  return OUTROS.chave;
}
