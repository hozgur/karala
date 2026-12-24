import type { Grid } from './types';

/** Kare, gri tonlamalı (0 = siyah, 255 = beyaz) bir ikon kırpması. */
export interface Icon {
  gray: Uint8Array;
  size: number;
}

const INK_CUTOFF = 128;
/** Kare olmayan ikonun kısa kenarı en çok bu oranda esnetilir; kalan boşluk beyazla dolar. */
const MAX_STRETCH = 1.45;

/** Hücre sınırı, beklenen konumundan hücre boyunun en çok bu oranı kadar sapabilir. */
const CUT_TOLERANCE = 0.12;

/** Sayfanın hücre sınırları; ys[c] c. sütunun, xs[r] r. satırın kesim noktalarıdır. */
export interface SheetCuts {
  xs: number[][];
  ys: number[][];
  /** Her sınır, ikonları kesmeyen beyaz bir çizgiye oturduysa true. */
  fits: boolean;
}

/**
 * Sayfanın cols × rows ızgaraya uyup uymadığını bulur. Her iç sınır için beklenen
 * konumun yakınında, o sütunun (ya da satırın) genişliği boyunca tamamen beyaz bir
 * çizgi arar ve sınırı oraya oturtur. Model istenenden farklı sayıda satır ya da
 * sütun çizdiyse sınırlar ikonların içinden geçer, çizgi bulunamaz ve fits false olur;
 * o sınır için beklenen konum kullanılır.
 */
export function findCuts(
  gray: ArrayLike<number>,
  width: number,
  height: number,
  cols: number,
  rows: number,
): SheetCuts {
  const cw = Math.floor(width / cols);
  const ch = Math.floor(height / rows);
  let fits = true;
  const search = (nominal: number, tolerance: number, white: (pos: number) => boolean): number => {
    for (let d = 0; d <= tolerance; d++) {
      if (white(nominal - d)) return nominal - d;
      if (white(nominal + d)) return nominal + d;
    }
    fits = false;
    return nominal;
  };
  const ys: number[][] = [];
  for (let c = 0; c < cols; c++) {
    const line = [0];
    for (let k = 1; k < rows; k++) {
      line.push(
        search(k * ch, Math.round(ch * CUT_TOLERANCE), (y) => {
          if (y <= 0 || y >= height) return false;
          for (let x = c * cw; x < (c + 1) * cw; x++) if (gray[y * width + x] < INK_CUTOFF) return false;
          return true;
        }),
      );
    }
    line.push(rows * ch);
    ys.push(line);
  }
  const xs: number[][] = [];
  for (let r = 0; r < rows; r++) {
    const line = [0];
    for (let k = 1; k < cols; k++) {
      line.push(
        search(k * cw, Math.round(cw * CUT_TOLERANCE), (x) => {
          if (x <= 0 || x >= width) return false;
          for (let y = r * ch; y < (r + 1) * ch; y++) if (gray[y * width + x] < INK_CUTOFF) return false;
          return true;
        }),
      );
    }
    line.push(cols * cw);
    xs.push(line);
  }
  return { xs, ys, fits };
}

/**
 * İkon sayfasını cols × rows hücreye böler (sınırlar findCuts ile ikonlar arasındaki
 * boşluğa oturtulur); her hücrede mürekkebin sınır kutusunu bulur, kısa kenarı sınırlı
 * oranda esnetir ve beyazla kareye tamamlar. Boş hücre için null döner.
 */
export function sliceSheet(
  gray: ArrayLike<number>,
  width: number,
  height: number,
  cols: number,
  rows: number,
  cuts: SheetCuts = findCuts(gray, width, height, cols, rows),
): (Icon | null)[] {
  const icons: (Icon | null)[] = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const ox = cuts.xs[r][c];
      const oy = cuts.ys[c][r];
      const cw = cuts.xs[r][c + 1] - ox;
      const ch = cuts.ys[c][r + 1] - oy;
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
      icons.push(fitRegion(gray, width, ox + x0, oy + y0, x1 - x0 + 1, y1 - y0 + 1));
    }
  }
  return icons;
}

/**
 * Görselin (x0, y0) köşeli bw × bh bölgesini kare ikona yerleştirir: kısa kenarı
 * sınırlı oranda esnetir ki resim kadrajı doldursun, kalan boşluğu beyazla tamamlar.
 */
export function fitRegion(
  gray: ArrayLike<number>,
  stride: number,
  x0: number,
  y0: number,
  bw: number,
  bh: number,
  maxStretch = MAX_STRETCH,
): Icon {
  const size = Math.max(bw, bh);
  const dw = Math.min(size, Math.round(bw * maxStretch));
  const dh = Math.min(size, Math.round(bh * maxStretch));
  const out = new Uint8Array(size * size).fill(255);
  const px = Math.floor((size - dw) / 2);
  const py = Math.floor((size - dh) / 2);
  for (let y = 0; y < dh; y++) {
    const sy = y0 + Math.floor((y * bh) / dh);
    for (let x = 0; x < dw; x++) {
      out[(py + y) * size + px + x] = gray[sy * stride + x0 + Math.floor((x * bw) / dw)];
    }
  }
  return { gray: out, size };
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
