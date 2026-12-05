import { test } from "node:test";
import assert from "node:assert/strict";
import { loadClipper } from "./foundry-mock.js";
import { rectPoints, pieceArea } from "../scripts/geometry/shapes.js";
import { previewModel, roomAt, dragRectCorner } from "../scripts/canvas/preview.js";

const C = loadClipper();
const room = (id, order, [x0, y0, x1, y1]) => ({ id, order, levels: [], source: { kind: "rect", points: rectPoints(x0, y0, x1, y1) }, wall: {}, suppressed: [] });

test("preview of a new room: its wrapped shape and the walls it would get, shared ones marked", () => {
  const m = previewModel([room("A", 1, [0, 0, 200, 200])], { points: rectPoints(200, 0, 400, 300), levels: [] }, C);
  assert.equal(m.pieces.reduce((s, p) => s + pieceArea(p), 0), 60000);
  assert.equal(m.segments.filter(s => s.shared).length, 1);
  assert.equal(m.segments.length, 5, "4 own edges, the left one split at the neighbour's corner");
});

test("preview of a room left with nothing is empty", () => {
  const m = previewModel([room("A", 1, [0, 0, 200, 200])], { points: rectPoints(0, 0, 200, 200), levels: [] }, C);
  assert.deepEqual(m.pieces, []);
});

test("roomAt finds the room under a point, not inside its cavity", () => {
  const rooms = [room("H", 1, [0, 0, 400, 400]), room("C", 2, [100, 100, 200, 200])];
  assert.equal(roomAt(rooms, [50, 50], "", C), "H");
  assert.equal(roomAt(rooms, [150, 150], "", C), "C");
  assert.equal(roomAt(rooms, [500, 500], "", C), null);
});

test("dragging a rectangle corner keeps the opposite corner", () => {
  const pts = rectPoints(0, 0, 200, 100);
  const i = pts.findIndex(([x, y]) => x === 200 && y === 100);
  const next = dragRectCorner(pts, i, [300, 150]);
  const xs = next.map(p => p[0]).sort((a, b) => a - b);
  const ys = next.map(p => p[1]).sort((a, b) => a - b);
  assert.deepEqual([xs[0], xs[3], ys[0], ys[3]], [0, 300, 0, 150]);
});
