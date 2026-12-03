import { useEffect, useRef, type CSSProperties } from 'react';

interface BoardProps {
  size: number;
  rowClues: number[][];
  colClues: number[][];
  /** 0 boş, 1 dolu, 2 çarpı. */
  cells: number[][];
  doneRows?: boolean[];
  doneCols?: boolean[];
  /** Hücreye eklenecek ek sınıf (hata, ipucu, belirsiz vb.). */
  cellClass?: (x: number, y: number) => string | undefined;
  won?: boolean;
  /** CSS uzunluğu; verilmezse görünüm alanına göre hesaplanır. */
  cellSize?: string;
  onDown?: (x: number, y: number, button: number) => void;
  onEnter?: (x: number, y: number) => void;
  onUp?: () => void;
}

export function Board(props: BoardProps) {
  const { size: n, rowClues, colClues, cells, doneRows, doneCols, cellClass, won } = props;
  const boardRef = useRef<HTMLDivElement>(null);
  const handlers = useRef(props);
  handlers.current = props;
  const pressed = useRef(false);
  const last = useRef<string | null>(null);

  const cellAt = (e: PointerEvent | React.PointerEvent): { x: number; y: number } | null => {
    const el = document.elementFromPoint(e.clientX, e.clientY) as HTMLElement | null;
    if (!el || el.dataset.x === undefined || !boardRef.current?.contains(el)) return null;
    return { x: Number(el.dataset.x), y: Number(el.dataset.y) };
  };

  useEffect(() => {
    const move = (e: PointerEvent) => {
      const board = boardRef.current;
      if (!board) return;
      const p = cellAt(e);
      const id = p ? `${p.x},${p.y}` : null;
      if (id === last.current) return;
      last.current = id;
      board.querySelectorAll('.clue.hl').forEach((el) => el.classList.remove('hl'));
      if (!p) return;
      board.querySelector(`[data-row="${p.y}"]`)?.classList.add('hl');
      board.querySelector(`[data-col="${p.x}"]`)?.classList.add('hl');
      if (pressed.current) handlers.current.onEnter?.(p.x, p.y);
    };
    const up = () => {
      if (!pressed.current) return;
      pressed.current = false;
      handlers.current.onUp?.();
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
    return () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
    };
  }, []);

  const down = (e: React.PointerEvent) => {
    const p = cellAt(e);
    if (!p || !props.onDown) return;
    e.preventDefault();
    pressed.current = true;
    last.current = `${p.x},${p.y}`;
    props.onDown(p.x, p.y, e.button);
  };

  const cellSize =
    props.cellSize ?? `clamp(11px, min(${(88 / (n + 5)).toFixed(2)}vw, ${(68 / (n + 5)).toFixed(2)}vh), 34px)`;
  const style = {
    '--cell': cellSize,
    gridTemplateColumns: `auto repeat(${n}, var(--cell))`,
  } as CSSProperties;

  const clue = (numbers: number[]) =>
    (numbers.length ? numbers : [0]).map((k, i) => <span key={i}>{k}</span>);

  return (
    <div
      ref={boardRef}
      className={`board${won ? ' won' : ''}`}
      style={style}
      onPointerDown={down}
      onContextMenu={(e) => e.preventDefault()}
    >
      <div />
      {colClues.map((c, x) => (
        <div key={x} data-col={x} className={`clue col${doneCols?.[x] ? ' done' : ''}`}>
          {clue(c)}
        </div>
      ))}
      {cells.map((row, y) => [
        <div key={`r${y}`} data-row={y} className={`clue row${doneRows?.[y] ? ' done' : ''}`}>
          {clue(rowClues[y])}
        </div>,
        ...row.map((v, x) => {
          let cls = `cell s${v}`;
          if (x === 0) cls += ' l';
          if (y === 0) cls += ' t';
          if (x === n - 1 || (x + 1) % 5 === 0) cls += ' r';
          if (y === n - 1 || (y + 1) % 5 === 0) cls += ' b';
          const extra = cellClass?.(x, y);
          if (extra) cls += ` ${extra}`;
          return <div key={`${x},${y}`} data-x={x} data-y={y} className={cls} />;
        }),
      ])}
    </div>
  );
}
