import { PNG } from 'pngjs';
import { formatRows, gridClues } from '../src/core/clues.ts';
import { iconToGrid, sliceSheet, type Icon } from '../src/core/imageGrid.ts';
import { rateDifficulty, solve } from '../src/core/solver.ts';
import type { Difficulty, Grid } from '../src/core/types.ts';

// Sıra önemlidir: eşit parça sayısında listede önce gelen (140'a yakın) eşik kazanır.
const THRESHOLDS = [140, 120, 160, 105, 175, 195, 215];
const REPAIR_THRESHOLDS = [140, 120, 160];
const MAX_REPAIRS = 10;
const MIN_FILL = 0.12;
const MAX_FILL = 0.8;

/** PNG ikon sayfasını çözüp hücrelerine ayırır. */
export function decodeIcons(png: Buffer, cols: number, rows: number): (Icon | null)[] {
  const { data, width, height } = PNG.sync.read(png);
  const gray = new Uint8Array(width * height);
  for (let i = 0; i < gray.length; i++) {
    gray[i] = Math.round(0.299 * data[i * 4] + 0.587 * data[i * 4 + 1] + 0.114 * data[i * 4 + 2]);
  }
  return sliceSheet(gray, width, height, cols, rows);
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

/** İkondan verilen ebatta tek çözümlü bir bulmaca çıkarır; olmuyorsa null döner. */
export function buildPuzzle(icon: Icon, size: number): BuiltPuzzle | null {
  // Tek çözüm veren eşikler arasından şekli en az parçalayanı seç: ince çizgiler
  // (sap, bacak) düşük eşikte kopar ve resim tanınmaz hale gelir.
  let best: (BuiltPuzzle & { parts: number }) | null = null;
  for (const threshold of THRESHOLDS) {
    const grid = iconToGrid(icon, size, threshold);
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
    const grid = iconToGrid(icon, size, threshold);
    if (!usable(grid)) continue;
    const fixed = repair(grid);
    if (fixed && usable(fixed.grid)) return { rows: formatRows(fixed.grid), difficulty: fixed.difficulty };
  }
  return null;
}
