import { describe, expect, it } from 'vitest';
import { formatRows, gridClues, lineClue, parseRows } from './clues';
import { iconToGrid, sliceSheet } from './imageGrid';
import { EMPTY, FILLED, UNKNOWN, rateDifficulty, solve, solveLine } from './solver';

const SAILBOAT = [
  '...............',
  '.......#.......',
  '......##.......',
  '......####.....',
  '.....#####.....',
  '....####.##....',
  '....####.##....',
  '...#####.###...',
  '...#####.####..',
  '..###########..',
  '.#############.',
  '.......#.......',
  '##############.',
  '.#############.',
  '..###########..',
];

describe('ipuçları', () => {
  it('ardışık blokları sayar', () => {
    expect(lineClue([true, true, false, true, false, false, true, true, true])).toEqual([2, 1, 3]);
    expect(lineClue([false, false])).toEqual([]);
  });

  it('satır ve sütun ipuçlarını üretir', () => {
    const { rows, cols } = gridClues(parseRows(['#.#', '###', '...']));
    expect(rows).toEqual([[1, 1], [3], []]);
    expect(cols).toEqual([[2], [1], [2]]);
  });

  it('dize biçimi gidiş-dönüşte korunur', () => {
    expect(formatRows(parseRows(SAILBOAT))).toEqual(SAILBOAT);
  });
});

describe('satır çözücü', () => {
  it('örtüşen hücreleri doldurur', () => {
    expect(solveLine([0, 0, 0, 0, 0], [3])).toEqual([UNKNOWN, UNKNOWN, FILLED, UNKNOWN, UNKNOWN]);
  });

  it('tam sığan ipucunu bütünüyle çözer', () => {
    expect(solveLine([0, 0, 0, 0, 0], [2, 2])).toEqual([FILLED, FILLED, EMPTY, FILLED, FILLED]);
  });

  it('boş ipucunda her hücreyi boşaltır', () => {
    expect(solveLine([0, 0, 0], [])).toEqual([EMPTY, EMPTY, EMPTY]);
  });

  it('bilinen hücrelerden sonuç çıkarır', () => {
    expect(solveLine([0, FILLED, 0, 0, 0], [2])).toEqual([UNKNOWN, FILLED, UNKNOWN, EMPTY, EMPTY]);
    expect(solveLine([EMPTY, 0, 0, 0, 0], [4])).toEqual([EMPTY, FILLED, FILLED, FILLED, FILLED]);
  });

  it('çelişkide null döner', () => {
    expect(solveLine([FILLED, EMPTY, FILLED], [3])).toBeNull();
    expect(solveLine([0, 0], [3])).toBeNull();
  });
});

describe('ızgara çözücü', () => {
  it('tek çözümlü bulmacayı çözer', () => {
    const grid = parseRows(SAILBOAT);
    const { rows, cols } = gridClues(grid);
    const result = solve(rows, cols);
    expect(result.status).toBe('unique');
    expect(formatRows(result.solution!)).toEqual(SAILBOAT);
    expect(['kolay', 'orta', 'zor']).toContain(rateDifficulty(result));
  });

  it('birden çok çözümü saptar', () => {
    const { rows, cols } = gridClues(parseRows(['#.', '.#']));
    const result = solve(rows, cols);
    expect(result.status).toBe('multiple');
    expect(result.guessed).toBe(true);
    expect(formatRows(result.solution!)).not.toEqual(formatRows(result.other!));
  });

  it('çözümsüz ipuçlarını saptar', () => {
    expect(solve([[2], [2]], [[1], [1]]).status).toBe('none');
  });

  it('düğüm sınırı aşılınca karar vermez', () => {
    const n = 8;
    const ones = Array.from({ length: n }, () => [1]);
    expect(solve(ones, ones, 1).status).toBe('unknown');
  });
});

describe('görselden ızgaraya', () => {
  // 8×4'lük sayfa: solda 2×4 siyah dikey çubuk, sağ hücre boş.
  const width = 8;
  const height = 4;
  const sheet = new Uint8Array(width * height).fill(255);
  for (let y = 0; y < 4; y++) for (let x = 1; x < 3; x++) sheet[y * width + x] = 0;

  it('hücreleri ayırır, mürekkebi kareye ortalar, boş hücreyi atlar', () => {
    const icons = sliceSheet(sheet, width, height, 2, 1);
    expect(icons).toHaveLength(2);
    expect(icons[1]).toBeNull();
    expect(icons[0]!.size).toBe(4);
    expect(formatRows(iconToGrid(icons[0]!, 4, 128))).toEqual(['.##.', '.##.', '.##.', '.##.']);
  });

  it('alan ortalamasıyla küçültür ve eşiğe uyar', () => {
    const icon = sliceSheet(sheet, width, height, 2, 1)[0]!;
    // 2×2'de her hücre yarı siyah (ortalama 127.5).
    expect(formatRows(iconToGrid(icon, 2, 128))).toEqual(['##', '##']);
    expect(formatRows(iconToGrid(icon, 2, 100))).toEqual(['..', '..']);
  });
});
