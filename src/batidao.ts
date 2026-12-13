/**
 * "Batidão" dos Reels: trilhas dançantes (funk, mandelão, brega funk, eletrofunk, piseiro, dembow, trap e rave) criadas aqui mesmo,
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
export const GENEROS_DO_BATIDAO = ['funk', 'mandelao', 'brega', 'eletrofunk', 'piseiro', 'dembow', 'trap', 'rave'] as const;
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
  const n = Math.round(0.45 * TAXA);
  let fase = 0;
  for (let k = 0; k < n; k++) {
    const x = k / TAXA;
    const f = o.grave + (o.agudo - o.grave) * Math.exp(-x * 38);
    fase += f / TAXA;
    const v = Math.sin(2 * Math.PI * fase) * Math.exp(-x * o.queda) + ruido() * Math.exp(-x * 500) * o.clique;
    p.por(ini + k, Math.tanh(v * 1.6) * ganho);
  }
}

/** Grave tipo 808: nota longa, com um soquinho de afinação no começo, deslizando de outra nota quando pede, saturado. */
function grave808(p: Pista, t0: number, dur: number, freq: number, ganho: number, o: { sujeira: number; de?: number }): void {
  const ini = Math.round(t0 * TAXA);
  const n = Math.round((dur + 0.04) * TAXA);
  let fase = 0;
  for (let k = 0; k < n; k++) {
    const x = k / TAXA;
    const alvo = o.de && x < 0.09 ? o.de + (freq - o.de) * (x / 0.09) : freq;
    const f = alvo * (1 + 0.9 * Math.exp(-x * 45));
    fase += f / TAXA;
    const env = Math.min(1, x / 0.003) * Math.exp(-x * 1.1) * Math.min(1, Math.max(0, (dur + 0.04 - x) / 0.04));
    const s = Math.sin(2 * Math.PI * fase);
    p.por(ini + k, (Math.tanh(s * o.sujeira) / Math.tanh(o.sujeira)) * env * ganho);
  }
}

/** Palma: três estalos de ruído filtrado, bem juntinhos, e a cauda. */
function palma(p: Pista, t0: number, ganho: number, pan = 0): void {
  const ini = Math.round(t0 * TAXA);
  const n = Math.round(0.3 * TAXA);
  const f = new Filtro('banda', 1300, 1.1);
  for (let k = 0; k < n; k++) {
    const x = k / TAXA;
    const estalo = x < 0.03 ? Math.exp(-((x % 0.01) * 300)) : Math.exp(-(x - 0.03) * 16);
    p.por(ini + k, f.passar(ruido()) * estalo * ganho * 2.2, pan);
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

/** Tambor afinado (o "tum" do tamborzão, a zabumba do piseiro, o tom das viradas). */
function tambor(p: Pista, t0: number, freq: number, ganho: number, pan = 0, queda = 9): void {
  const ini = Math.round(t0 * TAXA);
  const n = Math.round(0.35 * TAXA);
  let fase = 0;
  for (let k = 0; k < n; k++) {
    const x = k / TAXA;
    fase += (freq * (1 + 0.7 * Math.exp(-x * 30))) / TAXA;
    const v = Math.sin(2 * Math.PI * fase) * Math.exp(-x * queda) + ruido() * Math.exp(-x * 220) * 0.3;
    p.por(ini + k, Math.tanh(v * 1.4) * ganho, pan);
  }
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

type Timbre = 'pluck' | 'sanfona' | 'beep' | 'metal' | 'teclado' | 'serra' | 'flauta';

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
    bpm: [128, 134],
    compassosPorAcorde: 2,
    bumbo: ['x..x..x...x..x..', 'x..x..x.x..x..x.', 'x.....x...x..x..', 'x..x......x..x..'],
    caixa: ['....x.......x...', '....x..o....x...', '....x.......x..o'],
    chimbal: ['x.x.x.x.x.x.x.x.', '..x...x...x...x.', 'x.xxx.xxx.xxx.xx'],
    tambor: ['...x..x...x.x..x', '..x..x..x..x.x..', '...x..x..x....x.', 'x..x..x...x..x..'],
    grave: ['808', '808', 'segue'],
    timbres: ['metal', 'beep', 'pluck', 'flauta'],
    ritmoDaMelodia: ['x..x..x.....x...', 'x.....x...x..x..', 'x..x..x.x.......', '..x..x..x..x....'],
    acordes: ['stab', 'nenhum', 'orgao'],
    extras: ['aro', 'palma2', 'cowbell'],
    balanco: [0, 0.06],
    bumboOpcoes: { grave: 48, agudo: 150, queda: 7, clique: 0.35 },
    caixaEhPalma: true,
  },
  mandelao: {
    bpm: [128, 132],
    compassosPorAcorde: 4,
    bumbo: ['x..x..x...x.x...', 'x.....x.x.....x.', 'x..x....x..x....'],
    caixa: ['....x.......x...', '....x.......x.x.'],
    chimbal: ['................', '..x...x...x...x.', 'x...x...x...x...'],
    tambor: ['', '...x......x.....'],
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
  const oitavaDaMelodia = timbre === 'beep' ? 84 : timbre === 'flauta' ? 79 : 72;
  const bumboOp = { ...g.bumboOpcoes, grave: g.bumboOpcoes.grave * entre(r, 0.92, 1.08) };
  const sujeira = entre(r, 1.5, nome === 'mandelao' ? 6 : 3.5);
  const padExtra = extras.map((e) => ({ e, p: mexer(r, e === 'cowbell' ? '..x...x...x...x.' : e === 'ganza' ? 'xxxxxxxxxxxxxxxx' : e === 'aro' ? '...x..x....x..x.' : '......x.......x.', 0.15) }));

  // Melodia: um motivo de 2 compassos (graus relativos ao acorde), repetido; na segunda metade de cada frase, uma variação.
  const ritmo = [um(r, g.ritmoDaMelodia), um(r, g.ritmoDaMelodia)];
  const passos = [0, 2, 4, 7, 4, 2, 1, 3, 5, -1];
  const motivo = (): number[][] =>
    ritmo.map((rt) => {
      let atual = um(r, [0, 2, 4]);
      return [...rt].map((c) => {
        if (c !== 'x') return NaN;
        atual = Math.max(-2, Math.min(9, r() < 0.45 ? um(r, [0, 2, 4, 7]) : atual + um(r, [-2, -1, 1, 2])));
        return atual;
      });
    });
  const motivoA = motivo();
  const motivoB = r() < 0.5 ? motivo() : motivoA.map((c) => c.map((n) => (Number.isNaN(n) ? n : n + um(r, [0, 2]))));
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
        if (g.caixaEhPalma) palma(bateria, t, forca, 0);
        else caixa(bateria, t, forca, 190 + (virada && s >= 12 ? (s - 12) * 25 : 0));
      }
      const ch = padChimbal[s];
      if (ch === 'x' || ch === 'o') {
        const rolo = nome === 'trap' && segundaMetade && s % 4 === 3 && r() < 0.5;
        if (rolo) for (let k = 0; k < 3; k++) chimbal(bateria, t + (k * semi) / 3, 0.18, false, 0.25);
        else chimbal(bateria, t, (ch === 'x' ? 0.16 : 0.09) * (s % 2 ? 1 : 0.75), nome === 'eletrofunk' || nome === 'rave' ? s % 4 === 2 : false, 0.25);
      }
      const ct = padTambor[s];
      if (ct === 'x' || ct === 'o') {
        const varia = nome === 'piseiro' ? (s % 4 === 0 ? 0.55 : 1) : 1 + ((s * 7) % 3) * 0.12;
        tambor(bateria, t, afinacaoDoTambor * varia, ct === 'x' ? 0.42 : 0.24, s % 3 === 0 ? -0.3 : 0.3, nome === 'piseiro' ? 7 : 11);
      }
      if (segundaMetade || b === 0 || nome !== 'trap') {
        for (const { e, p } of padExtra) {
          if (p[s] !== 'x' && p[s] !== 'o') continue;
          const forca = p[s] === 'x' ? 1 : 0.6;
          if (e === 'cowbell') cowbell(bateria, t, 0.16 * forca, 0.4);
          else if (e === 'ganza') ganza(bateria, t, 0.06 * forca * (s % 2 ? 1 : 0.6), -0.35);
          else if (e === 'aro') aro(bateria, t, 0.16 * forca, -0.4);
          else palma(bateria, t, 0.18 * forca, 0.45);
        }
      }
      // Virada de tambor no fim da frase (funk e piseiro).
      if (virada && s >= 12 && (nome === 'funk' || nome === 'piseiro' || nome === 'brega')) tambor(bateria, t, afinacaoDoTambor * (1.5 - (s - 12) * 0.12), 0.3, (s - 13.5) / 3);
    }
    if (ultimoDaFrase && temProxima) subida(musica, quando(b, 8), compasso / 2, 0.16);
    if (frase === 0 && b > 0) prato(bateria, quando(b, 0), 0.22);

    // Grave.
    const raizDoGrave = tom + grau(raiz) - (grau(raiz) > 7 ? 12 : 0);
    if (tipoDoGrave === '808') {
      const golpes = [...padBumbo].map((c, s) => (c === 'x' ? s : -1)).filter((s) => s >= 0);
      golpes.forEach((s, i) => {
        if (ultimoDaFrase && s >= 12) return;
        const prox = golpes[i + 1] ?? 16;
        const desliza = nome === 'trap' && i === golpes.length - 1 && r() < 0.5 ? hz(raizDoGrave + 12) : undefined;
        grave808(graves, quando(b, s), (prox - s) * semi * 0.95, hz(raizDoGrave), 0.55, { sujeira, ...(desliza ? { de: desliza } : {}) });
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
      const ganho = 1.8 * (timbre === 'serra' ? 0.09 : timbre === 'beep' ? 0.07 : timbre === 'sanfona' ? 0.1 : 0.13);
      nota(musica, quando(b, s), semi * dur * (timbre === 'beep' ? 0.5 : 0.9), midi, ganho, timbre, timbre === 'beep' ? 0.15 : 0);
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
  const corteGrave = new Filtro('pa', 28);
  const corteGraveR = new Filtro('pa', 28);
  const L = new Float32Array(total);
  const R = new Float32Array(total);
  let soma = 0;
  for (let i = 0; i < total; i++) {
    const rs = respiro[i]!;
    const l = bateria.l[i]! * 0.9 + graves.l[i]! * 0.8 * (0.6 + 0.4 * rs) + musica.l[i]! * rs;
    const rr = bateria.r[i]! * 0.9 + graves.r[i]! * 0.8 * (0.6 + 0.4 * rs) + musica.r[i]! * rs;
    L[i] = Math.tanh(corteGrave.passar(l) * 1.3);
    R[i] = Math.tanh(corteGraveR.passar(rr) * 1.3);
    soma += L[i]! * L[i]! + R[i]! * R[i]!;
  }
  // Nível: RMS perto de -12,5 dBFS (as faixas do Fenaky ficam em -12 a -13 LUFS), sem passar do pico.
  const rms = Math.sqrt(soma / (2 * total)) || 1;
  const alvo = 10 ** (-12.5 / 20);
  const ganhoFinal = alvo / rms;
  const fade = Math.min(1, segundos / 5);
  const dados = Buffer.alloc(total * 4);
  for (let i = 0; i < total; i++) {
    const t = i / TAXA;
    const env = Math.min(1, t / 0.005, (segundos - t) / fade);
    const l = Math.tanh(L[i]! * ganhoFinal * 1.05) * 0.97 * env;
    const rr = Math.tanh(R[i]! * ganhoFinal * 1.05) * 0.97 * env;
    dados.writeInt16LE(Math.round(Math.max(-1, Math.min(1, l)) * 32767), i * 4);
    dados.writeInt16LE(Math.round(Math.max(-1, Math.min(1, rr)) * 32767), i * 4 + 2);
  }
  const notas = ['Dó', 'Dó#', 'Ré', 'Ré#', 'Mi', 'Fá', 'Fá#', 'Sol', 'Sol#', 'Lá', 'Lá#', 'Si'];
  return {
    wav: empacotarWav(dados),
    genero: nome,
    bpm,
    descricao: `${nome} ${bpm} BPM em ${notas[tom % 12]} menor, ${timbre}, grave ${tipoDoGrave}, acordes ${tipoDoAcorde}${extras.length ? `, ${extras.join('/')}` : ''}`,
  };
}
