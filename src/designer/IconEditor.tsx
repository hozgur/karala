import { useRef, useState } from 'react';
import { saveLevels } from '../api';
import { formatRows, gridClues } from '../core/clues';
import { iconToGrid, type Icon } from '../core/imageGrid';
import { rateDifficulty, solve, type SolveResult } from '../core/solver';
import type { Grid, NewLevel } from '../core/types';
import { Board } from '../ui/Board';

export const DEFAULT_THRESHOLD = 140;
const SIZES = [5, 10, 15, 20, 25, 30];
const DEFAULT_SIZES = [10, 15, 20];

interface Analysis {
  clues: { rows: number[][]; cols: number[][] };
  filled: number;
  result: SolveResult;
  /** Birden çok çözümde, iki çözümün ayrıştığı hücreler ("x,y"). */
  ambiguous: Set<string>;
}

function analyze(grid: Grid): Analysis {
  const clues = gridClues(grid);
  const filled = grid.reduce((sum, row) => sum + row.filter(Boolean).length, 0);
  const result = solve(clues.rows, clues.cols);
  const ambiguous = new Set<string>();
  if (result.status === 'multiple' && result.solution && result.other) {
    result.solution.forEach((row, y) =>
      row.forEach((v, x) => {
        if (v !== result.other![y][x]) ambiguous.add(`${x},${y}`);
      }),
    );
  }
  return { clues, filled, result, ambiguous };
}

const makeGrids = (icon: Icon, threshold: number): Record<number, Grid> =>
  Object.fromEntries(SIZES.map((n) => [n, iconToGrid(icon, n, threshold)]));

function statusText(a: Analysis): { text: string; ok: boolean } {
  if (a.filled === 0) return { text: 'Boş ızgara', ok: false };
  switch (a.result.status) {
    case 'unique':
      return { text: `Tek çözüm · ${rateDifficulty(a.result)}`, ok: true };
    case 'multiple':
      return { text: `Birden çok çözüm · en az ${a.ambiguous.size} belirsiz hücre`, ok: false };
    case 'none':
      return { text: 'Çözüm yok', ok: false };
    default:
      return { text: 'Teklik doğrulanamadı (arama sınırı aşıldı)', ok: false };
  }
}

interface Props {
  icon: Icon;
  defaultName: string;
  sheetId: string;
  onSaved: () => void;
}

export function IconEditor({ icon, defaultName, sheetId, onSaved }: Props) {
  const [name, setName] = useState(defaultName);
  const [threshold, setThreshold] = useState(DEFAULT_THRESHOLD);
  const [sizes, setSizes] = useState<number[]>(DEFAULT_SIZES);
  const [grids, setGrids] = useState(() => makeGrids(icon, DEFAULT_THRESHOLD));
  const [message, setMessage] = useState('');
  const [saving, setSaving] = useState(false);

  // Çözücü yalnızca değişen ızgara için yeniden çalışsın.
  const cache = useRef(new WeakMap<Grid, Analysis>());
  const analysisOf = (grid: Grid): Analysis => {
    let a = cache.current.get(grid);
    if (!a) {
      a = analyze(grid);
      cache.current.set(grid, a);
    }
    return a;
  };

  const gridsRef = useRef(grids);
  gridsRef.current = grids;
  const paintTo = useRef(false);

  const setCell = (size: number, x: number, y: number, value: boolean) => {
    const grid = gridsRef.current[size];
    if (grid[y][x] === value) return;
    const next = grid.map((r) => r.slice());
    next[y][x] = value;
    const all = { ...gridsRef.current, [size]: next };
    gridsRef.current = all;
    setGrids(all);
  };

  const changeThreshold = (value: number) => {
    setThreshold(value);
    setGrids(makeGrids(icon, value));
  };

  const toggleSize = (size: number) =>
    setSizes((s) => (s.includes(size) ? s.filter((v) => v !== size) : [...s, size].sort((a, b) => a - b)));

  const save = async () => {
    const ready: NewLevel[] = [];
    const skipped: number[] = [];
    for (const size of sizes) {
      const a = analysisOf(grids[size]);
      if (a.filled > 0 && a.result.status === 'unique') {
        ready.push({
          name: name.trim() || defaultName,
          size,
          rows: formatRows(grids[size]),
          difficulty: rateDifficulty(a.result),
          sheet: sheetId,
        });
      } else {
        skipped.push(size);
      }
    }
    if (!ready.length) {
      setMessage('Kaydedilecek tek çözümlü ebat yok.');
      return;
    }
    setSaving(true);
    try {
      await saveLevels(ready);
      const skippedText = skipped.length
        ? ` Tek çözümlü olmadığı için atlanan: ${skipped.map((s) => `${s}×${s}`).join(', ')}.`
        : '';
      setMessage(`${ready.length} seviye kaydedildi.${skippedText}`);
      onSaved();
    } catch (e) {
      setMessage((e as Error).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="panel">
      <h2>3. Düzenle ve kaydet</h2>
      <div className="row">
        <label>
          Ad <input value={name} onChange={(e) => setName(e.target.value)} maxLength={40} />
        </label>
        <label>
          Eşik{' '}
          <input
            type="range"
            min={40}
            max={230}
            value={threshold}
            onChange={(e) => changeThreshold(Number(e.target.value))}
          />{' '}
          <span className="muted">{threshold}</span>
        </label>
      </div>
      <div className="row">
        <span>Ebatlar</span>
        {SIZES.map((size) => (
          <label key={size}>
            <input type="checkbox" checked={sizes.includes(size)} onChange={() => toggleSize(size)} /> {size}×{size}
          </label>
        ))}
      </div>
      <p className="note">
        Hücrelere tıklayarak ya da sürükleyerek düzelt. Eşiği değiştirmek elle yaptığın düzeltmeleri sıfırlar.
        Turuncu hücreler, bulmacayı tek çözümlü olmaktan çıkaran belirsiz bölgeyi gösterir.
      </p>

      <div className="editors">
        {sizes.map((size) => {
          const grid = grids[size];
          const a = analysisOf(grid);
          const status = statusText(a);
          return (
            <div key={size} className="editor">
              <div className="editor-head">
                <strong>
                  {size}×{size}
                </strong>
                <span className={`badge${status.ok ? ' ok' : ' bad'}`}>{status.text}</span>
              </div>
              <Board
                size={size}
                rowClues={a.clues.rows}
                colClues={a.clues.cols}
                cells={grid.map((r) => r.map((v) => (v ? 1 : 0)))}
                cellClass={(x, y) => (a.ambiguous.has(`${x},${y}`) ? 'amb' : undefined)}
                cellSize={`${Math.max(10, Math.min(22, Math.floor(330 / size)))}px`}
                onDown={(x, y) => {
                  paintTo.current = !gridsRef.current[size][y][x];
                  setCell(size, x, y, paintTo.current);
                }}
                onEnter={(x, y) => setCell(size, x, y, paintTo.current)}
              />
            </div>
          );
        })}
      </div>

      <div className="row">
        <button className="primary" onClick={save} disabled={saving || sizes.length === 0}>
          {saving ? 'Kaydediliyor…' : 'Tek çözümlü ebatları kaydet'}
        </button>
        {message && (
          <span className="note" aria-live="polite">
            {message}
          </span>
        )}
      </div>
    </section>
  );
}
