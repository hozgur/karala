import type { Grid } from '../core/types';

/** Izgaranın küçük SVG önizlemesi; her satırdaki ardışık dolu hücreler tek dikdörtgen olur. */
export function Thumb({ grid, className }: { grid: Grid; className?: string }) {
  const n = grid.length;
  const rects: { x: number; y: number; w: number }[] = [];
  grid.forEach((row, y) => {
    let start = -1;
    for (let x = 0; x <= row.length; x++) {
      if (x < row.length && row[x]) {
        if (start < 0) start = x;
      } else if (start >= 0) {
        rects.push({ x: start, y, w: x - start });
        start = -1;
      }
    }
  });
  return (
    <svg className={className ?? 'thumb'} viewBox={`0 0 ${n} ${n}`} shapeRendering="crispEdges" aria-hidden="true">
      {rects.map((r) => (
        <rect key={`${r.x},${r.y}`} x={r.x} y={r.y} width={r.w} height={1} />
      ))}
    </svg>
  );
}
