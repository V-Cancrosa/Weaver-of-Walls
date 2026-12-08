/**
 * From room shapes to wall segments. Edges of all rooms on one level group are cut where they
 * overlap along the same line, so a stretch two rooms share becomes one segment owned by both.
 * All arithmetic is exact on integer points.
 */

const gcd = (a, b) => (b ? gcd(b, a % b) : Math.abs(a));

/** Stable id of a segment: its two ends in sorted order plus the level group. */
export function segmentKey(a, b, levels = "") {
  const [p, q] = [a, b].sort((u, v) => u[0] - v[0] || u[1] - v[1]);
  return `${p[0]},${p[1]}:${q[0]},${q[1]}@${levels}`;
}

/** The key of the same segment moved by (dx, dy). */
export function translateKey(key, dx, dy) {
  const [ends, levels] = key.split("@");
  const [a, b] = ends.split(":").map(s => s.split(",").map(Number));
  return segmentKey([a[0] + dx, a[1] + dy], [b[0] + dx, b[1] + dy], levels);
}

function* edgesOf(piece) {
  for (const ring of [piece.outer, ...piece.holes]) {
    for (let i = 0; i < ring.length; i++) yield [ring[i], ring[(i + 1) % ring.length]];
  }
}

/**
 * @param {Map<string, {outer, holes}[]>} shapes  room id → pieces (one level group)
 * @param {Map<string, number[][][]>} [paths]     chain id → open polylines (one level group)
 * @returns {{a: number[], b: number[], owners: string[]}[]}
 */
export function buildSegments(shapes, paths = new Map()) {
  const lines = new Map();
  const addEdge = (p, q, roomId) => {
    let dx = q[0] - p[0];
    let dy = q[1] - p[1];
    if (!dx && !dy) return;
    const g = gcd(dx, dy);
    dx /= g;
    dy /= g;
    if (dx < 0 || (dx === 0 && dy < 0)) [dx, dy] = [-dx, -dy];
    const c = dy * p[0] - dx * p[1];
    const id = `${dx},${dy},${c}`;
    if (!lines.has(id)) lines.set(id, { d: [dx, dy], base: p, spans: [] });
    const t = pt => pt[0] * dx + pt[1] * dy;
    const [t1, t2] = [t(p), t(q)].sort((u, v) => u - v);
    lines.get(id).spans.push({ t1, t2, roomId });
  };
  for (const [roomId, pieces] of shapes) {
    for (const piece of pieces) for (const [p, q] of edgesOf(piece)) addEdge(p, q, roomId);
  }
  for (const [chainId, polylines] of paths) {
    for (const line of polylines) for (let i = 0; i < line.length - 1; i++) addEdge(line[i], line[i + 1], chainId);
  }

  const segments = [];
  for (const { d, base, spans } of lines.values()) {
    const norm = d[0] * d[0] + d[1] * d[1];
    const t0 = base[0] * d[0] + base[1] * d[1];
    const at = t => [base[0] + ((t - t0) / norm) * d[0], base[1] + ((t - t0) / norm) * d[1]];
    const cuts = [...new Set(spans.flatMap(s => [s.t1, s.t2]))].sort((u, v) => u - v);
    let open = null;
    for (let i = 0; i < cuts.length - 1; i++) {
      const [lo, hi] = [cuts[i], cuts[i + 1]];
      const owners = [...new Set(spans.filter(s => s.t1 <= lo && s.t2 >= hi).map(s => s.roomId))].sort();
      const sig = owners.join("|");
      if (open && open.sig === sig && sig) {
        open.hi = hi;
        continue;
      }
      if (open?.sig) segments.push({ a: at(open.lo), b: at(open.hi), owners: open.owners });
      open = { lo, hi, sig, owners };
    }
    if (open?.sig) segments.push({ a: at(open.lo), b: at(open.hi), owners: open.owners });
  }
  return segments;
}
