import type { Grid } from './types';

/** Bir satırın ipucu: ardışık dolu blokların uzunlukları. Boş satır için []. */
export function lineClue(line: boolean[]): number[] {
  const out: number[] = [];
  let run = 0;
  for (const v of line) {
    if (v) run++;
    else if (run) {
      out.push(run);
      run = 0;
    }
  }
  if (run) out.push(run);
  return out;
}

export function column<T>(grid: T[][], x: number): T[] {
  return grid.map((row) => row[x]);
}

export function gridClues(grid: Grid): { rows: number[][]; cols: number[][] } {
  const width = grid[0]?.length ?? 0;
  return {
    rows: grid.map(lineClue),
    cols: Array.from({ length: width }, (_, x) => lineClue(column(grid, x))),
  };
}

export function parseRows(rows: string[]): Grid {
  return rows.map((r) => [...r].map((ch) => ch === '#'));
}

export function formatRows(grid: Grid): string[] {
  return grid.map((r) => r.map((v) => (v ? '#' : '.')).join(''));
}

export function sameClue(a: number[], b: number[]): boolean {
  return a.length === b.length && a.every((v, i) => v === b[i]);
}
