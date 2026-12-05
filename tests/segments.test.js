import { test } from "node:test";
import assert from "node:assert/strict";
import { rectPoints } from "../scripts/geometry/shapes.js";
import { buildSegments, segmentKey, translateKey } from "../scripts/geometry/segments.js";

const piece = (x0, y0, x1, y1, holes = []) => ({ outer: rectPoints(x0, y0, x1, y1), holes });
const shapes = obj => new Map(Object.entries(obj));
const len = s => Math.hypot(s.b[0] - s.a[0], s.b[1] - s.a[1]);

test("two rooms sharing a whole edge: 7 walls, one shared", () => {
  const segs = buildSegments(shapes({ A: [piece(0, 0, 200, 200)], B: [piece(200, 0, 400, 200)] }));
  assert.equal(segs.length, 7);
  assert.deepEqual(segs.filter(s => s.owners.length === 2).map(s => s.owners), [["A", "B"]]);
});

test("an annex along half an edge splits that edge", () => {
  const segs = buildSegments(shapes({ A: [piece(0, 0, 200, 200)], B: [piece(200, 0, 300, 100)] }));
  const onX200 = segs.filter(s => s.a[0] === 200 && s.b[0] === 200);
  assert.equal(onX200.length, 2);
  assert.equal(onX200.filter(s => s.owners.length === 2).length, 1);
  assert.equal(segs.length, 4 + 1 + 3, "A: 3 + split edge (2); B: 3 own");
});

test("collinear points inside an edge are merged away", () => {
  const segs = buildSegments(shapes({ A: [{ outer: [[0, 0], [50, 0], [100, 0], [100, 100], [0, 100]], holes: [] }] }));
  assert.equal(segs.length, 4);
});

test("rooms touching only at a corner: 8 walls, none zero-length, none shared", () => {
  const segs = buildSegments(shapes({ A: [piece(0, 0, 100, 100)], B: [piece(100, 100, 200, 200)] }));
  assert.equal(segs.length, 8);
  assert.ok(segs.every(s => len(s) > 0));
  assert.ok(segs.every(s => s.owners.length === 1));
});

test("a room with a hole has walls around the hole too", () => {
  const segs = buildSegments(shapes({ H: [piece(0, 0, 300, 300, [rectPoints(100, 100, 200, 200)])] }));
  assert.equal(segs.length, 8);
});

test("diagonal edges keep exact integer points", () => {
  const segs = buildSegments(shapes({ T: [{ outer: [[0, 0], [300, 0], [0, 200]], holes: [] }] }));
  assert.equal(segs.length, 3);
  assert.ok(segs.every(s => [...s.a, ...s.b].every(Number.isInteger)));
});

test("segment keys are order-independent and translate", () => {
  assert.equal(segmentKey([10, 0], [0, 0], "L1"), segmentKey([0, 0], [10, 0], "L1"));
  assert.equal(segmentKey([0, 0], [10, 0], ""), "0,0:10,0@");
  assert.equal(translateKey("0,0:10,0@L1", 100, -5), segmentKey([100, -5], [110, -5], "L1"));
});
