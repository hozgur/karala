import type { Difficulty, Grid } from './types';

export const UNKNOWN = 0;
export const FILLED = 1;
export const EMPTY = 2;

type Line = ArrayLike<number>;

/**
 * Tek bir satır/sütun için kesinleşen hücreleri bulur.
 * Girdi ve çıktı hücreleri UNKNOWN / FILLED / EMPTY değerlerini taşır.
 * İpucu mevcut durumla bağdaşmıyorsa null döner.
 */
export function solveLine(line: Line, clue: number[]): number[] | null {
  const n = line.length;
  const k = clue.length;
  const W = k + 1;

  // emptyBefore[i]: ilk i hücredeki EMPTY sayısı; [s, e) aralığında boş var mı diye bakmak için.
  const emptyBefore = new Int32Array(n + 1);
  for (let i = 0; i < n; i++) emptyBefore[i + 1] = emptyBefore[i] + (line[i] === EMPTY ? 1 : 0);
  const noEmpty = (s: number, e: number) => emptyBefore[e] === emptyBefore[s];

  // pre[i][j]: ilk i hücre, ilk j bloğu tam olarak barındırabilir.
  const pre = new Uint8Array((n + 1) * W);
  pre[0] = 1;
  for (let i = 1; i <= n; i++) {
    for (let j = 0; j <= k; j++) {
      let ok = line[i - 1] !== FILLED && pre[(i - 1) * W + j] === 1;
      if (!ok && j > 0) {
        const s = i - clue[j - 1];
        if (s >= 0 && noEmpty(s, i)) {
          ok = s === 0 ? j === 1 : line[s - 1] !== FILLED && pre[(s - 1) * W + j - 1] === 1;
        }
      }
      pre[i * W + j] = ok ? 1 : 0;
    }
  }
  if (!pre[n * W + k]) return null;

  // suf[i][j]: i. hücreden sona kadar olan kısım, j. bloktan itibaren kalan blokları barındırabilir.
  const suf = new Uint8Array((n + 1) * W);
  suf[n * W + k] = 1;
  for (let i = n - 1; i >= 0; i--) {
    for (let j = 0; j <= k; j++) {
      let ok = line[i] !== FILLED && suf[(i + 1) * W + j] === 1;
      if (!ok && j < k) {
        const e = i + clue[j];
        if (e <= n && noEmpty(i, e)) {
          ok = e === n ? j === k - 1 : line[e] !== FILLED && suf[(e + 1) * W + j + 1] === 1;
        }
      }
      suf[i * W + j] = ok ? 1 : 0;
    }
  }

  const canEmpty = new Uint8Array(n);
  for (let c = 0; c < n; c++) {
    if (line[c] === FILLED) continue;
    for (let j = 0; j <= k; j++) {
      if (pre[c * W + j] && suf[(c + 1) * W + j]) {
        canEmpty[c] = 1;
        break;
      }
    }
  }

  // Her bloğun geçerli her yerleşimi, kapladığı aralığı "dolu olabilir" diye işaretler.
  const fillDelta = new Int32Array(n + 1);
  for (let j = 0; j < k; j++) {
    const len = clue[j];
    for (let s = 0; s + len <= n; s++) {
      const e = s + len;
      if (!noEmpty(s, e)) continue;
      const left = s === 0 ? j === 0 : line[s - 1] !== FILLED && pre[(s - 1) * W + j] === 1;
      if (!left) continue;
      const right = e === n ? j === k - 1 : line[e] !== FILLED && suf[(e + 1) * W + j + 1] === 1;
      if (!right) continue;
      fillDelta[s]++;
      fillDelta[e]--;
    }
  }

  const out = new Array<number>(n);
  let cover = 0;
  for (let c = 0; c < n; c++) {
    cover += fillDelta[c];
    const canFill = cover > 0;
    if (canFill && canEmpty[c]) out[c] = UNKNOWN;
    else if (canFill) out[c] = FILLED;
    else if (canEmpty[c]) out[c] = EMPTY;
    else return null;
  }
  return out;
}

export interface SolveResult {
  /** unknown: düğüm sınırı aşıldı, karar verilemedi. */
  status: 'unique' | 'multiple' | 'none' | 'unknown';
  solution?: Grid;
  /** status 'multiple' ise ikinci bir çözüm. */
  other?: Grid;
  /** Satır mantığı yetmedi, tahmin gerekti. */
  guessed: boolean;
  /** Tahmin öncesi satır mantığının tur sayısı. */
  rounds: number;
}

/** Bulmacayı çözer ve en çok iki çözüm arayarak tekliği denetler. */
export function solve(rows: number[][], cols: number[][], nodeLimit = 3000): SolveResult {
  const h = rows.length;
  const w = cols.length;
  const solutions: Uint8Array[] = [];
  let nodes = 0;
  let exceeded = false;
  let guessed = false;
  let rounds = 0;

  const propagate = (g: Uint8Array, countRounds: boolean): boolean => {
    const colBuf = new Uint8Array(h);
    let changed = true;
    while (changed) {
      changed = false;
      if (countRounds) rounds++;
      for (let y = 0; y < h; y++) {
        const line = g.subarray(y * w, (y + 1) * w);
        const r = solveLine(line, rows[y]);
        if (!r) return false;
        for (let x = 0; x < w; x++) {
          if (r[x] !== line[x]) {
            line[x] = r[x];
            changed = true;
          }
        }
      }
      for (let x = 0; x < w; x++) {
        for (let y = 0; y < h; y++) colBuf[y] = g[y * w + x];
        const r = solveLine(colBuf, cols[x]);
        if (!r) return false;
        for (let y = 0; y < h; y++) {
          if (r[y] !== colBuf[y]) {
            g[y * w + x] = r[y];
            changed = true;
          }
        }
      }
    }
    return true;
  };

  const search = (g: Uint8Array, top: boolean): void => {
    if (solutions.length >= 2 || exceeded) return;
    if (++nodes > nodeLimit) {
      exceeded = true;
      return;
    }
    if (!propagate(g, top)) return;
    const i = g.indexOf(UNKNOWN);
    if (i < 0) {
      solutions.push(g);
      return;
    }
    if (top) guessed = true;
    for (const v of [FILLED, EMPTY]) {
      const copy = g.slice();
      copy[i] = v;
      search(copy, false);
    }
  };

  search(new Uint8Array(h * w), true);

  const toGrid = (g: Uint8Array): Grid =>
    Array.from({ length: h }, (_, y) => Array.from({ length: w }, (_, x) => g[y * w + x] === FILLED));

  const base = { guessed, rounds };
  if (solutions.length >= 2) {
    return { ...base, status: 'multiple', solution: toGrid(solutions[0]), other: toGrid(solutions[1]) };
  }
  if (exceeded) return { ...base, status: 'unknown' };
  if (solutions.length === 1) return { ...base, status: 'unique', solution: toGrid(solutions[0]) };
  return { ...base, status: 'none' };
}

/** Kaba zorluk etiketi: tahmin gerektiyse zor, yoksa satır mantığı tur sayısına göre. */
export function rateDifficulty(result: SolveResult): Difficulty {
  if (result.guessed) return 'zor';
  if (result.rounds <= 5) return 'kolay';
  if (result.rounds <= 9) return 'orta';
  return 'zor';
}
