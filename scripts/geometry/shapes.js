/**
 * Polygon operations on Foundry's ClipperLib (v6). Points are [x, y] in whole scene pixels;
 * a Piece is { outer: Point[], holes: Point[][] }. The ClipperLib instance is passed in so the
 * same code runs in Foundry (globalThis.ClipperLib) and in tests (a vendored copy).
 */

const toPath = points => points.map(([x, y]) => ({ X: Math.round(x), Y: Math.round(y) }));
const fromPath = path => path.map(p => [p.X, p.Y]);

/** The four corners of an axis-aligned rectangle given two opposite corners in any order. */
export function rectPoints(x0, y0, x1, y1) {
  const [l, r] = [Math.min(x0, x1), Math.max(x0, x1)];
  const [t, b] = [Math.min(y0, y1), Math.max(y0, y1)];
  return [[l, t], [r, t], [r, b], [l, b]];
}

/** Signed shoelace area of a ring. */
function ringArea(points) {
  let a = 0;
  for (let i = 0; i < points.length; i++) {
    const [x1, y1] = points[i];
    const [x2, y2] = points[(i + 1) % points.length];
    a += x1 * y2 - x2 * y1;
  }
  return a / 2;
}

/** Area of a piece: its outline minus its holes. */
export function pieceArea(piece) {
  return Math.abs(ringArea(piece.outer)) - piece.holes.reduce((s, h) => s + Math.abs(ringArea(h)), 0);
}

/** Walk a PolyTree: outer contours become pieces, their children holes, grandchildren new pieces. */
function treeToPieces(tree) {
  const pieces = [];
  const visitOuter = node => {
    const holes = [];
    for (const hole of node.Childs()) {
      holes.push(fromPath(hole.Contour()));
      for (const island of hole.Childs()) visitOuter(island);
    }
    pieces.push({ outer: fromPath(node.Contour()), holes });
  };
  for (const node of tree.Childs()) visitOuter(node);
  return pieces.filter(p => p.outer.length >= 3 && pieceArea(p) > 0);
}

function execute(clipper, type, subjects, clips) {
  const c = new clipper.Clipper();
  c.StrictlySimple = true;
  for (const s of subjects) c.AddPath(toPath(s), clipper.PolyType.ptSubject, true);
  for (const k of clips) c.AddPath(toPath(k), clipper.PolyType.ptClip, true);
  const tree = new clipper.PolyTree();
  c.Execute(type, tree, clipper.PolyFillType.pftNonZero, clipper.PolyFillType.pftNonZero);
  return treeToPieces(tree);
}

/** subject minus the union of clips. */
export function difference(subject, clips, clipper = globalThis.ClipperLib) {
  return execute(clipper, clipper.ClipType.ctDifference, [subject], clips);
}

/** A polygon as clean pieces (a self-intersecting outline falls apart into its parts). */
export function normalize(points, clipper = globalThis.ClipperLib) {
  return execute(clipper, clipper.ClipType.ctUnion, [points], []);
}

/** Is `inner` wholly inside `outer`? Shared edges count as inside. */
export function containsPolygon(outer, inner, clipper = globalThis.ClipperLib) {
  return difference(inner, [outer], clipper).length === 0;
}
