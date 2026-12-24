import { PNG } from 'pngjs';
import { formatRows, gridClues } from '../src/core/clues.ts';
import { findCuts, fitRegion, iconToGrid, sliceSheet, type Icon } from '../src/core/imageGrid.ts';
import { rateDifficulty, solve } from '../src/core/solver.ts';
import type { Difficulty, Grid } from '../src/core/types.ts';

// Sıra önemlidir: eşit parça sayısında listede önce gelen (140'a yakın) eşik kazanır.
const THRESHOLDS = [140, 120, 160, 105, 175, 195, 215];
const REPAIR_THRESHOLDS = [140, 120, 160];
const MAX_REPAIRS = 10;
const MIN_FILL = 0.12;
const MAX_FILL = 0.8;
/** Ayrıntı vurgulama, hedef hücre başına bu kadar piksellik çalışma görselinde yapılır. */
const WORK_SCALE = 8;
/** Bu yarıçaplı pencereye sığmayan (bir hücreden ince) çizgiler "ince" sayılır. */
const THIN_RADIUS = 3;
/** İnce çizgiler her yana bu kadar piksel kalınlaştırılır. */
const THICKEN = 2;
/** Vurgulu hal, vurgusuzdan en çok bu kadar fazla tekil hücre içerebilir. */
const SPECKLE_ALLOWANCE = 3;

/**
 * PNG ikon sayfasını çözüp hücrelerine ayırır. fits false ise görsel istenen
 * ızgaraya uymuyor (model farklı sayıda satır/sütun çizmiş); ikonlar güvenilmez.
 */
export function decodeSheet(png: Buffer, cols: number, rows: number): { icons: (Icon | null)[]; fits: boolean } {
  const { data, width, height } = PNG.sync.read(png);
  const gray = new Uint8Array(width * height);
  for (let i = 0; i < gray.length; i++) {
    gray[i] = Math.round(0.299 * data[i * 4] + 0.587 * data[i * 4 + 1] + 0.114 * data[i * 4 + 2]);
  }
  const cuts = findCuts(gray, width, height, cols, rows);
  return { icons: sliceSheet(gray, width, height, cols, rows, cuts), fits: cuts.fits };
}

/** PNG ikon sayfasını çözüp hücrelerine ayırır. */
export function decodeIcons(png: Buffer, cols: number, rows: number): (Icon | null)[] {
  return decodeSheet(png, cols, rows).icons;
}

export interface BuiltPuzzle {
  rows: string[];
  difficulty: Difficulty;
}

function fillRatio(grid: Grid): number {
  const filled = grid.reduce((sum, row) => sum + row.filter(Boolean).length, 0);
  return filled / (grid.length * grid.length);
}

const usable = (grid: Grid) => {
  const ratio = fillRatio(grid);
  return ratio >= MIN_FILL && ratio <= MAX_FILL;
};

/**
 * Birden çok çözümlü ızgarayı, iki çözümün ayrıştığı hücrelerden birini
 * çevirerek tek çözümlü hale getirmeyi dener. Şekle bitişik boş hücreyi
 * doldurmayı yeğler, böylece resim en az bozulur.
 */
function repair(start: Grid): { grid: Grid; difficulty: Difficulty } | null {
  const n = start.length;
  const grid = start.map((r) => r.slice());
  for (let i = 0; i <= MAX_REPAIRS; i++) {
    const { rows, cols } = gridClues(grid);
    const result = solve(rows, cols);
    if (result.status === 'unique') return { grid, difficulty: rateDifficulty(result) };
    if (result.status !== 'multiple' || !result.solution || !result.other) return null;
    const diff: [number, number][] = [];
    for (let y = 0; y < n; y++) {
      for (let x = 0; x < n; x++) {
        if (result.solution[y][x] !== result.other[y][x]) diff.push([x, y]);
      }
    }
    const touchesShape = ([x, y]: [number, number]) =>
      !grid[y][x] &&
      ((y > 0 && grid[y - 1][x]) || (y < n - 1 && grid[y + 1][x]) || (x > 0 && grid[y][x - 1]) || (x < n - 1 && grid[y][x + 1]));
    const [x, y] = diff.find(touchesShape) ?? diff[0];
    grid[y][x] = !grid[y][x];
  }
  return null;
}

/** Çapraz komşuluk dahil, birbirine değmeyen dolu parça sayısı. */
function componentCount(grid: Grid): number {
  const n = grid.length;
  const seen = grid.map((r) => r.map(() => false));
  let count = 0;
  for (let sy = 0; sy < n; sy++) {
    for (let sx = 0; sx < n; sx++) {
      if (!grid[sy][sx] || seen[sy][sx]) continue;
      count++;
      const stack: [number, number][] = [[sx, sy]];
      seen[sy][sx] = true;
      while (stack.length) {
        const [x, y] = stack.pop()!;
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            const nx = x + dx;
            const ny = y + dy;
            if (nx < 0 || ny < 0 || nx >= n || ny >= n || !grid[ny][nx] || seen[ny][nx]) continue;
            seen[ny][nx] = true;
            stack.push([nx, ny]);
          }
        }
      }
    }
  }
  return count;
}

/** Kare penceredeki en büyük (ya da en küçük) değer; pencere görsel dışına taşmaz. */
function boxFilter(src: Float32Array, w: number, radius: number, pickMax: boolean): Float32Array {
  const pick = pickMax ? Math.max : Math.min;
  const pass = (input: Float32Array, horizontal: boolean) => {
    const out = new Float32Array(input.length);
    for (let y = 0; y < w; y++) {
      for (let x = 0; x < w; x++) {
        let v = input[y * w + x];
        for (let k = -radius; k <= radius; k++) {
          const nx = horizontal ? x + k : x;
          const ny = horizontal ? y : y + k;
          if (nx < 0 || ny < 0 || nx >= w || ny >= w) continue;
          v = pick(v, input[ny * w + nx]);
        }
        out[y * w + x] = v;
      }
    }
    return out;
  };
  return pass(pass(src, true), false);
}

/**
 * İkonu hedef ızgaranın WORK_SCALE katı çözünürlüğe getirir ve bir hücreden ince
 * ayrıntıları kalınlaştırır: şeklin içindeki ince beyaz çizgiler (top deseni, dikiş,
 * göz) ve ince siyah çizgiler (ip, sap) küçültmede kaybolmasın diye.
 */
export function emphasize(icon: Icon, n: number): Icon {
  const w = n * WORK_SCALE;
  const scaled = iconToGray(icon, w);
  const ink = new Float32Array(w * w);
  for (let i = 0; i < ink.length; i++) ink[i] = 255 - scaled[i];
  const closed = boxFilter(boxFilter(ink, w, THIN_RADIUS, true), w, THIN_RADIUS, false);
  const opened = boxFilter(boxFilter(ink, w, THIN_RADIUS, false), w, THIN_RADIUS, true);
  const thinWhite = new Float32Array(w * w);
  const thinBlack = new Float32Array(w * w);
  for (let i = 0; i < ink.length; i++) {
    thinWhite[i] = Math.max(0, closed[i] - ink[i]);
    thinBlack[i] = Math.max(0, ink[i] - opened[i]);
  }
  const white = boxFilter(thinWhite, w, THICKEN, true);
  const black = boxFilter(thinBlack, w, THICKEN, true);
  const gray = new Uint8Array(w * w);
  for (let i = 0; i < ink.length; i++) {
    gray[i] = 255 - Math.max(0, Math.min(255, Math.round(ink[i] - white[i] + black[i])));
  }
  return { gray, size: w };
}

/** İkonu alan ortalamasıyla w × w gri görsele ölçekler. */
function iconToGray(icon: Icon, w: number): Float32Array {
  const { gray, size } = icon;
  const out = new Float32Array(w * w);
  for (let gy = 0; gy < w; gy++) {
    const ys = Math.floor((gy * size) / w);
    const ye = Math.max(ys + 1, Math.floor(((gy + 1) * size) / w));
    for (let gx = 0; gx < w; gx++) {
      const xs = Math.floor((gx * size) / w);
      const xe = Math.max(xs + 1, Math.floor(((gx + 1) * size) / w));
      let sum = 0;
      let count = 0;
      for (let y = ys; y < ye && y < size; y++) {
        for (let x = xs; x < xe && x < size; x++) {
          sum += gray[y * size + x];
          count++;
        }
      }
      out[gy * w + gx] = count > 0 ? sum / count : 255;
    }
  }
  return out;
}

/**
 * Izgaraya çevirir; kenarda boş satır ya da sütun kalırsa ikonu dolu hücrelerin
 * kutusuna kırpıp yeniden çevirir, böylece resim kenarlara dayanır.
 */
function tightGrid(icon: Icon, n: number, threshold: number): Grid {
  const grid = iconToGrid(icon, n, threshold);
  let x0 = n;
  let y0 = n;
  let x1 = -1;
  let y1 = -1;
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      if (!grid[y][x]) continue;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
    }
  }
  if (x1 < 0 || (x0 === 0 && y0 === 0 && x1 === n - 1 && y1 === n - 1)) return grid;
  const cell = icon.size / n;
  const px0 = Math.floor(x0 * cell);
  const py0 = Math.floor(y0 * cell);
  const cropped = fitRegion(
    icon.gray,
    icon.size,
    px0,
    py0,
    Math.floor((x1 + 1) * cell) - px0,
    Math.floor((y1 + 1) * cell) - py0,
    1, // İkon dilimlenirken zaten esnetildi; ikinci kez esnetme.
  );
  return iconToGrid(cropped, n, threshold);
}

/** Dört komşusu da karşı renkte olan tekil hücre sayısı: resmin ne kadar "kumlu" olduğu. */
function speckle(rows: string[]): number {
  const n = rows.length;
  let count = 0;
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const v = rows[y][x];
      const same =
        (y > 0 && rows[y - 1][x] === v) ||
        (y < n - 1 && rows[y + 1][x] === v) ||
        (x > 0 && rows[y][x - 1] === v) ||
        (x < n - 1 && rows[y][x + 1] === v);
      if (!same) count++;
    }
  }
  return count;
}

/** İkondan verilen ebatta tek çözümlü bir bulmaca çıkarır; olmuyorsa null döner. */
export function buildPuzzle(source: Icon, size: number): BuiltPuzzle | null {
  // Ayrıntı vurgusu desenli şekilleri (top, zar) kurtarır ama kalabalık ikonları
  // kumlu yapar; kumluluk belirgin artıyorsa vurgusuz hali kullan.
  const plain = buildFrom(source, size);
  const detailed = buildFrom(emphasize(source, size), size);
  if (!plain || !detailed) return detailed ?? plain;
  return speckle(detailed.rows) <= speckle(plain.rows) + SPECKLE_ALLOWANCE ? detailed : plain;
}

function buildFrom(icon: Icon, size: number): BuiltPuzzle | null {
  // Tek çözüm veren eşikler arasından şekli en az parçalayanı seç: ince çizgiler
  // (sap, bacak) düşük eşikte kopar ve resim tanınmaz hale gelir.
  let best: (BuiltPuzzle & { parts: number }) | null = null;
  for (const threshold of THRESHOLDS) {
    const grid = tightGrid(icon, size, threshold);
    if (!usable(grid)) continue;
    const { rows, cols } = gridClues(grid);
    const result = solve(rows, cols);
    if (result.status !== 'unique') continue;
    const parts = componentCount(grid);
    if (!best || parts < best.parts) {
      best = { rows: formatRows(grid), difficulty: rateDifficulty(result), parts };
    }
  }
  if (best) return { rows: best.rows, difficulty: best.difficulty };
  for (const threshold of REPAIR_THRESHOLDS) {
    const grid = tightGrid(icon, size, threshold);
    if (!usable(grid)) continue;
    const fixed = repair(grid);
    if (fixed && usable(fixed.grid)) return { rows: formatRows(fixed.grid), difficulty: fixed.difficulty };
  }
  return null;
}
