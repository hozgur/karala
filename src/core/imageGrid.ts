import type { Grid } from './types';

/** Kare, gri tonlamalı (0 = siyah, 255 = beyaz) bir ikon kırpması. */
export interface Icon {
  gray: Uint8Array;
  size: number;
}

const INK_CUTOFF = 128;

/**
 * İkon sayfasını cols × rows eşit hücreye böler; her hücrede mürekkebin sınır
 * kutusunu bulur ve beyazla kareye tamamlar. Boş hücre için null döner.
 */
export function sliceSheet(
  gray: ArrayLike<number>,
  width: number,
  height: number,
  cols: number,
  rows: number,
): (Icon | null)[] {
  const cw = Math.floor(width / cols);
  const ch = Math.floor(height / rows);
  const icons: (Icon | null)[] = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const ox = c * cw;
      const oy = r * ch;
      let x0 = cw;
      let y0 = ch;
      let x1 = -1;
      let y1 = -1;
      for (let y = 0; y < ch; y++) {
        for (let x = 0; x < cw; x++) {
          if (gray[(oy + y) * width + ox + x] < INK_CUTOFF) {
            if (x < x0) x0 = x;
            if (x > x1) x1 = x;
            if (y < y0) y0 = y;
            if (y > y1) y1 = y;
          }
        }
      }
      if (x1 < 0) {
        icons.push(null);
        continue;
      }
      const bw = x1 - x0 + 1;
      const bh = y1 - y0 + 1;
      const size = Math.max(bw, bh);
      const out = new Uint8Array(size * size).fill(255);
      const px = Math.floor((size - bw) / 2);
      const py = Math.floor((size - bh) / 2);
      for (let y = 0; y < bh; y++) {
        for (let x = 0; x < bw; x++) {
          out[(py + y) * size + px + x] = gray[(oy + y0 + y) * width + ox + x0 + x];
        }
      }
      icons.push({ gray: out, size });
    }
  }
  return icons;
}

/**
 * İkonu n × n ızgaraya indirger: her hedef hücre, karşılık gelen kaynak
 * piksellerin ortalaması eşikten koyuysa dolu sayılır.
 */
export function iconToGrid(icon: Icon, n: number, threshold: number): Grid {
  const { gray, size } = icon;
  const grid: Grid = [];
  for (let gy = 0; gy < n; gy++) {
    const ys = Math.floor((gy * size) / n);
    const ye = Math.max(ys + 1, Math.floor(((gy + 1) * size) / n));
    const row: boolean[] = [];
    for (let gx = 0; gx < n; gx++) {
      const xs = Math.floor((gx * size) / n);
      const xe = Math.max(xs + 1, Math.floor(((gx + 1) * size) / n));
      let sum = 0;
      let count = 0;
      for (let y = ys; y < ye && y < size; y++) {
        for (let x = xs; x < xe && x < size; x++) {
          sum += gray[y * size + x];
          count++;
        }
      }
      row.push(count > 0 && sum / count < threshold);
    }
    grid.push(row);
  }
  return grid;
}
