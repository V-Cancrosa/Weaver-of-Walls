/**
 * Pure helpers for aiming at walls and lines on the canvas: which wall is under the pointer,
 * where an opening of a given width would sit on it, and which chain a point is on.
 */

/** Distance from p to segment ab, and the distance t along ab of the nearest point (clamped). */
export function toSegment([px, py], [ax, ay], [bx, by]) {
  const dx = bx - ax;
  const dy = by - ay;
  const L = Math.hypot(dx, dy);
  if (!L) return { dist: Math.hypot(px - ax, py - ay), t: 0, L: 0 };
  const t = Math.max(0, Math.min(L, ((px - ax) * dx + (py - ay) * dy) / L));
  return { dist: Math.hypot(px - (ax + (dx * t) / L), py - (ay + (dy * t) / L)), t, L };
}

/** The point at distance t along ab (whole pixels). */
export function along([ax, ay], [bx, by], t) {
  const L = Math.hypot(bx - ax, by - ay) || 1;
  return [Math.round(ax + ((bx - ax) * t) / L), Math.round(ay + ((by - ay) * t) / L)];
}

/**
 * The nearest of the given walls within `tol` of the point.
 * @param {{c: number[]}[]} walls
 * @returns {{wall: object, dist: number, t: number, L: number}|null}
 */
export function nearestWall(walls, point, tol) {
  let best = null;
  for (const wall of walls) {
    const hit = toSegment(point, wall.c.slice(0, 2), wall.c.slice(2, 4));
    if (hit.dist <= tol && (!best || hit.dist < best.dist)) best = { wall, ...hit };
  }
  return best;
}

/**
 * Where an opening would sit on the wall segment ab when aimed at the point.
 * @param {number[]} a
 * @param {number[]} b
 * @param {number[]} point
 * @param {object} opts
 * @param {number|"full"} opts.width   grid cells, or the whole segment
 * @param {number} opts.gridSize
 * @param {(p: number[]) => number[]} [opts.snap]  grid snapping of the opening's start (null: none)
 * @returns {{at: number[], a: number[], b: number[]}|null}  centre and ends; null when it can't fit
 */
export function placeOnWall(a, b, point, { width, gridSize, snap = null }) {
  const { t, L } = toSegment(point, a, b);
  if (!L) return null;
  if (width === "full") return { at: along(a, b, L / 2), a: [...a], b: [...b] };
  const w = Number(width) * gridSize;
  if (!(w > 0) || w > L + 1e-6) return null;
  let start = Math.max(0, Math.min(L - w, t - w / 2));
  if (snap) {
    const snapped = toSegment(snap(along(a, b, start)), a, b).t;
    if (snapped <= L - w + 1e-6) start = snapped;
  }
  return { at: along(a, b, start + w / 2), a: along(a, b, start), b: along(a, b, start + w) };
}

/** Is the point within tol of the open polyline? */
export function onPolyline(points, point, tol) {
  for (let i = 0; i < points.length - 1; i++) {
    if (toSegment(point, points[i], points[i + 1]).dist <= tol) return true;
  }
  return false;
}
