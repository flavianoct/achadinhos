/**
 * "Batidão" dos Reels: trilhas dançantes (funk, mandelão, phonk brasileiro, brega funk, eletrofunk, piseiro, dembow, trap e rave) criadas aqui mesmo,
 * nota por nota, em código. Não usa gravação, sample nem música de ninguém: o som nasce de ondas e ruído calculados, então não tem
 * direito autoral de terceiros e pode ser usado em post comercial (ver musicas/LICENCAS.md).
 *
 * Cada Reel tem uma semente (a chave dele): dela saem o gênero, o andamento, o tom, os acordes, a melodia, o timbre, as viradas e os
 * detalhes da percussão. Bilhões de combinações: duas trilhas nunca saem iguais. O volume final já vem nivelado com as faixas da pasta
 * musicas/ (perto de -13 LUFS), para a mixagem do Remotion valer para as duas.
 */
import { empacotarWav } from './musica.ts';

const TAXA = 44_100;

/** Os gêneros do batidão (os nomes valem em REEL_MUSICAS). */
export const GENEROS_DO_BATIDAO = ['funk', 'mandelao', 'phonk', 'brega', 'eletrofunk', 'piseiro', 'dembow', 'trap', 'rave'] as const;
export type GeneroDoBatidao = (typeof GENEROS_DO_BATIDAO)[number];

// ---------------------------------------------------------------- sorteio repetível

function hash(txt: string): number {
  let h = 2166136261;
  for (const c of txt) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0;
  return h >>> 0;
}

type Sorteio = () => number;
function sorteador(semente: string): Sorteio {
  let a = hash(semente) || 1;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const um = <T>(r: Sorteio, lista: readonly T[]): T => lista[Math.floor(r() * lista.length)]!;
const entre = (r: Sorteio, a: number, b: number) => a + (b - a) * r();

// ---------------------------------------------------------------- filtros e ruído

/** Biquad (RBJ): passa-baixa, passa-alta ou passa-banda. */
class Filtro {
  private b0 = 0;
  private b1 = 0;
  private b2 = 0;
  private a1 = 0;
  private a2 = 0;
  private x1 = 0;
  private x2 = 0;
  private y1 = 0;
  private y2 = 0;
  private tipo: 'pb' | 'pa' | 'banda';
  private q: number;
  constructor(tipo: 'pb' | 'pa' | 'banda', freq: number, q = 0.707) {
    this.tipo = tipo;
    this.q = q;
    this.ajustar(freq);
  }
  ajustar(freq: number): void {
    const w = (2 * Math.PI * Math.min(freq, TAXA * 0.45)) / TAXA;
    const cos = Math.cos(w);
    const alfa = Math.sin(w) / (2 * this.q);
    const a0 = 1 + alfa;
    if (this.tipo === 'pb') {
      this.b0 = (1 - cos) / 2 / a0;
      this.b1 = (1 - cos) / a0;
      this.b2 = this.b0;
    } else if (this.tipo === 'pa') {
      this.b0 = (1 + cos) / 2 / a0;
      this.b1 = -(1 + cos) / a0;
      this.b2 = this.b0;
    } else {
      this.b0 = alfa / a0;
      this.b1 = 0;
      this.b2 = -alfa / a0;
    }
    this.a1 = (-2 * cos) / a0;
    this.a2 = (1 - alfa) / a0;
  }
  passar(x: number): number {
    const y = this.b0 * x + this.b1 * this.x1 + this.b2 * this.x2 - this.a1 * this.y1 - this.a2 * this.y2;
    this.x2 = this.x1;
    this.x1 = x;
    this.y2 = this.y1;
    this.y1 = y;
    return y;
  }
}

let estadoDoRuido = 22222;
function ruido(): number {
  estadoDoRuido = (Math.imul(estadoDoRuido, 1103515245) + 12345) >>> 0;
  return (estadoDoRuido / 4294967296) * 2 - 1;
}

const serra = (fase: number) => 2 * (fase - Math.floor(fase)) - 1;
const pulso = (fase: number, largura: number) => (fase - Math.floor(fase) < largura ? 1 : -1);
const hz = (midi: number) => 440 * 2 ** ((midi - 69) / 12);

// ---------------------------------------------------------------- mesa de som

class Pista {
  l: Float32Array;
  r: Float32Array;
  n: number;
  constructor(n: number) {
    this.n = n;
    this.l = new Float32Array(n);
    this.r = new Float32Array(n);
  }
  /** Soma uma amostra com panorâmica (-1 esquerda, 1 direita). */
  por(i: number, v: number, pan = 0): void {
    if (i < 0 || i >= this.n) return;
    this.l[i]! += v * Math.min(1, 1 - pan);
    this.r[i]! += v * Math.min(1, 1 + pan);
  }
}

// ---------------------------------------------------------------- instrumentos (cada um escreve uma nota na pista)

function bumbo(p: Pista, t0: number, ganho: number, o: { grave: number; agudo: number; queda: number; clique: number }): void {
  const ini = Math.round(t0 * TAXA);
  const n = Math.round(0.5 * TAXA);
  const clique = new Filtro('pa', 2500);
  let fase = 0;
  for (let k = 0; k < n; k++) {
    const x = k / TAXA;
    // Corpo: a afinação despenca de agudo para grave (o "tum"), com uma cauda curta.
    const f = o.grave + (o.agudo * 1.6 - o.grave) * Math.exp(-x * 45) + (o.agudo - o.grave) * 0.3 * Math.exp(-x * 12);
    fase += f / TAXA;
    const corpo = Math.sin(2 * Math.PI * fase) * (Math.exp(-x * o.queda) * 0.85 + 0.15 * Math.exp(-x * 30));
    // Soco: a segunda harmônica no começo, para o bumbo aparecer até no alto-falante do celular.
    const soco = Math.sin(4 * Math.PI * fase) * Math.exp(-x * 28) * 0.35;
    const v = corpo + soco + clique.passar(ruido()) * Math.exp(-x * 350) * o.clique * 1.4;
    p.por(ini + k, Math.tanh(v * 2.2) * ganho);
  }
}

/**
 * Grave tipo 808: nota longa, com um soquinho de afinação no começo, deslizando de outra nota quando pede. Saturado e com uma camada
 * uma oitava acima: o celular não toca grave abaixo de ~100 Hz, então são os harmônicos que fazem o grave "aparecer".
 */
function grave808(p: Pista, t0: number, dur: number, freq: number, ganho: number, o: { sujeira: number; de?: number; estourado?: boolean }): void {
  const ini = Math.round(t0 * TAXA);
  const n = Math.round((dur + 0.04) * TAXA);
  const doma = new Filtro('pb', 1800);
  let fase = 0;
  for (let k = 0; k < n; k++) {
    const x = k / TAXA;
    const alvo = o.de && x < 0.09 ? o.de + (freq - o.de) * (x / 0.09) : freq;
    const f = alvo * (1 + 0.9 * Math.exp(-x * 45));
    fase += f / TAXA;
    const env = Math.min(1, x / 0.003) * (0.35 + 0.65 * Math.exp(-x * 1.4)) * Math.min(1, Math.max(0, (dur + 0.04 - x) / 0.04));
    const s0 = Math.sin(2 * Math.PI * fase);
    const sujo = Math.tanh((s0 + Math.sin(4 * Math.PI * fase) * 0.25) * o.sujeira * 1.6) / Math.tanh(o.sujeira * 1.6);
    // Estourado (funk, mandelão, phonk): o grave é cortado no talo, sem dó; o "clip" é a cara do estilo.
    const v = o.estourado ? Math.max(-0.7, Math.min(0.7, (s0 * 0.6 + sujo * 0.6) * 1.8)) * 1.2 : s0 * 0.55 + doma.passar(sujo) * 0.6;
    p.por(ini + k, v * env * ganho);
  }
}

/** Palma: três estalos de ruído filtrado, bem juntinhos, com corpo e cauda. */
function palma(p: Pista, t0: number, ganho: number, pan = 0): void {
  const ini = Math.round(t0 * TAXA);
  const n = Math.round(0.35 * TAXA);
  const f = new Filtro('banda', 1150, 0.9);
  const brilho = new Filtro('pa', 3000);
  for (let k = 0; k < n; k++) {
    const x = k / TAXA;
    const estalo = x < 0.024 ? Math.exp(-((x % 0.008) * 420)) : Math.exp(-(x - 0.024) * 13);
    const r = ruido();
    p.por(ini + k, (f.passar(r) * 2.4 + brilho.passar(r) * 0.35) * estalo * ganho, pan);
  }
}

function caixa(p: Pista, t0: number, ganho: number, tom = 200): void {
  const ini = Math.round(t0 * TAXA);
  const n = Math.round(0.25 * TAXA);
  const f = new Filtro('pa', 1800);
  for (let k = 0; k < n; k++) {
    const x = k / TAXA;
    const v = Math.sin(2 * Math.PI * tom * x * (1 + 0.3 * Math.exp(-x * 60))) * Math.exp(-x * 28) * 0.6 + f.passar(ruido()) * Math.exp(-x * 17);
    p.por(ini + k, v * ganho);
  }
}

function chimbal(p: Pista, t0: number, ganho: number, aberto: boolean, pan: number): void {
  const ini = Math.round(t0 * TAXA);
  const n = Math.round((aberto ? 0.28 : 0.06) * TAXA);
  const f = new Filtro('pa', 7500);
  for (let k = 0; k < n; k++) {
    const x = k / TAXA;
    p.por(ini + k, f.passar(ruido()) * Math.exp(-x * (aberto ? 11 : 75)) * ganho, pan);
  }
}

/**
 * Tambor afinado (o atabaque do tamborzão, a zabumba do piseiro, o tom das viradas): pele com três modos de vibração (1; 1,59; 2,14)
 * e o tapa da mão (ruído médio) no começo.
 */
function tambor(p: Pista, t0: number, freq: number, ganho: number, pan = 0, queda = 9): void {
  const ini = Math.round(t0 * TAXA);
  const n = Math.round(0.4 * TAXA);
  const tapa = new Filtro('banda', 1800, 0.8);
  let f1 = 0;
  let f2 = 0;
  let f3 = 0;
  for (let k = 0; k < n; k++) {
    const x = k / TAXA;
    const sobe = 1 + 0.45 * Math.exp(-x * 35);
    f1 += (freq * sobe) / TAXA;
    f2 += (freq * 1.59 * sobe) / TAXA;
    f3 += (freq * 2.14 * sobe) / TAXA;
    const v =
      Math.sin(2 * Math.PI * f1) * Math.exp(-x * queda) +
      Math.sin(2 * Math.PI * f2) * Math.exp(-x * queda * 1.8) * 0.45 +
      Math.sin(2 * Math.PI * f3) * Math.exp(-x * queda * 2.6) * 0.25 +
      tapa.passar(ruido()) * Math.exp(-x * 90) * 1.6;
    p.por(ini + k, Math.tanh(v * 1.5) * ganho, pan);
  }
}

/** "Vozinha": um "ê"/"á"/"ô" curto sintetizado (pulso de glote + formantes), o recorte de voz robótico do funk. */
function vozinha(p: Pista, t0: number, dur: number, midi: number, ganho: number, vogal: 'a' | 'e' | 'o', pan: number): void {
  const ini = Math.round(t0 * TAXA);
  const n = Math.round((dur + 0.05) * TAXA);
  const formantes = { a: [800, 1200, 2600], e: [450, 2000, 2700], o: [500, 850, 2500] }[vogal];
  const fs = formantes.map((f, i) => new Filtro('banda', f, [6, 8, 10][i]));
  const f0 = hz(midi);
  for (let k = 0; k < n; k++) {
    const x = k / TAXA;
    const fase = f0 * x * (1 + 0.006 * Math.sin(2 * Math.PI * 6 * x));
    const glote = serra(fase) * 0.7 + pulso(fase, 0.18) * 0.3 + ruido() * 0.05;
    const v = fs[0]!.passar(glote) * 1 + fs[1]!.passar(glote) * 0.6 + fs[2]!.passar(glote) * 0.3;
    const env = Math.min(1, x / 0.008) * Math.min(1, Math.max(0, (dur + 0.05 - x) / 0.05));
    p.por(ini + k, v * env * ganho * 3, pan);
  }
}

/** Sirene de baile (o "uiu-uiu" antes do refrão): senoide que sobe e desce, com um pouco de saturação. */
function sirene(p: Pista, t0: number, dur: number, ganho: number): void {
  const ini = Math.round(t0 * TAXA);
  const n = Math.round(dur * TAXA);
  let fase = 0;
  for (let k = 0; k < n; k++) {
    const x = k / TAXA;
    fase += (900 + 450 * Math.sin(2 * Math.PI * 3.2 * x)) / TAXA;
    const env = Math.min(1, x / 0.03) * Math.min(1, (dur - x) / 0.08);
    p.por(ini + k, Math.tanh(Math.sin(2 * Math.PI * fase) * 2) * env * ganho, Math.sin(2 * Math.PI * 1.5 * x) * 0.5);
  }
}

/** Reverb (Freeverb simplificado: 4 pentes e 2 passa-tudo por lado), aplicado no envio. */
function reverb(entrada: Pista, tamanho: number): Pista {
  const saida = new Pista(entrada.n);
  for (const [lado, desvio] of [['l', 0], ['r', 23]] as const) {
    const x = entrada[lado];
    const y = saida[lado];
    const pentes = [1116, 1188, 1277, 1356].map((d) => ({ buf: new Float32Array(d + desvio), i: 0, baixa: 0 }));
    const passaTudo = [556, 441].map((d) => ({ buf: new Float32Array(d + desvio), i: 0 }));
    for (let k = 0; k < x.length; k++) {
      let v = 0;
      for (const c of pentes) {
        const atrasado = c.buf[c.i]!;
        c.baixa = atrasado * 0.7 + c.baixa * 0.3;
        c.buf[c.i] = x[k]! * 0.25 + c.baixa * tamanho;
        c.i = (c.i + 1) % c.buf.length;
        v += atrasado;
      }
      for (const a of passaTudo) {
        const atrasado = a.buf[a.i]!;
        a.buf[a.i] = v + atrasado * 0.5;
        a.i = (a.i + 1) % a.buf.length;
        v = atrasado - v;
      }
      y[k] = v;
    }
  }
  return saida;
}

/** Eco pingue-pongue (bate de um lado e volta do outro) no tempo da música. */
function eco(entrada: Pista, tempo: number, volta: number): Pista {
  const saida = new Pista(entrada.n);
  const d = Math.round(tempo * TAXA);
  for (let k = d; k < entrada.n; k++) {
    saida.l[k] = (entrada.r[k - d]! + saida.r[k - d]! * volta) * 0.6;
    saida.r[k] = (entrada.l[k - d]! + saida.l[k - d]! * volta) * 0.6;
  }
  return saida;
}

function cowbell(p: Pista, t0: number, ganho: number, pan: number): void {
  const ini = Math.round(t0 * TAXA);
  const n = Math.round(0.22 * TAXA);
  const f = new Filtro('banda', 820, 2.5);
  for (let k = 0; k < n; k++) {
    const x = k / TAXA;
    const v = pulso(587 * x, 0.5) + pulso(845 * x, 0.5);
    p.por(ini + k, f.passar(v) * Math.exp(-x * 14) * ganho * 1.4, pan);
  }
}

function aro(p: Pista, t0: number, ganho: number, pan: number): void {
  const ini = Math.round(t0 * TAXA);
  const n = Math.round(0.05 * TAXA);
  for (let k = 0; k < n; k++) {
    const x = k / TAXA;
    p.por(ini + k, (Math.sin(2 * Math.PI * 1750 * x) * 0.7 + ruido() * 0.3) * Math.exp(-x * 90) * ganho, pan);
  }
}

function ganza(p: Pista, t0: number, ganho: number, pan: number): void {
  const ini = Math.round(t0 * TAXA);
  const n = Math.round(0.09 * TAXA);
  const f = new Filtro('banda', 6500, 1.2);
  for (let k = 0; k < n; k++) {
    const x = k / TAXA;
    p.por(ini + k, f.passar(ruido()) * Math.min(1, x / 0.012) * Math.exp(-x * 40) * ganho * 2, pan);
  }
}

function prato(p: Pista, t0: number, ganho: number): void {
  const ini = Math.round(t0 * TAXA);
  const n = Math.round(1.6 * TAXA);
  const fl = new Filtro('pa', 4200);
  const fr = new Filtro('pa', 4300);
  for (let k = 0; k < n; k++) {
    const x = k / TAXA;
    const env = Math.exp(-x * 2.6) * ganho;
    if (ini + k < p.n) {
      p.l[ini + k]! += fl.passar(ruido()) * env;
      p.r[ini + k]! += fr.passar(ruido()) * env;
    }
  }
}

/** Subida de ruído (antes da virada), com o filtro abrindo. */
function subida(p: Pista, t0: number, dur: number, ganho: number): void {
  const ini = Math.round(t0 * TAXA);
  const n = Math.round(dur * TAXA);
  const f = new Filtro('banda', 400, 1.5);
  for (let k = 0; k < n; k++) {
    const x = k / n;
    if (k % 64 === 0) f.ajustar(400 + 7000 * x * x);
    p.por(ini + k, f.passar(ruido()) * x * x * ganho * 2.5);
  }
}

type Timbre = 'pluck' | 'sanfona' | 'beep' | 'metal' | 'teclado' | 'serra' | 'flauta' | 'sino';

/** Uma nota de melodia, no timbre pedido. */
function nota(p: Pista, t0: number, dur: number, midi: number, ganho: number, timbre: Timbre, pan: number): void {
  const ini = Math.round(t0 * TAXA);
  const solta = timbre === 'sanfona' || timbre === 'flauta' ? 0.06 : 0.12;
  const n = Math.round((dur + solta) * TAXA);
  const f0 = hz(midi);
  const fl = new Filtro('pb', 3000, timbre === 'metal' ? 2 : 0.9);
  const fr = new Filtro('pb', 3000, timbre === 'metal' ? 2 : 0.9);
  for (let k = 0; k < n; k++) {
    const x = k / TAXA;
    const fim = Math.min(1, Math.max(0, (dur + solta - x) / solta));
    let vl = 0;
    let vr = 0;
    let env = 1;
    let corte = 3000;
    switch (timbre) {
      case 'pluck':
        vl = serra(f0 * 1.004 * x) + serra(f0 * x) * 0.6;
        vr = serra(f0 * 0.996 * x) + serra(f0 * x) * 0.6;
        env = Math.exp(-x * 7);
        corte = 400 + 5200 * Math.exp(-x * 16);
        break;
      case 'sanfona': {
        // Fole: duas palhetas levemente desafinadas, com tremolo e vibrato.
        const vib = 1 + 0.004 * Math.sin(2 * Math.PI * 5.6 * x);
        vl = pulso(f0 * vib * 1.003 * x, 0.32) * 0.6 + serra(f0 * vib * x) * 0.5 + pulso(f0 * 2 * vib * x, 0.4) * 0.25;
        vr = pulso(f0 * vib * 0.997 * x, 0.32) * 0.6 + serra(f0 * vib * x) * 0.5 + pulso(f0 * 2 * vib * x, 0.4) * 0.25;
        env = Math.min(1, x / 0.015) * (0.85 + 0.15 * Math.sin(2 * Math.PI * 6.5 * x));
        corte = 2600;
        break;
      }
      case 'sino': {
        // O cowbell afinado do phonk: duas ondas quadradas na razão do 808 (1 : 1,48), saturadas, com o filtro fechando.
        vl = Math.tanh((pulso(f0 * x, 0.5) + pulso(f0 * 1.48 * x, 0.5)) * 1.5);
        vr = Math.tanh((pulso(f0 * 1.003 * x, 0.5) + pulso(f0 * 1.48 * 0.997 * x, 0.5)) * 1.5);
        env = Math.min(1, x / 0.002) * (Math.exp(-x * 9) * 0.8 + 0.2 * Math.exp(-x * 2));
        corte = 900 + 3500 * Math.exp(-x * 10);
        break;
      }
      case 'beep': {
        // O "pi" agudo do mandelão: onda quadrada com a afinação caindo um pouquinho.
        const f = f0 * (1 + 0.04 * Math.exp(-x * 30));
        vl = vr = pulso(f * x, 0.5) * 0.8;
        env = Math.exp(-x * 9);
        corte = 6000;
        break;
      }
      case 'metal': {
        // Naipe de metais curto (as "pancadas" do funk).
        vl = serra(f0 * 1.006 * x) + serra(f0 * 0.5 * x) * 0.4;
        vr = serra(f0 * 0.994 * x) + serra(f0 * 0.5 * x) * 0.4;
        env = Math.min(1, x / 0.01) * Math.exp(-x * 5);
        corte = 700 + 3800 * Math.min(1, x / 0.03) * Math.exp(-x * 8);
        break;
      }
      case 'teclado': {
        // Teclado de forró/eletrônico: harmônicos somados, com o ataque brilhante.
        const s = (h: number, a: number) => Math.sin(2 * Math.PI * f0 * h * x) * a;
        vl = vr = s(1, 1) + s(2, 0.5 * Math.exp(-x * 6)) + s(3, 0.3 * Math.exp(-x * 9)) + s(4, 0.18 * Math.exp(-x * 14));
        env = Math.exp(-x * 4);
        corte = 7000;
        break;
      }
      case 'flauta':
        vl = vr = Math.sin(2 * Math.PI * f0 * x * (1 + 0.003 * Math.sin(2 * Math.PI * 5 * x))) + ruido() * 0.04;
        env = Math.min(1, x / 0.03);
        corte = 5000;
        break;
      default:
        // Serra "supersaw" da rave.
        for (const d of [-0.012, -0.005, 0.005, 0.012]) {
          vl += serra(f0 * (1 + d) * x + d * 13);
          vr += serra(f0 * (1 - d) * x + d * 7);
        }
        vl *= 0.4;
        vr *= 0.4;
        env = Math.min(1, x / 0.005) * Math.exp(-x * 2.5);
        corte = 1200 + 4000 * Math.exp(-x * 6);
    }
    if (k % 32 === 0) {
      fl.ajustar(corte);
      fr.ajustar(corte);
    }
    const a = env * fim * ganho;
    if (ini + k < p.n) {
      p.l[ini + k]! += fl.passar(vl) * a * Math.min(1, 1 - pan);
      p.r[ini + k]! += fr.passar(vr) * a * Math.min(1, 1 + pan);
    }
  }
}

/** Acorde curto (stab) ou de fundo (pad). */
function acorde(p: Pista, t0: number, dur: number, notas: number[], ganho: number, tipo: 'stab' | 'pad' | 'orgao'): void {
  for (const [i, m] of notas.entries()) {
    const ini = Math.round(t0 * TAXA);
    const n = Math.round((dur + 0.08) * TAXA);
    const f0 = hz(m);
    const filtro = new Filtro('pb', tipo === 'pad' ? 1400 : 2500);
    const pan = (i - (notas.length - 1) / 2) * 0.35;
    for (let k = 0; k < n; k++) {
      const x = k / TAXA;
      let v: number;
      let env: number;
      if (tipo === 'pad') {
        v = serra(f0 * 1.004 * x) * 0.5 + serra(f0 * 0.996 * x) * 0.5;
        env = Math.min(1, x / 0.12) * Math.min(1, Math.max(0, (dur + 0.08 - x) / 0.2));
      } else if (tipo === 'orgao') {
        v = Math.sin(2 * Math.PI * f0 * x) + Math.sin(4 * Math.PI * f0 * x) * 0.4 + Math.sin(6 * Math.PI * f0 * x) * 0.2;
        env = Math.min(1, x / 0.005) * Math.min(1, Math.max(0, (dur + 0.02 - x) / 0.02));
      } else {
        v = serra(f0 * 1.007 * x) * 0.5 + serra(f0 * 0.993 * x) * 0.5;
        env = Math.min(1, x / 0.004) * Math.exp(-x * 9);
      }
      p.por(ini + k, filtro.passar(v) * env * ganho, pan);
    }
  }
}

// ---------------------------------------------------------------- os gêneros

/** 16 casas por compasso: x = batida, o = fraquinha, . = nada. */
interface Genero {
  bpm: [number, number];
  /** Quantos compassos dura cada acorde. */
  compassosPorAcorde: number;
  bumbo: string[];
  caixa: string[];
  chimbal: string[];
  /** O tamborzão / zabumba / percussão afinada (vazio = não tem). */
  tambor: string[];
  grave: Array<'808' | 'contratempo' | 'segue' | 'nenhum'>;
  timbres: Timbre[];
  ritmoDaMelodia: string[];
  acordes: Array<'stab' | 'pad' | 'orgao' | 'nenhum'>;
  extras: Array<'cowbell' | 'aro' | 'ganza' | 'palma2'>;
  balanco: [number, number];
  bumboOpcoes: { grave: number; agudo: number; queda: number; clique: number };
  caixaEhPalma: boolean;
}

const GENEROS: Record<GeneroDoBatidao, Genero> = {
  funk: {
    // Tamborzão (130 BPM): bumbo no 1 e no 3, um logo depois do 3 (o empurrão do surdo) e uma puxada no fim; palma no 2 e no 4;
    // atabaque nos "e-a" entre os tempos (a síncope que faz o balanço); chimbal em colcheias.
    bpm: [128, 132],
    compassosPorAcorde: 2,
    bumbo: ['x.......x.x...x.', 'x.......x.x..x..', 'x..x....x.x...x.', 'x.....x.x.x...x.'],
    caixa: ['....x.......x...', '....x.......x..o', '....x..o....x...'],
    chimbal: ['x.x.x.x.x.x.x.x.', 'x.x.x.x.x.x.x.xx', 'xxx.xxx.xxx.xxx.'],
    tambor: ['...x..x....x..x.', '..xx..x...xx..x.', '...x..xx...x..x.', '.x.x..x..x.x..x.'],
    grave: ['808'],
    timbres: ['metal', 'beep', 'sino', 'flauta'],
    ritmoDaMelodia: ['x..x..x.....x...', 'x.....x...x..x..', 'x..x..x.x.......', '..x..x..x..x....'],
    acordes: ['stab', 'nenhum', 'nenhum'],
    extras: ['aro', 'cowbell', 'ganza'],
    balanco: [0.03, 0.08],
    bumboOpcoes: { grave: 48, agudo: 160, queda: 7, clique: 0.45 },
    caixaEhPalma: true,
  },
  phonk: {
    // Phonk brasileiro (o "funk de academia/drift" que domina os Reels): tamborzão rápido, 808 estourado e a melodia no cowbell.
    bpm: [140, 156],
    compassosPorAcorde: 2,
    bumbo: ['x.......x.x...x.', 'x..x....x.x.....', 'x.....x...x...x.'],
    caixa: ['....x.......x...'],
    chimbal: ['x.x.x.x.x.x.x.x.', 'xxxxxxxxxxxxxxxx', 'x.xxx.xxx.xxx.xx'],
    tambor: ['...x..x....x..x.', '..x..x....x..x..'],
    grave: ['808'],
    timbres: ['sino', 'sino', 'sino', 'beep'],
    ritmoDaMelodia: ['x.xx.x.xx.x.x...', 'x..x..x.x..x..x.', 'xx.x.xx.xx.x.x..', 'x.x.x..x.x.x..x.'],
    acordes: ['nenhum', 'pad'],
    extras: ['aro', 'palma2'],
    balanco: [0, 0.03],
    bumboOpcoes: { grave: 46, agudo: 170, queda: 6, clique: 0.5 },
    caixaEhPalma: true,
  },
  mandelao: {
    bpm: [128, 132],
    compassosPorAcorde: 4,
    bumbo: ['x..x..x...x.x...', 'x.....x.x.....x.', 'x..x....x..x....'],
    caixa: ['....x.......x...', '....x.......x.x.'],
    chimbal: ['................', '..x...x...x...x.', 'x...x...x...x...'],
    tambor: ['...x......x.....', 'x..x......x..x..', '...x..x...x.....'],
    grave: ['808'],
    timbres: ['beep', 'beep', 'metal', 'teclado'],
    ritmoDaMelodia: ['x.x...x.x...x...', 'xx..x...xx..x...', 'x...x.x.x...x.x.', 'x.x.x...........'],
    acordes: ['nenhum', 'nenhum', 'stab'],
    extras: ['aro', 'cowbell'],
    balanco: [0, 0.04],
    bumboOpcoes: { grave: 44, agudo: 170, queda: 5, clique: 0.5 },
    caixaEhPalma: true,
  },
  brega: {
    bpm: [158, 170],
    compassosPorAcorde: 2,
    bumbo: ['x..x..x.x..x..x.', 'x..x....x..x....', 'x..x..x.x.x.....'],
    caixa: ['....x..x....x..x', '....x.......x.x.', '...x..x....x..x.'],
    chimbal: ['x.x.x.x.x.x.x.x.', '..x...x...x...x.'],
    tambor: ['', '..x.......x.....'],
    grave: ['808', 'segue'],
    timbres: ['teclado', 'pluck', 'metal', 'sanfona'],
    ritmoDaMelodia: ['x.x.x...x.x.x...', 'x..x..x.x.......', 'x...x...x.x.x...'],
    acordes: ['orgao', 'stab', 'pad'],
    extras: ['palma2', 'aro', 'ganza'],
    balanco: [0, 0.05],
    bumboOpcoes: { grave: 50, agudo: 160, queda: 8, clique: 0.3 },
    caixaEhPalma: false,
  },
  eletrofunk: {
    bpm: [124, 128],
    compassosPorAcorde: 1,
    bumbo: ['x...x...x...x...'],
    caixa: ['....x.......x...', '....x.......x..o'],
    chimbal: ['..x...x...x...x.', 'x.x.x.x.x.x.x.x.'],
    tambor: ['', '...x..x...x..x..', 'x..x..x...x..x..'],
    grave: ['contratempo', 'contratempo', '808'],
    timbres: ['serra', 'pluck', 'metal', 'beep'],
    ritmoDaMelodia: ['x..x..x...x..x..', '..x..x..x.....x.', 'x.x...x...x.x...'],
    acordes: ['stab', 'pad', 'stab'],
    extras: ['ganza', 'aro', 'palma2'],
    balanco: [0, 0.03],
    bumboOpcoes: { grave: 52, agudo: 140, queda: 9, clique: 0.25 },
    caixaEhPalma: true,
  },
  piseiro: {
    bpm: [146, 156],
    compassosPorAcorde: 2,
    bumbo: ['x...x...x...x...', 'x.....x.x...x...'],
    caixa: ['....x.......x...', '..x...x...x...x.'],
    chimbal: ['xxxxxxxxxxxxxxxx', 'x.xxx.xxx.xxx.xx', 'x.x.x.x.x.x.x.x.'],
    tambor: ['x..x..x.x..x..x.', 'x.....x.x.....x.'],
    grave: ['segue', 'contratempo'],
    timbres: ['sanfona', 'sanfona', 'teclado', 'flauta'],
    ritmoDaMelodia: ['x.x.x.x.x...x.x.', 'xxx.x...x.x.x...', 'x.xx.xx.x.......', 'x...x.x.x.x.x...'],
    acordes: ['orgao', 'pad'],
    extras: ['ganza', 'aro', 'cowbell'],
    balanco: [0.02, 0.08],
    bumboOpcoes: { grave: 55, agudo: 130, queda: 10, clique: 0.2 },
    caixaEhPalma: false,
  },
  dembow: {
    bpm: [94, 100],
    compassosPorAcorde: 1,
    bumbo: ['x...x...x...x...'],
    caixa: ['...x..x....x..x.', '...x..x.x..x..x.'],
    chimbal: ['x.x.x.x.x.x.x.x.', 'x.xxx.x.x.xxx.x.'],
    tambor: ['', '......x.......x.'],
    grave: ['808', 'segue'],
    timbres: ['pluck', 'flauta', 'teclado', 'beep'],
    ritmoDaMelodia: ['x..x..x.x..x....', '...x..x....x..x.', 'x.x...x.x.x.....'],
    acordes: ['pad', 'stab', 'orgao'],
    extras: ['aro', 'ganza', 'cowbell'],
    balanco: [0.02, 0.07],
    bumboOpcoes: { grave: 50, agudo: 140, queda: 7, clique: 0.25 },
    caixaEhPalma: false,
  },
  trap: {
    bpm: [138, 146],
    compassosPorAcorde: 2,
    bumbo: ['x.........x.....', 'x......x..x.....', 'x.....x...x..x..'],
    caixa: ['........x.......', '........x......o'],
    chimbal: ['x.x.x.x.x.x.x.x.', 'xxxxx.x.xxxxx.x.', 'x.xxx.x.x.x.xxxx'],
    tambor: ['', ''],
    grave: ['808'],
    timbres: ['flauta', 'pluck', 'teclado', 'beep'],
    ritmoDaMelodia: ['x...x...x.x.....', 'x.....x...x.....', 'x..x..x...x..x..'],
    acordes: ['pad', 'nenhum'],
    extras: ['aro', 'palma2'],
    balanco: [0, 0.03],
    bumboOpcoes: { grave: 46, agudo: 150, queda: 6, clique: 0.3 },
    caixaEhPalma: true,
  },
  rave: {
    bpm: [128, 134],
    compassosPorAcorde: 1,
    bumbo: ['x...x...x...x...', 'x...x...x...x..x'],
    caixa: ['....x.......x...'],
    chimbal: ['..x...x...x...x.', 'x.xxx.xxx.xxx.xx'],
    tambor: ['', '...x..x...x..x..'],
    grave: ['contratempo', 'segue'],
    timbres: ['serra', 'serra', 'beep', 'metal'],
    ritmoDaMelodia: ['x..x..x...x..x..', 'x.x.x.x.x.x.x...', '..x..x..x..x..x.'],
    acordes: ['stab', 'pad'],
    extras: ['ganza', 'palma2'],
    balanco: [0, 0.02],
    bumboOpcoes: { grave: 50, agudo: 160, queda: 8, clique: 0.3 },
    caixaEhPalma: true,
  },
};

/** Escala menor natural (as músicas de batidão quase sempre são menores) e as sequências de graus que mais aparecem. */
const MENOR = [0, 2, 3, 5, 7, 8, 10];
const PROGRESSOES = [
  [0, 5, 2, 6],
  [0, 6, 5, 6],
  [0, 3, 4, 0],
  [0, 5, 3, 4],
  [0, 0, 5, 6],
  [0, 3, 5, 4],
  [0, 6, 0, 5],
  [0, 2, 3, 4],
];
/** O semitom de um grau da escala (graus acima de 6 sobem oitava). */
const grau = (g: number) => MENOR[((g % 7) + 7) % 7]! + 12 * Math.floor(g / 7);

/** Liga ou desliga casas ao acaso: a mesma levada, mas um pouquinho diferente em cada trilha. */
function mexer(r: Sorteio, padrao: string, chance: number, proteger = [0]): string {
  return [...padrao]
    .map((c, i) => {
      if (proteger.includes(i) || r() > chance) return c;
      return c === '.' ? (r() < 0.5 ? 'o' : '.') : r() < 0.6 ? c : '.';
    })
    .join('');
}

export interface Batidao {
  wav: Buffer;
  genero: GeneroDoBatidao;
  bpm: number;
  /** Um resumo do que saiu (para o log). */
  descricao: string;
}

/**
 * Cria a trilha. `semente` decide tudo (a mesma semente dá a mesma música); `genero` força um estilo (senão, sorteia).
 * `segundos` é o tamanho do arquivo: a música termina com um fade curto.
 */
export function gerarBatidao(semente: string, segundos: number, genero?: GeneroDoBatidao): Batidao {
  const r = sorteador(semente);
  estadoDoRuido = hash(`${semente}:ruido`) || 7;
  const nome = genero ?? um(r, GENEROS_DO_BATIDAO);
  const g = GENEROS[nome];
  const bpm = Math.round(entre(r, g.bpm[0], g.bpm[1]));
  const semi = 60 / bpm / 4;
  const compasso = semi * 16;
  const total = Math.round(segundos * TAXA);
  const bateria = new Pista(total);
  const musica = new Pista(total);
  const graves = new Pista(total);
  const palmas = new Pista(total); // palmas e caixas: também vão para o reverb
  const lead = new Pista(total); // melodia e vozinha: também vão para o eco e o reverb

  // Tom (de Fá# a Mi, para o grave ficar no peito), sequência de acordes, levadas e timbres.
  const tom = 30 + Math.floor(r() * 11); // nota MIDI da tônica do grave (Fá#1..Mi2)
  const progressao = um(r, PROGRESSOES);
  const bumboBase = um(r, g.bumbo);
  const padBumbo = mexer(r, bumboBase, 0.08, [0, 4, 8, 12].filter((i) => bumboBase[i] === 'x'));
  const padCaixa = um(r, g.caixa);
  const padChimbal = mexer(r, um(r, g.chimbal), 0.12);
  const padTambor = g.tambor.length ? mexer(r, um(r, g.tambor), 0.1) : '';
  const tipoDoGrave = um(r, g.grave);
  const timbre = um(r, g.timbres);
  const tipoDoAcorde = um(r, g.acordes);
  const extras = g.extras.filter(() => r() < 0.55);
  const balanco = entre(r, g.balanco[0], g.balanco[1]);
  const afinacaoDoTambor = entre(r, 150, 260);
  const oitavaDaMelodia = timbre === 'beep' ? 84 : timbre === 'flauta' ? 74 : 72;
  const bumboOp = { ...g.bumboOpcoes, grave: g.bumboOpcoes.grave * entre(r, 0.92, 1.08) };
  const sujeira = entre(r, 1.5, nome === 'mandelao' ? 6 : 3.5);
  // Funk, mandelão e phonk são "secos, duros e na cara": grave estourado, quase sem reverb e o master cortado no talo.
  const seco = nome === 'funk' || nome === 'mandelao' || nome === 'phonk';
  const comSirene = (nome === 'funk' || nome === 'mandelao') && r() < 0.5;
  const padExtra = extras.map((e) => ({ e, p: mexer(r, e === 'cowbell' ? '..x...x...x...x.' : e === 'ganza' ? 'xxxxxxxxxxxxxxxx' : e === 'aro' ? '...x..x....x..x.' : '......x.......x.', 0.15) }));

  // Melodia: um riff de 1 compasso (graus relativos ao acorde), que gruda no ouvido de tanto repetir: o 2º compasso repete com o
  // final trocado (pergunta e resposta). Na segunda metade da frase entra outro riff ou o mesmo subindo.
  const riff = (rt: string): number[] => {
    let atual = um(r, [0, 2, 4, 7]);
    return [...rt].map((c, i) => {
      if (c !== 'x') return NaN;
      if (i > 0) atual = Math.max(-3, Math.min(9, r() < 0.55 ? um(r, [0, 2, 4, 7]) : atual + um(r, [-2, -1, 1, 2])));
      return atual;
    });
  };
  const resposta = (linha: number[]): number[] => {
    const nova = [...linha];
    const notas = nova.map((n, i) => (Number.isNaN(n) ? -1 : i)).filter((i) => i >= 0);
    for (const i of notas.slice(-2)) nova[i] = um(r, [0, 2, 4, -1, 7]);
    return nova;
  };
  const riffA = riff(um(r, g.ritmoDaMelodia));
  const motivoA = [riffA, resposta(riffA)];
  const riffB = r() < 0.5 ? riff(um(r, g.ritmoDaMelodia)) : riffA.map((n) => (Number.isNaN(n) ? n : n + 2));
  const motivoB = [riffB, resposta(riffB)];
  const dobrar = timbre === 'pluck' || timbre === 'metal' || timbre === 'serra' || timbre === 'teclado';
  const vozinhaAtiva = (nome === 'funk' || nome === 'mandelao' || nome === 'phonk' || nome === 'brega' || nome === 'eletrofunk') && r() < 0.65;
  const vogais = [um(r, ['a', 'e', 'o'] as const), um(r, ['a', 'e', 'o'] as const)];
  const ritmoDaVozinha = um(r, ['x..x..x.........', 'x.x.....x.x.....', '......x..x..x...', 'x..x............']);
  const respostaNoFim = r() < 0.6;

  const quando = (b: number, s: number) => b * compasso + s * semi + (s % 2 === 1 ? balanco * semi : 0);
  const compassos = Math.ceil(segundos / compasso) + 1;
  const batidasDoBumbo: number[] = [];

  for (let b = 0; b < compassos; b++) {
    const frase = b % 8;
    const segundaMetade = frase >= 4;
    const ultimoDaFrase = frase === 7;
    const virada = ultimoDaFrase || (frase === 3 && r() < 0.5);
    const indiceDoAcorde = Math.floor(b / g.compassosPorAcorde) % progressao.length;
    const raiz = progressao[indiceDoAcorde]!;
    const notasDoAcorde = [raiz, raiz + 2, raiz + 4].map((x) => 48 + (tom % 12) + grau(x));
    const temProxima = (b + 1) * compasso < segundos;

    // Último compasso da frase: tira o bumbo no fim (respiro), sobe o ruído e, no compasso seguinte, prato.
    for (let s = 0; s < 16; s++) {
      const t = quando(b, s);
      if (t >= segundos) break;
      const corte = ultimoDaFrase && temProxima && s >= 12;
      const cb = padBumbo[s];
      if (!corte && (cb === 'x' || cb === 'o')) {
        bumbo(bateria, t, cb === 'x' ? 0.95 : 0.55, bumboOp);
        batidasDoBumbo.push(t);
      }
      const cc = virada && s >= 12 ? 'x' : padCaixa[s];
      if (cc === 'x' || cc === 'o') {
        const forca = cc === 'x' ? (virada && s >= 12 ? 0.25 + (s - 12) * 0.1 : 0.55) : 0.22;
        if (g.caixaEhPalma) palma(palmas, t, forca, 0);
        else caixa(palmas, t, forca, 190 + (virada && s >= 12 ? (s - 12) * 25 : 0));
      }
      const ch = padChimbal[s];
      if (ch === 'x' || ch === 'o') {
        const rolo = nome === 'trap' && segundaMetade && s % 4 === 3 && r() < 0.5;
        if (rolo) for (let k = 0; k < 3; k++) chimbal(bateria, t + (k * semi) / 3, 0.18, false, 0.25);
        else chimbal(bateria, t, (ch === 'x' ? 0.2 : 0.11) * (s % 2 ? 1 : 0.75), nome === 'eletrofunk' || nome === 'rave' ? s % 4 === 2 : false, 0.25);
      }
      const ct = padTambor[s];
      if (ct === 'x' || ct === 'o') {
        const varia = nome === 'piseiro' ? (s % 4 === 0 ? 0.55 : 1) : 1 + ((s * 7) % 3) * 0.12;
        tambor(bateria, t, afinacaoDoTambor * varia, (ct === 'x' ? 0.42 : 0.24) * (seco ? 1.35 : 1), s % 3 === 0 ? -0.3 : 0.3, nome === 'piseiro' ? 7 : 11);
      }
      if (segundaMetade || b === 0 || nome !== 'trap') {
        for (const { e, p } of padExtra) {
          if (p[s] !== 'x' && p[s] !== 'o') continue;
          const forca = p[s] === 'x' ? 1 : 0.6;
          if (e === 'cowbell') cowbell(bateria, t, 0.16 * forca, 0.4);
          else if (e === 'ganza') ganza(bateria, t, 0.06 * forca * (s % 2 ? 1 : 0.6), -0.35);
          else if (e === 'aro') aro(bateria, t, 0.16 * forca, -0.4);
          else palma(palmas, t, 0.18 * forca, 0.45);
        }
      }
      // Virada de tambor no fim da frase (funk e piseiro).
      if (virada && s >= 12 && (nome === 'funk' || nome === 'piseiro' || nome === 'brega')) tambor(bateria, t, afinacaoDoTambor * (1.5 - (s - 12) * 0.12), 0.3, (s - 13.5) / 3);
    }
    if (ultimoDaFrase && temProxima) subida(musica, quando(b, 8), compasso / 2, 0.16);
    if (frase === 0 && b > 0) prato(bateria, quando(b, 0), seco ? 0.12 : 0.22);
    if (comSirene && frase === 0 && b > 0 && b % 16 === 8) sirene(musica, quando(b, 0), compasso / 2, 0.07);

    // Grave.
    const raizDoGrave = tom + grau(raiz) - (grau(raiz) > 7 ? 12 : 0);
    if (tipoDoGrave === '808') {
      const golpes = [...padBumbo].map((c, s) => (c === 'x' ? s : -1)).filter((s) => s >= 0);
      golpes.forEach((s, i) => {
        if (ultimoDaFrase && s >= 12) return;
        const prox = golpes[i + 1] ?? 16;
        const desliza = (nome === 'trap' || nome === 'phonk') && i === golpes.length - 1 && r() < 0.5 ? hz(raizDoGrave + 12) : undefined;
        grave808(graves, quando(b, s), (prox - s) * semi * 0.95, hz(raizDoGrave), 0.55, { sujeira, estourado: seco, ...(desliza ? { de: desliza } : {}) });
      });
    } else if (tipoDoGrave === 'contratempo') {
      for (let s = 2; s < 16; s += 4) if (!(ultimoDaFrase && s >= 12)) nota(graves, quando(b, s), semi * 1.5, raizDoGrave + 12, 0.5, 'metal', 0);
      grave808(graves, quando(b, 0), semi * 1.6, hz(raizDoGrave), 0.3, { sujeira: 1.2 });
    } else if (tipoDoGrave === 'segue') {
      for (const s of [...padBumbo].map((c, s) => (c === 'x' ? s : -1)).filter((s) => s >= 0)) {
        if (ultimoDaFrase && s >= 12) continue;
        nota(graves, quando(b, s), semi * 1.8, raizDoGrave + 12, 0.45, 'teclado', 0);
        grave808(graves, quando(b, s), semi * 1.8, hz(raizDoGrave), 0.35, { sujeira: 1.5 });
      }
    }

    // Acordes.
    if (tipoDoAcorde === 'pad') acorde(musica, quando(b, 0), compasso, notasDoAcorde, 0.07, 'pad');
    else if (tipoDoAcorde === 'stab') for (const s of [0, 3, 6, 10]) acorde(musica, quando(b, s), semi, notasDoAcorde.map((m) => m + 12), 0.11, 'stab');
    else if (tipoDoAcorde === 'orgao') for (const s of [2, 6, 10, 14]) acorde(musica, quando(b, s), semi * 0.9, notasDoAcorde.map((m) => m + 12), 0.065, 'orgao');

    // Melodia (com a resposta uma oitava acima no fim da frase, às vezes).
    const mot = segundaMetade ? motivoB : motivoA;
    const linha = mot[b % 2]!;
    const subirOitava = respostaNoFim && ultimoDaFrase ? 12 : 0;
    for (let s = 0; s < 16; s++) {
      const n = linha[s]!;
      if (Number.isNaN(n)) continue;
      let dur = 1;
      while (s + dur < 16 && Number.isNaN(linha[s + dur]!) && dur < 4) dur++;
      const midi = oitavaDaMelodia + (tom % 12) + grau(raiz + n) - 12 * (grau(raiz + n) > 14 ? 1 : 0) + subirOitava;
      const ganho = 2.5 * (timbre === 'serra' ? 0.09 : timbre === 'beep' ? 0.07 : timbre === 'sanfona' ? 0.1 : 0.13);
      nota(lead, quando(b, s), semi * dur * (timbre === 'beep' ? 0.5 : 0.9), midi, ganho, timbre, timbre === 'beep' ? 0.15 : 0);
      if (dobrar) nota(lead, quando(b, s), semi * dur * 0.9, midi - 12, ganho * 0.45, timbre, 0);
    }
    // Vozinha nos compassos 3-4 e 7-8 da frase.
    if (vozinhaAtiva && (frase % 4 >= 2)) {
      for (let s = 0; s < 16; s++) {
        if (ritmoDaVozinha[s] !== 'x' || (ultimoDaFrase && s >= 12)) continue;
        vozinha(lead, quando(b, s), semi * 1.5, 60 + (tom % 12) + grau(raiz), 0.09, vogais[s % 2]!, s % 4 === 0 ? -0.2 : 0.2);
      }
    }
  }

  // Mixagem: o resto "respira" a cada bumbo (sidechain), soma, satura de leve e nivela o volume.
  const respiro = new Float32Array(total).fill(1);
  const fundo = nome === 'eletrofunk' || nome === 'rave' ? 0.55 : 0.35;
  for (const t of batidasDoBumbo) {
    const ini = Math.round(t * TAXA);
    const n = Math.round(0.25 * TAXA);
    for (let k = 0; k < n && ini + k < total; k++) respiro[ini + k] = Math.min(respiro[ini + k]!, 1 - fundo * Math.exp((-k / TAXA) * 14));
  }
  // Envios: palmas e melodia ganham reverb; a melodia, eco no tempo (colcheia pontuada).
  const envio = new Pista(total);
  for (let i = 0; i < total; i++) {
    envio.l[i] = palmas.l[i]! * 0.5 + lead.l[i]! * 0.35 + musica.l[i]! * 0.3;
    envio.r[i] = palmas.r[i]! * 0.5 + lead.r[i]! * 0.35 + musica.r[i]! * 0.3;
  }
  const sala = reverb(envio, nome === 'trap' || nome === 'rave' ? 0.84 : 0.72);
  const repeticao = eco(lead, semi * 3, 0.35);
  const quantoDeSala = seco ? 0.06 : nome === 'brega' ? 0.12 : 0.22;
  const quantoDeEco = seco ? 0 : 0.3;
  const corteGrave = new Filtro('pa', 30);
  const corteGraveR = new Filtro('pa', 30);
  const L = new Float32Array(total);
  const R = new Float32Array(total);
  for (let i = 0; i < total; i++) {
    const rs = respiro[i]!;
    const musL = (musica.l[i]! + lead.l[i]! + repeticao.l[i]! * quantoDeEco + sala.l[i]! * quantoDeSala) * rs;
    const musR = (musica.r[i]! + lead.r[i]! + repeticao.r[i]! * quantoDeEco + sala.r[i]! * quantoDeSala) * rs;
    L[i] = corteGrave.passar(bateria.l[i]! + palmas.l[i]! + graves.l[i]! * (0.65 + 0.35 * rs) + musL);
    R[i] = corteGraveR.passar(bateria.r[i]! + palmas.r[i]! + graves.r[i]! * (0.65 + 0.35 * rs) + musR);
  }
  // Masterização: compressor de barramento (cola tudo), ganho até o volume alvo e limitador com antecipação (sem estourar e sem
  // distorcer). Alvo perto de -10 LUFS: alto como música de verdade; o Remotion ainda abaixa por baixo dos efeitos.
  {
    let env = 0;
    const ataque = Math.exp(-1 / (0.01 * TAXA));
    const solta = Math.exp(-1 / (0.15 * TAXA));
    for (let i = 0; i < total; i++) {
      const nivel = Math.max(Math.abs(L[i]!), Math.abs(R[i]!));
      env = nivel > env ? ataque * env + (1 - ataque) * nivel : solta * env + (1 - solta) * nivel;
      const limiar = 0.35;
      const g = env > limiar ? (limiar + (env - limiar) / 3) / env : 1;
      L[i] = L[i]! * g;
      R[i] = R[i]! * g;
    }
  }
  if (seco) {
    // Clipe do master: corta os picos antes do limitador (o som "estourado de baile"), deixando tudo mais alto e na cara.
    let pico = 0;
    for (let i = 0; i < total; i++) pico = Math.max(pico, Math.abs(L[i]!), Math.abs(R[i]!));
    const corte = pico * 0.5;
    for (let i = 0; i < total; i++) {
      L[i] = corte * Math.tanh(L[i]! / corte);
      R[i] = corte * Math.tanh(R[i]! / corte);
    }
  }
  const teto = 0.8; // -2 dBFS (sobra para o pico entre amostras)
  const limitar = (ganho: number): { l: Float32Array; r: Float32Array; rms: number } => {
    const pedido = new Float32Array(total);
    for (let i = 0; i < total; i++) pedido[i] = Math.min(1, teto / Math.max(1e-6, Math.abs(L[i]! * ganho), Math.abs(R[i]! * ganho)));
    const antes = Math.round(0.002 * TAXA);
    const passo = 1 / antes;
    for (let i = total - 2; i >= 0; i--) pedido[i] = Math.min(pedido[i]!, pedido[i + 1]! + passo); // desce antes do pico
    const volta = 1 / (0.08 * TAXA);
    for (let i = 1; i < total; i++) pedido[i] = Math.min(pedido[i]!, pedido[i - 1]! + volta); // sobe devagar depois
    const l = new Float32Array(total);
    const rr = new Float32Array(total);
    let soma = 0;
    for (let i = 0; i < total; i++) {
      l[i] = L[i]! * ganho * pedido[i]!;
      rr[i] = R[i]! * ganho * pedido[i]!;
      soma += l[i]! * l[i]! + rr[i]! * rr[i]!;
    }
    return { l, r: rr, rms: Math.sqrt(soma / (2 * total)) };
  };
  let somaBruta = 0;
  for (let i = 0; i < total; i++) somaBruta += L[i]! * L[i]! + R[i]! * R[i]!;
  const alvo = 10 ** ((seco ? -11.5 : -12) / 20);
  let ganhoFinal = alvo / (Math.sqrt(somaBruta / (2 * total)) || 1);
  let pronto = limitar(ganhoFinal);
  for (let tentativa = 0; tentativa < 2; tentativa++) {
    ganhoFinal *= Math.min(2, alvo / (pronto.rms || alvo));
    pronto = limitar(ganhoFinal);
  }
  const fade = Math.min(1, segundos / 5);
  const dados = Buffer.alloc(total * 4);
  for (let i = 0; i < total; i++) {
    const t = i / TAXA;
    const env = Math.min(1, t / 0.005, (segundos - t) / fade);
    dados.writeInt16LE(Math.round(Math.max(-1, Math.min(1, pronto.l[i]! * env)) * 32767), i * 4);
    dados.writeInt16LE(Math.round(Math.max(-1, Math.min(1, pronto.r[i]! * env)) * 32767), i * 4 + 2);
  }
  const notas = ['Dó', 'Dó#', 'Ré', 'Ré#', 'Mi', 'Fá', 'Fá#', 'Sol', 'Sol#', 'Lá', 'Lá#', 'Si'];
  return {
    wav: empacotarWav(dados),
    genero: nome,
    bpm,
    descricao: `${nome} ${bpm} BPM em ${notas[tom % 12]} menor, ${timbre}, grave ${tipoDoGrave}, acordes ${tipoDoAcorde}${vozinhaAtiva ? ', vozinha' : ''}${extras.length ? `, ${extras.join('/')}` : ''}`,
  };
}
