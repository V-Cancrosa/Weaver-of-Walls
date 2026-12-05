/**
 * Where a drawn point lands. In order: Shift (free) → as is; a wall vertex; the crossing of two
 * wall lines; a wall line (the infinite line through the wall, so a new room lines up with a
 * neighbour even away from it); the grid. Results are whole pixels.
 */

const round = ([x, y]) => [Math.round(x), Math.round(y)];

/** Distance from p to the infinite line through a–b, and the foot of the perpendicular. */
function toLine(p, [a, b]) {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const len2 = dx * dx + dy * dy;
  if (!len2) return null;
  const t = ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len2;
  const foot = [a[0] + t * dx, a[1] + t * dy];
  return { dist: Math.hypot(p[0] - foot[0], p[1] - foot[1]), foot, line: [a, b] };
}

const gcd = (x, y) => (y ? gcd(y, x % y) : Math.abs(x));

/**
 * The whole-pixel point on the line a–b nearest to p. Rounding the foot of a perpendicular would
 * step off a diagonal line and leave a near-duplicate wall instead of a shared one.
 */
function latticeOnLine(a, b, p) {
  const [ax, ay] = round(a);
  const [bx, by] = round(b);
  const g = gcd(bx - ax, by - ay) || 1;
  const d = [(bx - ax) / g, (by - ay) / g];
  const k = Math.round(((p[0] - ax) * d[0] + (p[1] - ay) * d[1]) / (d[0] * d[0] + d[1] * d[1]));
  return [ax + k * d[0], ay + k * d[1]];
}

function intersect([a, b], [c, d]) {
  const r = [b[0] - a[0], b[1] - a[1]];
  const s = [d[0] - c[0], d[1] - c[1]];
  const den = r[0] * s[1] - r[1] * s[0];
  if (!den) return null;
  const t = ((c[0] - a[0]) * s[1] - (c[1] - a[1]) * s[0]) / den;
  return [a[0] + t * r[0], a[1] + t * r[1]];
}

/**
 * @param {number[]} point
 * @param {object} opts
 * @param {(p: number[]) => number[]|null} opts.gridSnap  null on a gridless scene
 * @param {number[][][]} opts.lines     wall segments [[x,y],[x,y]]
 * @param {number[][]} opts.vertices
 * @param {number} opts.tolerance        pixels
 * @param {boolean} [opts.free]          Shift held: no snapping
 * @returns {{point: number[], snappedTo: "vertex"|"line"|"lines"|"grid"|"none"}}
 */
export function snapPoint(point, { gridSnap, lines = [], vertices = [], tolerance, free = false }) {
  if (free) return { point: round(point), snappedTo: "none" };

  let best = null;
  for (const v of vertices) {
    const d = Math.hypot(point[0] - v[0], point[1] - v[1]);
    if (d <= tolerance && (!best || d < best.d)) best = { d, v };
  }
  if (best) return { point: round(best.v), snappedTo: "vertex" };

  const near = lines.map(l => toLine(point, l)).filter(h => h && h.dist <= tolerance).sort((x, y) => x.dist - y.dist);
  for (let i = 0; i < near.length; i++) {
    for (let j = i + 1; j < near.length; j++) {
      const x = intersect(near[i].line, near[j].line);
      if (x && Math.hypot(point[0] - x[0], point[1] - x[1]) <= tolerance * 1.5) return { point: round(x), snappedTo: "lines" };
    }
  }

  const grid = gridSnap?.(point) ?? null;
  if (near.length) {
    const { line: [a, b], foot } = near[0];
    if (a[0] === b[0]) return { point: round([a[0], grid ? grid[1] : point[1]]), snappedTo: "line" };
    if (a[1] === b[1]) return { point: round([grid ? grid[0] : point[0], a[1]]), snappedTo: "line" };
    return { point: latticeOnLine(a, b, foot), snappedTo: "line" };
  }
  if (grid) return { point: round(grid), snappedTo: "grid" };
  return { point: round(point), snappedTo: "none" };
}
