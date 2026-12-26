import { useEffect, useMemo, useRef, useState } from 'react';
import { column, gridClues, lineClue, parseRows, sameClue } from '../core/clues';
import type { Level } from '../core/types';
import { Board } from '../ui/Board';
import { MAX_LIVES, formatTime, loadProgress, saveProgress } from './progress';
import { addRecord } from './stats';

const HELP = 'Sol tık doldurur, sağ tık çarpı koyar; sürükleyerek boyayabilirsin.';
const FLASH_MS = 1400;

interface Drag {
  target: number;
  from: number;
  before: number[][];
  changed: boolean;
}

interface Props {
  level: Level;
  /** Challenge modu: boş olması gereken hücreyi doldurmak bir hak götürür. */
  challenge: boolean;
  onBack: () => void;
  onNext?: () => void;
}

export function GameScreen({ level, challenge, onBack, onNext }: Props) {
  const n = level.size;
  const solution = useMemo(() => parseRows(level.rows), [level]);
  const clues = useMemo(() => gridClues(solution), [solution]);
  const saved = useMemo(() => loadProgress(level.id, n), [level.id, n]);

  // Boş tahta; ipucu 0 olan satır ve sütunlar baştan çözülmüş sayılıp çarpılanır.
  const blank = () =>
    solution.map((r, y) => r.map((_, x) => (clues.rows[y].length === 0 || clues.cols[x].length === 0 ? 2 : 0)));

  const [cells, setCells] = useState<number[][]>(() =>
    saved ? saved.cells.map((r) => [...r].map(Number)) : blank(),
  );
  const [undo, setUndo] = useState<number[][][]>([]);
  const [redo, setRedo] = useState<number[][][]>([]);
  const [mode, setMode] = useState<'fill' | 'x'>('fill');
  const [message, setMessage] = useState(HELP);
  const [flash, setFlash] = useState<Record<string, string>>({});
  const [elapsed, setElapsed] = useState(saved?.elapsed ?? 0);
  const [lives, setLives] = useState(saved?.lives ?? MAX_LIVES);
  const livesRef = useRef(lives);
  // Yarım kalmış eski kayıtta ipucu sayısı bilinmez; yeni oyun sıfırdan sayar.
  const hintsRef = useRef<number | undefined>(saved ? saved.hints : 0);

  const cellsRef = useRef(cells);
  const drag = useRef<Drag | null>(null);
  const startedAt = useRef(Date.now() - (saved?.elapsed ?? 0));
  const elapsedRef = useRef(elapsed);
  elapsedRef.current = elapsed;

  const doneRows = cells.map((row, y) => sameClue(lineClue(row.map((v) => v === 1)), clues.rows[y]));
  const doneCols = clues.cols.map((c, x) => sameClue(lineClue(column(cells, x).map((v) => v === 1)), c));
  const won = doneRows.every(Boolean) && doneCols.every(Boolean);
  const lost = challenge && !won && lives <= 0;
  const over = won || lost;
  const outcome = won ? 'won' : lost ? 'lost' : null;
  // Bitmiş bir oyunu yeniden açmak günlüğe ikinci kez yazılmasın.
  const recorded = useRef(outcome);

  useEffect(() => {
    if (over) return;
    const timer = setInterval(() => setElapsed(Date.now() - startedAt.current), 500);
    return () => clearInterval(timer);
  }, [over]);

  useEffect(() => {
    const store = () =>
      saveProgress(level.id, {
        cells: cellsRef.current.map((r) => r.join('')),
        elapsed: elapsedRef.current,
        done: won,
        hints: hintsRef.current,
        // Mod kapalıyken oynamak kayıtlı hakları silmesin; yoksa kapatıp açmak hakları tazelerdi.
        ...(challenge
          ? { lives: livesRef.current, challenge: won }
          : saved?.lives !== undefined
            ? { lives: saved.lives }
            : {}),
      });
    store();
    // Ekrandan çıkarken geçen süre de kaydedilsin.
    return store;
  }, [cells, won, lives, challenge, level.id]);

  useEffect(() => {
    if (outcome && recorded.current !== outcome) {
      addRecord({
        id: level.id,
        size: n,
        difficulty: level.difficulty,
        won,
        elapsed: elapsedRef.current,
        at: Date.now(),
        hints: hintsRef.current,
        ...(challenge ? { challenge: true, lives: livesRef.current } : {}),
      });
    }
    recorded.current = outcome;
  }, [outcome]);

  const apply = (next: number[][]) => {
    cellsRef.current = next;
    setCells(next);
  };
  const withCell = (x: number, y: number, v: number) => {
    const next = cellsRef.current.map((r) => r.slice());
    const previous = next[y][x];
    next[y][x] = v;
    // Dolu hücre eklenip çıkarıldığında, ipucunu karşılayan satır ve sütunun kalan boşlukları çarpılanır.
    if (v === 1 || previous === 1) {
      if (sameClue(lineClue(next[y].map((c) => c === 1)), clues.rows[y])) {
        next[y] = next[y].map((c) => (c === 0 ? 2 : c));
      }
      if (sameClue(lineClue(column(next, x).map((c) => c === 1)), clues.cols[x])) {
        for (const row of next) if (row[x] === 0) row[x] = 2;
      }
    }
    return next;
  };
  const commit = (before: number[][]) => {
    setUndo((u) => [...u, before]);
    setRedo([]);
  };

  const paint = (x: number, y: number) => {
    const d = drag.current;
    if (!d) return;
    const cur = cellsRef.current[y][x];
    if (d.target === 0) {
      if (cur !== d.from) return;
    } else if (cur !== 0) return;
    place(x, y, d);
  };

  /** Hamleyi uygular; challenge modunda yanlış doldurma hak götürür ve hücre çarpıya döner. */
  const place = (x: number, y: number, d: Drag) => {
    d.changed = true;
    if (challenge && d.target === 1 && !solution[y][x]) {
      apply(withCell(x, y, 2));
      livesRef.current -= 1;
      setLives(livesRef.current);
      flashCells([[x, y]], 'err');
      setMessage(`Yanlış hücre! Kalan hak: ${livesRef.current}`);
      // Sürükleme burada biter; aynı hamlede art arda hak gitmesin.
      drag.current = null;
      commit(d.before);
      return;
    }
    apply(withCell(x, y, d.target));
  };

  const onDown = (x: number, y: number, button: number) => {
    if (over) return;
    const kind = mode === 'x' || button === 2 ? 2 : 1;
    const cur = cellsRef.current[y][x];
    const d: Drag = { target: cur === kind ? 0 : kind, from: cur, before: cellsRef.current, changed: false };
    drag.current = d;
    if (d.target !== 0 && cur !== 0) {
      // Diğer işaretin üstüne tıklandı: doğrudan değiştir.
      place(x, y, d);
    } else {
      paint(x, y);
    }
  };

  const onUp = () => {
    const d = drag.current;
    drag.current = null;
    if (d?.changed) commit(d.before);
  };

  const flashCells = (list: [number, number][], cls: string) => {
    setFlash(Object.fromEntries(list.map(([x, y]) => [`${x},${y}`, cls])));
    setTimeout(() => setFlash({}), FLASH_MS);
  };

  const doUndo = () => {
    if (!undo.length || won) return;
    // Güncelleyici sonradan çalışır; o sırada cellsRef değişmiş olur, bu yüzden şimdi yakala.
    const current = cellsRef.current;
    setRedo((r) => [...r, current]);
    apply(undo[undo.length - 1]);
    setUndo((u) => u.slice(0, -1));
  };
  const doRedo = () => {
    if (!redo.length || won) return;
    const current = cellsRef.current;
    setUndo((u) => [...u, current]);
    apply(redo[redo.length - 1]);
    setRedo((r) => r.slice(0, -1));
  };
  /** Tahtayı temizler; haklar ve süre korunur. */
  const reset = () => {
    commit(cellsRef.current);
    apply(blank());
    setMessage(HELP);
  };
  /** Seviyeyi baştan başlatır: tahta, süre, haklar ve geri alma geçmişi sıfırlanır. */
  const restart = () => {
    apply(blank());
    startedAt.current = Date.now();
    setElapsed(0);
    livesRef.current = MAX_LIVES;
    setLives(MAX_LIVES);
    hintsRef.current = 0;
    setUndo([]);
    setRedo([]);
    setMessage(HELP);
  };
  const check = () => {
    const bad: [number, number][] = [];
    cellsRef.current.forEach((row, y) =>
      row.forEach((v, x) => {
        if ((v === 1 && !solution[y][x]) || (v === 2 && solution[y][x])) bad.push([x, y]);
      }),
    );
    flashCells(bad, 'err');
    setMessage(bad.length ? `${bad.length} hücre hatalı.` : 'Şu ana kadar hata yok.');
  };
  const hint = () => {
    const todo: [number, number][] = [];
    cellsRef.current.forEach((row, y) =>
      row.forEach((v, x) => {
        if (solution[y][x] !== (v === 1)) todo.push([x, y]);
      }),
    );
    if (!todo.length) return;
    const [x, y] = todo[Math.floor(Math.random() * todo.length)];
    hintsRef.current = (hintsRef.current ?? 0) + 1;
    commit(cellsRef.current);
    apply(withCell(x, y, solution[y][x] ? 1 : 2));
    flashCells([[x, y]], 'hint');
    setMessage('Bir hücre açıldı.');
  };

  return (
    <div className="screen game">
      <header className="bar">
        <button className="nav" onClick={onBack} aria-label="Seviyelere dön">
          ‹
        </button>
        <h1>
          {won ? level.name : 'Bulmaca'}
          <small>
            {n}×{n} · {level.difficulty}
          </small>
        </h1>
        {challenge && (
          <span className="lives" aria-label={`Kalan hak: ${Math.max(0, lives)} / ${MAX_LIVES}`}>
            {'♥'.repeat(Math.max(0, lives))}
            <span className="spent">{'♥'.repeat(MAX_LIVES - Math.max(0, lives))}</span>
          </span>
        )}
        <span className="timer">{formatTime(elapsed)}</span>
      </header>

      <div className="board-wrap">
        <Board
          size={n}
          rowClues={clues.rows}
          colClues={clues.cols}
          cells={cells}
          doneRows={doneRows}
          doneCols={doneCols}
          cellClass={(x, y) => flash[`${x},${y}`]}
          won={won}
          onDown={onDown}
          onEnter={paint}
          onUp={onUp}
        />
      </div>

      {lost ? (
        <>
          <div className="status lose" aria-live="polite">
            Oyun bitti: {MAX_LIVES} hakkın da tükendi.
          </div>
          <div className="tools">
            <button className="primary" onClick={restart}>
              Yeniden başla
            </button>
            <button onClick={onBack}>Seviyelere dön</button>
          </div>
        </>
      ) : won ? (
        <>
          <div className="status win" aria-live="polite">
            Çözüldü! {level.name} · {formatTime(elapsed)}
          </div>
          <div className="tools">
            <button onClick={restart}>Yeniden oyna</button>
            <button onClick={onBack}>Seviyeler</button>
            {onNext && (
              <button className="primary" onClick={onNext}>
                Sonraki seviye ›
              </button>
            )}
          </div>
        </>
      ) : (
        <>
          <div className="tools">
            <div className="seg">
              <button className={mode === 'fill' ? 'on' : ''} onClick={() => setMode('fill')}>
                ■ Doldur
              </button>
              <button className={mode === 'x' ? 'on' : ''} onClick={() => setMode('x')}>
                ✕ Çarpı
              </button>
            </div>
            <button onClick={doUndo} disabled={!undo.length}>
              ↶ Geri al
            </button>
            <button onClick={doRedo} disabled={!redo.length}>
              ↷ Yinele
            </button>
            {!challenge && <button onClick={hint}>İpucu</button>}
            {!challenge && <button onClick={check}>Denetle</button>}
            <button onClick={reset}>Temizle</button>
          </div>
          <div className="status" aria-live="polite">
            {message}
          </div>
        </>
      )}
    </div>
  );
}
